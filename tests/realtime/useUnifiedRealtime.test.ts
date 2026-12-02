// D-097 regression tests: useUnifiedRealtime must NEVER write a raw snake_case
// realtime row into a cache, and must only touch caches whose query-key root
// matches the changed table. The crash (runs 40/41): a tasks INSERT was
// prepended into EVERY array cache — the notifications list cache received a
// raw task row (no isRead/createdAt in camelCase), Inbox's grouping then hit
// formatDistanceToNow(new Date(undefined)) → date-fns RangeError → Page Error.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// The hook module wires a shared supabase client + logger; tests only exercise
// the pure cache-update path, so stub the network side before import.
vi.mock('@/lib/supabaseClient', () => ({
  getSharedSupabaseClient: () => null,
}));
vi.mock('@/lib/monitoring/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/notifications/browserNotificationService', () => ({
  browserNotificationService: { showNotification: vi.fn() },
}));

import { updateAllCaches } from '@/features/realtime/useUnifiedRealtime';
import type { Payload } from '@/features/realtime/useUnifiedRealtime';

type QueryClientLike = Parameters<typeof updateAllCaches>[0];

const rawTaskRow = {
  id: 555,
  project_id: 9,
  creator_id: 18,
  title: 'Due today repro task',
  type: 'once',
  due_date: '2026-12-02T23:59:00+00:00',
  created_at: '2026-12-02T10:00:00+00:00',
  updated_at: '2026-12-02T10:00:00+00:00',
};

const rawNotificationRow = {
  id: 'abc-1',
  user_id: '18',
  type: 'friend_request',
  message: 'you have a request',
  created_at: '2026-12-02T10:00:00+00:00',
  is_read: false,
  email_sent: false,
};

// Query keys the live app holds while Home/Projects render (see queryKeys.ts
// + useTasks.ts). notifications/projects/taskStatuses caches carry TRANSFORMED
// (camelCase) entities — exactly the shape the raw sweep used to poison.
const LIVE_KEYS = [
  ['notifications', 18, 'list'],
  ['tasks', 'today', 18],
  ['tasks', 'user', 18],
  ['tasks', 'project', 9],
  ['task', 555],
  ['projects', 'list'],
  ['taskStatuses', 18],
  ['completionLogs', 18],
];

interface Harness {
  touched: string[];
  stores: Map<string, unknown>;
  client: QueryClientLike;
}

function makeHarness(initial: Map<string, unknown>): Harness {
  const touched: string[] = [];
  const stores = new Map<string, unknown>();
  const client = {
    getQueryCache: () => ({
      findAll: () => LIVE_KEYS.map(queryKey => ({ queryKey })),
    }),
    getQueryData: (key: readonly unknown[]) => initial.get(JSON.stringify(key)),
    setQueryData: (key: readonly unknown[], data: unknown) => {
      touched.push(JSON.stringify(key));
      stores.set(JSON.stringify(key), data);
    },
  } as unknown as QueryClientLike;
  return { touched, stores, client };
}

const tasksInsertPayload = {
  eventType: 'INSERT',
  table: 'tasks',
  schema: 'public',
  new: rawTaskRow,
  old: null,
} as unknown as Payload;

describe('D-097: realtime cache updates never poison caches with raw rows', () => {
  beforeEach(() => vi.clearAllMocks());

  it('a tasks INSERT touches ONLY tasks-rooted caches; notifications/projects/taskStatuses keep their identity', () => {
    const notificationsCache = [{ id: 1, userId: '18', isRead: false, createdAt: new Date() }];
    const projectsCache = [{ id: 9, name: 'p', ownerId: 18, createdAt: new Date() }];
    const statusesCache = [{ id: 1, taskId: 555, userId: 18, status: 'active' }];
    const initial = new Map<string, unknown>([
      [JSON.stringify(['notifications', 18, 'list']), notificationsCache],
      [JSON.stringify(['projects', 'list']), projectsCache],
      [JSON.stringify(['taskStatuses', 18]), statusesCache],
      [JSON.stringify(['tasks', 'today', 18]), []],
    ]);
    const { touched, stores, client } = makeHarness(initial);

    updateAllCaches(client, tasksInsertPayload, 'tasks');

    for (const key of touched) {
      expect(['tasks', 'task']).toContain(JSON.parse(key)[0]);
    }
    // untouched caches keep object identity — the poisoning is impossible
    expect(stores.get(JSON.stringify(['notifications', 18, 'list']))).toBeUndefined();
    expect(stores.get(JSON.stringify(['projects', 'list']))).toBeUndefined();
    expect(stores.get(JSON.stringify(['taskStatuses', 18]))).toBeUndefined();
    // today-list got the transformed row
    const todayAfter = stores.get(JSON.stringify(['tasks', 'today', 18])) as unknown[];
    expect(todayAfter).toHaveLength(1);
    const written = todayAfter[0] as Record<string, unknown>;
    expect(written).toMatchObject({ id: 555, projectId: 9, creatorId: 18 });
    // dueDate is a REAL valid Date — an Invalid Date (new Date(undefined))
    // must never enter a cache; that was the original crash mode.
    expect(written.dueDate).toBeInstanceOf(Date);
    expect((written.dueDate as Date).getTime()).not.toBeNaN();
    expect(written.due_date).toBeUndefined();
  });

  it('a notifications INSERT produces NO optimistic writes anywhere (invalidation-only)', () => {
    const initial = new Map<string, unknown>([
      [JSON.stringify(['notifications', 18, 'list']), [{ id: 1, isRead: false }]],
      [JSON.stringify(['tasks', 'today', 18]), []],
    ]);
    const { touched, client } = makeHarness(initial);
    updateAllCaches(client, {
      eventType: 'INSERT',
      table: 'notifications',
      schema: 'public',
      new: rawNotificationRow,
      old: null,
    } as unknown as Payload, 'notifications');
    expect(touched).toEqual([]);
  });

  it('a tasks UPDATE into a task array merges WITHOUT erasing embedded camelCase fields', () => {
    const existing = {
      id: 555, projectId: 9, creatorId: 18, title: 'old title', type: 'once',
      dueDate: new Date('2026-12-02T23:59:00Z'), taskStatus: [{ id: 1, taskId: 555, userId: 18, status: 'active' }],
    };
    const initial = new Map<string, unknown>([
      [JSON.stringify(['tasks', 'project', 9]), [existing]],
    ]);
    const { stores, client } = makeHarness(initial);
    updateAllCaches(client, {
      eventType: 'UPDATE',
      table: 'tasks',
      schema: 'public',
      new: { ...rawTaskRow, title: 'renamed' },
      old: { ...rawTaskRow, title: 'old title' },
    } as unknown as Payload, 'tasks');
    const after = (stores.get(JSON.stringify(['tasks', 'project', 9])) as unknown[])[0] as Record<string, unknown>;
    expect(after.title).toBe('renamed');
    // embedded statuses survive the merge (no undefined-carryover)
    expect(after.taskStatus).toEqual(existing.taskStatus);
    // the merge writes camelCase, never the raw column
    expect(after.due_date).toBeUndefined();
    expect(after.dueDate).toBeInstanceOf(Date);
  });

  it('a tasks DELETE removes the transformed entity from task arrays by id', () => {
    const task = { id: 555, projectId: 9, title: 'x', dueDate: new Date() };
    const initial = new Map<string, unknown>([
      [JSON.stringify(['tasks', 'today', 18]), [task]],
    ]);
    const { stores, client } = makeHarness(initial);
    updateAllCaches(client, {
      eventType: 'DELETE',
      table: 'tasks',
      schema: 'public',
      new: null,
      old: rawTaskRow,
    } as unknown as Payload, 'tasks');
    expect(stores.get(JSON.stringify(['tasks', 'today', 18]))).toEqual([]);
  });

  it('an untransformable tasks row (missing required columns) writes NOTHING instead of guessing', () => {
    const initial = new Map<string, unknown>([
      [JSON.stringify(['tasks', 'today', 18]), [{ id: 1 }]],
    ]);
    const { touched, client } = makeHarness(initial);
    updateAllCaches(client, {
      eventType: 'INSERT',
      table: 'tasks',
      schema: 'public',
      new: { id: 555 }, // partial row — no project_id/creator_id/due_date
      old: null,
    } as unknown as Payload, 'tasks');
    expect(touched).toEqual([]);
  });

  it('non-tasks / non-task cache roots are never touched even for a tasks event', () => {
    const initial = new Map<string, unknown>([
      [JSON.stringify(['completionLogs', 18]), [{ id: 'log1' }]],
      [JSON.stringify(['friends']), []],
    ]);
    const { touched, client } = makeHarness(initial);
    updateAllCaches(client, tasksInsertPayload, 'tasks');
    expect(touched).toEqual([]);
  });
});
