// D-20261202-09 remainder (run 61): NotificationsRepository.createMany must apply
// the same in-memory 10s duplicate guard as create(). Under scoped RLS (004) the
// DB pre-read on the RECIPIENT's rows can never match for cross-user sends, so
// the DB dedup is inert there — the in-memory guard is the only working
// cross-user mechanism (owner-kept in the run-55 KEEP disposition).
import { describe, it, expect, vi } from 'vitest';

import { NotificationsRepository } from '@/features/notifications/api/notifications';
import type { Notification } from '@/types';

// Minimal chainable stub matching the repo's query usage
// (.select -> .eq/.is/.gte/.limit -> await; .insert -> await).
function makeSupabase(selectResult: { data: unknown[] | null; error: null }) {
  const supabase = {
    from: vi.fn(() => {
      const chain: Record<string, unknown> = {};
      const thenable = {
        then: (onFulfilled: (r: { data: unknown[] | null; error: null }) => void) =>
          Promise.resolve(selectResult).then(onFulfilled),
      };
      for (const m of ['eq', 'is', 'gte', 'limit']) {
        chain[m] = vi.fn(() => chain);
      }
      chain.select = vi.fn(() => Object.assign(chain, thenable));
      chain.insert = vi.fn().mockResolvedValue({ error: null });
      return chain;
    }),
  } as unknown as any;
  return supabase;
}

function notif(userId: number, message: string): Omit<Notification, 'id' | 'createdAt'> {
  return {
    userId,
    type: 'task_created',
    message,
    projectId: 9,
    taskId: 42,
    isRead: false,
    emailSent: false,
  } as Omit<Notification, 'id' | 'createdAt'>;
}

describe('NotificationsRepository.createMany in-memory dedup guard', () => {
  it('skips the second identical notification within the 10s window (cross-user send, DB pre-read finds nothing)', async () => {
    // DB pre-read always returns empty (scoped RLS: actor cannot read the
    // recipient's rows) — the only dedup left is the in-memory guard.
    const supabase = makeSupabase({ data: [], error: null });
    const repo = new NotificationsRepository(supabase);

    const first = await repo.createMany([notif(7, 'Ahmed completed “Task A” in Project X')]);
    expect(first).toEqual([]);

    const second = await repo.createMany([notif(7, 'Ahmed completed “Task A” in Project X')]);
    expect(second).toEqual([]);

    // Count how many chains actually had insert() invoked. Every from() chain
    // carries an insert stub, so we must count CALLS, not chains.
    const insertCalls = (supabase.from as ReturnType<typeof vi.fn>).mock.results
      .map(r => r.value as { insert: ReturnType<typeof vi.fn> })
      .reduce((n, chain) => n + chain.insert.mock.calls.length, 0);
    expect(insertCalls).toBe(1);
  });

  it('still inserts distinct notifications (guard does not over-suppress)', async () => {
    const supabase = makeSupabase({ data: [], error: null });
    const repo = new NotificationsRepository(supabase);

    await repo.createMany([notif(7, 'message one')]);
    await repo.createMany([notif(7, 'message two')]);

    const insertCalls = (supabase.from as ReturnType<typeof vi.fn>).mock.results
      .map(r => r.value as { insert: ReturnType<typeof vi.fn> })
      .reduce((n, chain) => n + chain.insert.mock.calls.length, 0);
    expect(insertCalls).toBe(2);
  });

  it('keeps two DIFFERENT recipients in one bulk call (guard keys on userId)', async () => {
    const supabase = makeSupabase({ data: [], error: null });
    const repo = new NotificationsRepository(supabase);

    // Reviewer (run 61) MINOR: pin the bulk scenario directly — one createMany
    // carrying two recipients must insert BOTH rows (same message, different
    // userId => different guard keys).
    const result = await repo.createMany([
      notif(7, 'Same message body'),
      notif(8, 'Same message body'),
    ]);
    expect(result).toEqual([]);

    const insertCalls = (supabase.from as ReturnType<typeof vi.fn>).mock.results
      .map(r => r.value as { insert: ReturnType<typeof vi.fn> })
      .reduce((n, chain) => n + chain.insert.mock.calls.length, 0);
    expect(insertCalls).toBe(1);

    const insertedRows = (supabase.from as ReturnType<typeof vi.fn>).mock.results
      .map(r => r.value as { insert: ReturnType<typeof vi.fn> })
      .flatMap(chain => chain.insert.mock.calls)
      .map(call => call[0])
      .flat(2) as { user_id: string }[];
    expect(insertedRows).toHaveLength(2);
    expect(new Set(insertedRows.map(r => r.user_id))).toEqual(new Set(['7', '8']));
  });
});

