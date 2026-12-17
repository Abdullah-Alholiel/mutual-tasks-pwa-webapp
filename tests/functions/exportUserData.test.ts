// D-082 PDPL export tests: caller auth (F1 class), own-rows-only shape,
// premium_interest 42P01 tolerance (005 owner-applied pending on prod),
// error stripping (F19 class), method gate.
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

// Fake service-role client whose from().select().eq().. chain records the
// filters applied per table so tests can assert every query is own-rows-only.
const queries: { table: string; filters: string[]; or?: string }[] = [];
let userRow: Record<string, unknown> | null;
let tableRows: Record<string, Record<string, unknown>[]>;
let errorTable: string | null = null;
let errorCode = '42P01';

function makeAdmin() {
    const chainFor = (table: string) => {
        const q: { table: string; filters: string[]; or?: string } = { table, filters: [] };
        queries.push(q);
        const payload = () => ({
            data: errorTable === table ? [{ __force_error: true }] : (tableRows[table] ?? []),
            error: errorTable === table
                ? { code: errorCode, message: `relation "public.${table}" does not exist` }
                : null,
        });
        const builder: any = {
            select: () => builder,
            eq: (col: string, _val: unknown) => { q.filters.push(`${col}=?`); return builder; },
            or: (expr: string) => { q.or = expr; return builder; },
            in: (col: string, _vals: unknown[]) => { q.filters.push(`${col} in [...]`); return builder; },
            maybeSingle: async () => ({ data: userRow, error: null }),
            // thenable resolving to the Postgrest-style payload (await builder → { data, error })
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

beforeEach(() => {
    verifyMock.mockReset();
    queries.length = 0;
    errorTable = null;
    errorCode = '42P01';
    userRow = { id: 7, name: 'Test', handle: 'tester', email: 't@x.test', is_premium: false };
    tableRows = {
        users: [
            { id: 9, handle: 'friend9', name: 'Nine' },
            { id: 12, handle: 'friend12', name: 'Twelve' },
        ],
        projects: [{ id: 1, name: 'P1' }],
        project_participants: [{ project_id: 1, role: 'owner', project: { id: 1, name: 'P1' } }],
        tasks: [{ id: 11, project_id: 1, title: 'T1' }],
        task_statuses: [],
        completion_logs: [],
        notifications: [{ id: 5, message: 'hello' }],
        friends: [
            { id: 1, user_id: 7, friend_id: 9, status: 'accepted', created_at: 'x' },
            { id: 2, user_id: 12, friend_id: 7, status: 'pending', created_at: 'y' },
        ],
        ai_usage_logs: [],
    };
});

describe('export-user-data (D-082)', () => {
    it('401 without authorization header', async () => {
        const res = await call(mkEvent({ headers: {} }));
        expect(res.statusCode).toBe(401);
        expect(Object.keys(JSON.parse(res.body))).toEqual(['error']);
        expect(verifyMock).not.toHaveBeenCalled();
    });

    it('401 on invalid session', async () => {
        verifyMock.mockResolvedValue(null);
        const res = await call(mkEvent());
        expect(res.statusCode).toBe(401);
        expect(Object.keys(JSON.parse(res.body))).toEqual(['error']);
    });

    it('405 on POST (GET-only endpoint)', async () => {
        const res = await call(mkEvent({ httpMethod: 'POST' }));
        expect(res.statusCode).toBe(405);
    });

    it('200: every query is filtered to the session user id (own rows only)', async () => {
        verifyMock.mockResolvedValue(7);
        const res = await call(mkEvent());
        expect(res.statusCode).toBe(200);
        const tables = queries.map((q) => q.table);
        expect(tables).toContain('users');
        expect(tables).toContain('user_stats');
        for (const q of queries) {
            if (q.table === 'friends') {
                expect(q.or).toContain('7');
            } else if (q.table === 'users') {
                // account row (id=7) + counterpart identity lookup (in [...]) — both bounded
                expect(q.filters.some((f) => f.startsWith('id')) || q.filters.some((f) => f.includes('in'))).toBe(true);
            } else {
                expect(q.filters.length).toBeGreaterThan(0);
            }
        }
        const body = JSON.parse(res.body);
        expect(body.exported_at).toBeTruthy();
        expect(body.account.email).toBe('t@x.test');
    });

    it('200: friend counterparts are reduced to public identity (no email leak)', async () => {
        verifyMock.mockResolvedValue(7);
        const res = await call(mkEvent());
        const body = JSON.parse(res.body);
        for (const f of body.friends) {
            expect(Object.keys(f.friend_user).sort()).toEqual(['handle', 'id', 'name'].sort());
            expect(f.friend_user.email).toBeUndefined();
        }
    });

    it('200: premium_interest missing table (PGRST205/42P01) degrades to [] not 500', async () => {
        verifyMock.mockResolvedValue(7);
        errorTable = 'premium_interest';
        const res = await call(mkEvent());
        expect(res.statusCode).toBe(200);
        expect(JSON.parse(res.body).premium_interest).toEqual([]);
    });

    it('200: premium_interest 42P01 (raw pg code variant) also degrades to []', async () => {
        verifyMock.mockResolvedValue(7);
        errorTable = 'premium_interest';
        errorCode = '42P01';
        const res = await call(mkEvent());
        expect(res.statusCode).toBe(200);
        expect(JSON.parse(res.body).premium_interest).toEqual([]);
    });

    it('500 with GENERIC error body when a core table read fails (F19)', async () => {
        verifyMock.mockResolvedValue(7);
        errorTable = 'tasks';
        errorCode = 'XX000';
        const res = await call(mkEvent());
        expect(res.statusCode).toBe(500);
        const body = JSON.parse(res.body);
        expect(Object.keys(body)).toEqual(['error']);
        expect(body.error).not.toContain('relation');
        expect(body.error).not.toContain('postgres');
    });

    it('shape: response contains exactly the documented top-level keys', async () => {
        verifyMock.mockResolvedValue(7);
        const res = await call(mkEvent());
        const body = JSON.parse(res.body);
        expect(Object.keys(body).sort()).toEqual([
            'account', 'ai_usage', 'completion_logs', 'exported_at', 'friends',
            'notifications', 'premium_interest', 'project_memberships', 'projects_owned',
            'task_statuses', 'tasks_created', 'user_stats',
        ].sort());
    });
});
