// D-153 caller-isolation tests for GET /api/export-user-data (PDPL export).
//
// What the D-082 suite already covers: 401 (no header / invalid session),
// 405, per-query filter PRESENCE, friend identity reduction, shape, error
// paths. What this file adds — the isolation guarantees D-153 asks for:
//   1. OWN-ROWS-ONLY: with MULTI-USER rows in the fake DB, the handler
//      returns ONLY caller-7 rows in every payload array (a wrong row in the
//      fixture never leaks) and asserts the EXACT filter values applied per
//      table (not just "some filter exists").
//   2. FOREIGN-TOKEN: a token resolving to a DIFFERENT user (12) gets only
//      user-12 rows and never sees user-7 data.
//   3. TOKEN→USER BINDING: userId comes from the SESSION (verifyMagicLinkSession
//      receives the raw bearer token; the handler never reads a client-supplied
//      user id).
// Analysis-only finding: the endpoint's contract is already correct — userId
// comes only from the session, every query is eq('…', userId) or an
// friends .or() on the same id. No code change in this PR (D-153: "if the
// code is wrong, report it as a finding and do not fix it in the same PR").
import { describe, it, expect, vi, beforeEach } from 'vitest';

const verifyMock = vi.fn();

vi.mock('../../netlify/functions/shared/utils', () => ({
    verifyMagicLinkSession: (...args: unknown[]) => verifyMock(...args),
    getCorsHeaders: (origin?: string | null) => ({
        'Access-Control-Allow-Headers': 'Content-Type, authorization',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        ...(origin && { 'Access-Control-Allow-Origin': origin }),
    }),
    getSupabaseAdmin: () => makeAdmin(),
}));

// Fake service-role client that RECORDS the exact filter values per table and
// returns multi-user rows; the payload() step filters rows by the recorded
// user filter so returned data mirrors what a real PostgREST call would give.
const queries: { table: string; filters: { col: string; val: unknown }[]; or?: string }[] = [];
let userRow: Record<string, unknown> | null;
let tableRows: Record<string, Record<string, unknown>[]>;

function matchesFilters(table: string, row: Record<string, unknown>): boolean {
    const q = queries.filter((x) => x.table === table).slice(-1)[0];
    if (!q) return true;
    for (const f of q.filters) {
        if (Array.isArray(f.val)) {
            if (!(f.val as unknown[]).includes(row[f.col])) return false;
        } else if (row[f.col] !== f.val) return false;
    }
    if (q.or) {
        // or: 'user_id.eq.7,friend_id.eq.7' — row matches either leg
        const legs = q.or.split(',').map((l) => {
            const [col, , val] = l.split('.');
            return { col, val: Number(val) };
        });
        return legs.some((l) => row[l.col] === l.val);
    }
    return true;
}

function makeAdmin() {
    const chainFor = (table: string) => {
        const q: { table: string; filters: { col: string; val: unknown }[]; or?: string } = { table, filters: [] };
        queries.push(q);
        const payload = () => {
            if (errorTable === table) {
                return { data: [{ __force_error: true }], error: { code: errorCode, message: `relation "public.${table}" does not exist` } };
            }
            const rows = (tableRows[table] ?? []).filter((r) => matchesFilters(table, r));
            return { data: rows, error: null };
        };
        const builder: any = {
            select: () => builder,
            eq: (col: string, val: unknown) => { q.filters.push({ col, val }); return builder; },
            or: (expr: string) => { q.or = expr; return builder; },
            in: (col: string, vals: unknown[]) => { q.filters.push({ col, val: vals }); return builder; },
            maybeSingle: async () => {
                const q = queries.filter((x) => x.table === table).slice(-1)[0];
                const ok = userRow && q
                    ? q.filters.every((f) => {
                        if (Array.isArray(f.val)) return (f.val as unknown[]).includes(userRow![f.col]);
                        return userRow![f.col] === f.val;
                    })
                    : false;
                return { data: ok ? userRow : null, error: null };
            },
            then: (onFulfilled: (v: unknown) => unknown) => onFulfilled(payload()),
        };
        return builder;
    };
    return { from: (table: string) => chainFor(table) };
}

import type { Handler } from '@netlify/functions';
import { handler } from '../../netlify/functions/export-user-data';
const exportHandler = handler as Handler;

type HandlerResult = { statusCode: number; body: string; headers?: Record<string, string> };
const call = (event: Record<string, unknown>): Promise<HandlerResult> =>
    exportHandler(event as unknown as Parameters<Handler>[0], {} as never) as Promise<HandlerResult>;

const mkEvent = (overrides: Record<string, unknown> = {}) => ({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer good-token' } as Record<string, string>,
    ...overrides,
});

// Two users' rows side by side: caller (7) and a foreign user (12, plus 13).
const ROWS: Record<string, Record<string, unknown>[]> = {
    users: [
        { id: 7, handle: 'caller', name: 'Caller' },
        { id: 9, handle: 'friend9', name: 'Nine' },
        { id: 12, handle: 'friend12', name: 'Twelve' },
    ],
    user_stats: [
        { user_id: 7, xp: 100 },
        { user_id: 12, xp: 999 },
    ],
    projects: [
        { id: 1, name: 'mine', owner_id: 7 },
        { id: 2, name: 'theirs', owner_id: 12 },
    ],
    project_participants: [
        { project_id: 1, user_id: 7, role: 'owner' },
        { project_id: 2, user_id: 12, role: 'owner' },
    ],
    tasks: [
        { id: 11, creator_id: 7, title: 'T-mine' },
        { id: 22, creator_id: 12, title: 'T-theirs' },
    ],
    task_statuses: [
        { id: 31, user_id: 7, status: 'done' },
        { id: 32, user_id: 12, status: 'done' },
    ],
    completion_logs: [
        { id: 41, user_id: 7, xp_earned: 5 },
        { id: 42, user_id: 12, xp_earned: 50 },
    ],
    notifications: [
        { id: 51, user_id: 7, message: 'mine' },
        { id: 52, user_id: 12, message: 'theirs' },
    ],
    friends: [
        { id: 1, user_id: 7, friend_id: 9, status: 'accepted', created_at: 'x' },
        { id: 2, user_id: 12, friend_id: 7, status: 'pending', created_at: 'y' },
        { id: 3, user_id: 12, friend_id: 13, status: 'accepted', created_at: 'z' },
    ],
    ai_usage_logs: [
        { id: 61, user_id: 7, usage_type: 'desc', count: 1 },
        { id: 62, user_id: 12, usage_type: 'desc', count: 9 },
    ],
    premium_interest: [
        { user_id: 7, email: 't@x.test' },
        { user_id: 12, email: 'twelve@x.test' },
    ],
};

let errorTable: string | null = null;
let errorCode = '42P01';

beforeEach(() => {
    verifyMock.mockReset();
    queries.length = 0;
    errorTable = null;
    errorCode = '42P01';
    userRow = { id: 7, name: 'Caller', handle: 'caller', email: 't@x.test', is_premium: false, user_id: 7 };
    tableRows = JSON.parse(JSON.stringify(ROWS));
});

describe('export-user-data caller isolation (D-153)', () => {
    it('200: caller token gets ONLY the caller\'s rows in every payload array', async () => {
        verifyMock.mockResolvedValue(7);
        const res = await call(mkEvent());
        expect(res.statusCode).toBe(200);
        const body = JSON.parse(res.body);
        console.log('DEBUG BODY', res.body.slice(0, 800));

        expect(body.account.id).toBe(7);
        expect(body.account.email).toBe('t@x.test');
        expect(body.user_stats).toBeTruthy();
        expect((body.user_stats as { user_id: number }).user_id).toBe(7);
        expect(body.projects_owned.map((p: { id: number }) => p.id)).toEqual([1]);
        expect(body.project_memberships.map((m: { project_id: number }) => m.project_id)).toEqual([1]);
        expect(body.tasks_created.map((t: { id: number }) => t.id)).toEqual([11]);
        expect(body.task_statuses.map((s: { id: number }) => s.id)).toEqual([31]);
        expect(body.completion_logs.map((l: { id: number }) => l.id)).toEqual([41]);
        expect(body.notifications.map((n: { id: number }) => n.id)).toEqual([51]);
        expect(body.ai_usage.map((a: { id: number }) => a.id)).toEqual([61]);
        expect(body.premium_interest.map((p: { user_id: number }) => p.user_id)).toEqual([7]);

        // No foreign private data appears in the serialized payload. Friend
        // counterparts legitimately carry their public identity (id/handle/name
        // — the same fields any signed-in user can look up per the privacy
        // policy), so only foreign PRIVATE markers are asserted absent.
        const raw = res.body;
        expect(raw).not.toContain('"id":22');
        expect(raw).not.toContain('T-theirs');
        expect(raw).not.toContain('theirs@x.test');
        expect(raw).not.toContain('"xp":999');
    });

    it('200: friends arrays carry only the caller\'s friendships (both directions)', async () => {
        verifyMock.mockResolvedValue(7);
        const res = await call(mkEvent());
        const body = JSON.parse(res.body);
        // The mapped friend rows carry status/created_at/direction/friend_user —
        // row ids are dropped by design (public identity only). Assert on the
        // counterpart handles instead: caller sees 9 (own row) and 12 (incoming),
        // never 13 (12↔13 has no caller involvement).
        expect(body.friends.map((f: { friend_user: { handle?: string } }) => f.friend_user.handle).sort())
            .toEqual(['friend12', 'friend9'].sort());
        const raw = res.body;
        expect(raw).not.toContain('friend13');
    });

    it('200: FOREIGN token (user 12) gets only user-12 rows, never user-7 data', async () => {
        verifyMock.mockResolvedValue(12);
        userRow = { id: 12, name: 'Twelve', handle: 'friend12', email: 'twelve@x.test', is_premium: false, user_id: 12 };
        const res = await call(mkEvent());
        expect(res.statusCode).toBe(200);
        const body = JSON.parse(res.body);

        expect(body.account.id).toBe(12);
        expect(body.account.email).toBe('twelve@x.test');
        expect(body.user_stats).toBeTruthy();
        expect((body.user_stats as { user_id: number }).user_id).toBe(12);
        expect(body.projects_owned.map((p: { id: number }) => p.id)).toEqual([2]);
        expect(body.tasks_created.map((t: { id: number }) => t.id)).toEqual([22]);
        expect(body.task_statuses.map((s: { id: number }) => s.id)).toEqual([32]);
        expect(body.notifications.map((n: { id: number }) => n.id)).toEqual([52]);

        const raw = res.body;
        expect(raw).not.toContain('t@x.test');
        expect(raw).not.toContain('T-mine');
        expect(raw).not.toContain('"xp":100');
    });

    it('401: missing bearer token never reaches a query', async () => {
        const res = await call(mkEvent({ headers: {} }));
        expect(res.statusCode).toBe(401);
        expect(queries.length).toBe(0);
    });

    it('401: invalid/foreign session token (verify resolves null)', async () => {
        verifyMock.mockResolvedValue(null);
        const res = await call(mkEvent({ headers: { authorization: 'Bearer foreign-token' } }));
        expect(res.statusCode).toBe(401);
        expect(queries.length).toBe(0);
        expect(Object.keys(JSON.parse(res.body))).toEqual(['error']);
    });

    it('session binding: the handler passes the RAW bearer token to verifyMagicLinkSession (user id comes from the session, never the client)', async () => {
        verifyMock.mockResolvedValue(7);
        await call(mkEvent({ headers: { authorization: 'Bearer raw-token-abc' } }));
        expect(verifyMock).toHaveBeenCalledWith('raw-token-abc');
        // Every user-owned table is filtered by the SESSION's id (7), not any
        // client-controllable value.
        const filteredCols = queries.flatMap((q) => q.filters.map((f) => `${q.table}.${f.col}`));
        expect(filteredCols).toContain('user_stats.user_id');
        expect(filteredCols).toContain('projects.owner_id');
        expect(filteredCols).toContain('tasks.creator_id');
        expect(filteredCols).toContain('notifications.user_id');
        for (const q of queries) {
            if (q.table !== 'users') {
                const vals = q.filters.map((f) => (Array.isArray(f.val) ? f.val : [f.val])).flat();
                if (q.or) {
                    expect(q.or).toContain(`user_id.eq.7`);
                    expect(q.or).toContain(`friend_id.eq.7`);
                } else {
                    expect(vals).toContain(7);
                }
            }
        }
    });
});
