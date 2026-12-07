// ============================================================================
// Tasks Database Module - Task CRUD Operations
// ============================================================================

import type { Task, TaskRecurrence } from '@/types';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  transformTaskRow,
  transformTaskRecurrenceRow,
  toTaskRow,
  toStringId,
  type TaskRow,
  type TaskRecurrenceRow,
} from '@/db/transformers';
import { TaskStatusRepository } from '../api/taskStatus';

export class TasksRepository {
  constructor(
    private supabase: SupabaseClient,
    private taskStatusRepo: TaskStatusRepository
  ) { }

  /**
   * Get a task by ID with statuses and recurrence
   */
  async getById(id: number): Promise<Task | null> {
    const { data, error } = await this.supabase
      .from('tasks')
      .select('*')
      .eq('id', toStringId(id))
      .maybeSingle();

    if (error || !data) return null;

    const [taskStatuses, recurrence] = await Promise.all([
      this.taskStatusRepo.getByTaskId(id),
      this.getRecurrence(id),
    ]);

    return transformTaskRow(data as TaskRow, taskStatuses, recurrence || undefined);
  }

  /**
   * Get all tasks with optional filters
   */
  async getAll(filters?: {
    projectId?: number;
    creatorId?: number;
    userId?: number; // Tasks assigned to user
  }): Promise<Task[]> {
    let query = this.supabase.from('tasks').select('*');

    if (filters?.projectId !== undefined) {
      query = query.eq('project_id', toStringId(filters.projectId));
    }

    if (filters?.creatorId !== undefined) {
      query = query.eq('creator_id', toStringId(filters.creatorId));
    }

    const { data, error } = await query.order('created_at', { ascending: false });

    if (error || !data) return [];

    // If filtering by userId, filter tasks that have status for that user OR were created by that user
    let tasks = data as TaskRow[];
    if (filters?.userId !== undefined) {
      const userId = filters.userId;
      const taskIds = tasks.map((t) => Number(t.id));
      const statuses = await this.taskStatusRepo.getByTaskIds(taskIds);
      const userTaskIds = new Set(
        statuses.filter((s) => s.userId === userId).map((s) => s.taskId)
      );
      tasks = tasks.filter((t) => {
        const taskId = Number(t.id);
        const creatorId = Number(t.creator_id);
        return userTaskIds.has(taskId) || creatorId === userId;
      });
    }

    // Fetch statuses and recurrences for all tasks
    const taskIds = tasks.map((t) => Number(t.id));
    const [allStatuses, allRecurrences] = await Promise.all([
      this.taskStatusRepo.getByTaskIds(taskIds),
      this.getRecurrencesForTasks(taskIds),
    ]);

    return tasks.map((row: TaskRow) => {
      const taskId = Number(row.id);
      const taskStatuses = allStatuses.filter((s) => s.taskId === taskId);
      const recurrence = allRecurrences.find((r) => r.taskId === taskId);
      return transformTaskRow(row, taskStatuses, recurrence);
    });
  }

  /**
   * Create a new task
   */
  async create(taskData: Omit<Task, 'id' | 'createdAt' | 'updatedAt'>): Promise<Task> {
    console.log('[TasksRepository] Creating task:', JSON.stringify(taskData, null, 2));

    const row = toTaskRow(taskData);
    console.log('[TasksRepository] Transformed to row:', JSON.stringify(row, null, 2));

    const now = new Date().toISOString();

    const insertPayload = {
      ...row,
      created_at: now,
      updated_at: now,
    };

    console.log('[TasksRepository] Insert payload:', JSON.stringify(insertPayload, null, 2));

    const { data, error, status, statusText } = await this.supabase
      .from('tasks')
      .insert(insertPayload)
      .select()
      .single();

    console.log('[TasksRepository] Supabase response - status:', status, 'statusText:', statusText);

    if (error) {
      console.error('[TasksRepository] Create task error:', error);
      console.error('[TasksRepository] Error code:', error.code, 'Message:', error.message, 'Details:', error.details);
      throw error;
    }

    console.log('[TasksRepository] Task insert returned:', data);

    // VERIFICATION: Query the task back to confirm it was actually persisted
    const { data: verifyData, error: verifyError } = await this.supabase
      .from('tasks')
      .select('*')
      .eq('id', data.id)
      .single();

    if (verifyError || !verifyData) {
      console.error('[TasksRepository] ❌ VERIFICATION FAILED - Task not found after insert!');
      console.error('[TasksRepository] Verify error:', verifyError);
      console.error('[TasksRepository] This usually means RLS (Row Level Security) is blocking the insert.');
      console.error('[TasksRepository] Check Supabase Dashboard -> Authentication -> Policies for the tasks table.');
      console.error('[TasksRepository] Make sure RLS is DISABLED or proper INSERT policies exist.');
      throw new Error(`Task creation verification failed. The task was not persisted. Check RLS policies on tasks table.`);
    }

    console.log('[TasksRepository] ✅ VERIFICATION SUCCESS - Task confirmed in database:', verifyData);

    const task = transformTaskRow(data as TaskRow);
    return task;
  }

  /**
   * Update an existing task
   */
  async update(id: number, taskData: Partial<Task>): Promise<Task> {
    const row = toTaskRow(taskData);
    row.updated_at = new Date().toISOString();

    const { data, error } = await this.supabase
      .from('tasks')
      .update(row)
      .eq('id', toStringId(id))
      .select()
      .single();

    if (error) throw error;

    const [taskStatuses, recurrence] = await Promise.all([
      this.taskStatusRepo.getByTaskId(id),
      this.getRecurrence(id),
    ]);

    return transformTaskRow(data as TaskRow, taskStatuses, recurrence || undefined);
  }

  /**
   * Delete a task
   */
  async delete(id: number): Promise<void> {
    // Delete related records first — every step error-checked. The live
    // schema's notifications_task_id_fkey is ON DELETE NO ACTION until 004 is
    // applied on prod (pre-004: a task that ever raised a notification cannot
    // be deleted standalone — L4d suite, run 28), so notifications must be
    // cleared explicitly here; the other children are cleared for standalone
    // safety too (callers' atomic ops also clean up — belt and braces).
    // Silent child failures would surface later as a bare 23503 on the task
    // delete, masking the real cause.
    await this.taskStatusRepo.deleteByTaskId(id);
    const { error: recErr } = await this.supabase
      .from('task_recurrence')
      .delete()
      .eq('task_id', toStringId(id));
    if (recErr) throw recErr;
    const { error: notifErr } = await this.supabase
      .from('notifications')
      .delete()
      .eq('task_id', toStringId(id));
    if (notifErr) throw notifErr;
    const { error: logsErr } = await this.supabase
      .from('completion_logs')
      .delete()
      .eq('task_id', toStringId(id));
    if (logsErr) throw logsErr;

    // Row-count check (D-104): under scoped policies a refused delete can
    // return success with 0 affected rows — that must surface as an error,
    // never as a silent success. count requires { count: 'exact' } (adds the
    // Prefer: count header); .select() alone never populates it (reviewer
    // CRITICAL, run 53).
    const { error, count } = await this.supabase
      .from('tasks')
      .delete({ count: 'exact' })
      .eq('id', toStringId(id))
      .select('id');
    if (error) throw error;
    if ((count ?? 0) === 0) {
      throw new Error('Task not found or you do not have permission to delete it.');
    }
  }

  /**
   * Get task recurrence
   */
  async getRecurrence(taskId: number): Promise<TaskRecurrence | null> {
    const { data, error } = await this.supabase
      .from('task_recurrence')
      .select('*')
      .eq('task_id', toStringId(taskId))
      .maybeSingle();

    if (error || !data) return null;
    return transformTaskRecurrenceRow(data as TaskRecurrenceRow);
  }

  /**
   * Get recurrences for multiple tasks
   */
  async getRecurrencesForTasks(taskIds: number[]): Promise<TaskRecurrence[]> {
    if (taskIds.length === 0) return [];

    const { data, error } = await this.supabase
      .from('task_recurrence')
      .select('*')
      .in('task_id', taskIds.map(toStringId));

    if (error || !data) return [];
    return data.map((row: TaskRecurrenceRow) => transformTaskRecurrenceRow(row));
  }

  /**
   * Create or update task recurrence
   */
  async upsertRecurrence(recurrence: Omit<TaskRecurrence, 'id'>): Promise<TaskRecurrence> {
    const row = {
      task_id: toStringId(recurrence.taskId),
      recurrence_pattern: recurrence.recurrencePattern,
      recurrence_interval: recurrence.recurrenceInterval,
      next_occurrence: recurrence.nextOccurrence.toISOString(),
      end_of_recurrence: recurrence.endOfRecurrence?.toISOString() || null,
    };

    const { data, error } = await this.supabase
      .from('task_recurrence')
      .upsert(row, {
        onConflict: 'task_id',
      })
      .select()
      .single();

    if (error) throw error;
    return transformTaskRecurrenceRow(data as TaskRecurrenceRow);
  }

  /**
   * Delete task recurrence
   */
  async deleteRecurrence(taskId: number): Promise<void> {
    const { error } = await this.supabase
      .from('task_recurrence')
      .delete()
      .eq('task_id', toStringId(taskId));

    if (error) throw error;
  }
}


