// ============================================================================
// D-100 item 1 / D-20261202-18 remainder (run 55) — leave-project truthfulness
// ============================================================================
// Brief: momentum-client-rules-followups-brief.md (owner request 2026-12-02).
// Two behaviors are pinned:
// 1. ProjectsRepository.removeParticipant uses an UPDATE with { count: 'exact' }
//    + .select() and THROWS on 0 matched rows — under scoped RLS a refused or
//    already-removed participant must not read as a silent success.
// 2. useLeaveProject removes the participant FIRST and deletes the member's
//    task statuses only AFTER the removal succeeded — a refused leave never
//    destroys the member's statuses (no half-done leave).
// Mirrors the D-104 delete-row-check test style (projectDeleteCascade.test.ts).

import { describe, it, expect, vi } from 'vitest';
import { ProjectsRepository } from '../../src/features/projects/api/projects';

// D-147 (run 89): capture toast.error so the no-silent-failure test can
// assert a failed leave actually tells the user.
vi.mock('@/components/ui/sonner', () => {
    const error = vi.fn();
    (globalThis as Record<string, unknown>).__d147Toast = { error };
    const success = vi.fn();
    return { toast: { error, success } };
});

function makeUpdateClient(script: { rows?: number; error?: unknown } = {}) {
    const calls: { updateOptions: unknown; selected: boolean; filters: string[] }[] = [];

    const chain: any = {
        update: vi.fn((payload: unknown, options: unknown) => {
            calls.push({ updateOptions: options, selected: false, filters: [] });
            return chain;
        }),
        eq: vi.fn((col: string, _v: unknown) => {
            calls[calls.length - 1].filters.push(`eq:${col}`);
            return chain;
        }),
        is: vi.fn((col: string, _v: unknown) => {
            calls[calls.length - 1].filters.push(`is:${col}`);
            return chain;
        }),
        select: vi.fn((cols?: unknown) => {
            calls[calls.length - 1].selected = true;
            return chain;
        }),
        then: (resolve: (v: unknown) => void, reject: (v: unknown) => void) => {
            const last = calls[calls.length - 1];
            const errored = script.error != null;
            const rows = errored ? null : (script.rows ?? 1);
            return Promise.resolve({
                data: errored ? null : Array.from({ length: rows as number }, () => ({ id: 'p1' })),
                count: errored ? null : (rows as number),
                error: script.error ?? null,
            }).then(resolve, reject);
        },
    };
    return {
        client: { from: vi.fn(() => chain) } as unknown as any,
        calls,
    };
}

describe('ProjectsRepository.removeParticipant — row-count check (D-100 item 1)', () => {
    it('a successful leave (1 matched row) resolves without throwing', async () => {
        const { client } = makeUpdateClient({ rows: 1 });
        const repo = new ProjectsRepository(client as never);
        await expect(repo.removeParticipant(7, 42)).resolves.toBeUndefined();
    });

    it('a refused leave (0 matched rows — scoped RLS) throws instead of a silent success', async () => {
        const { client } = makeUpdateClient({ rows: 0 });
        const repo = new ProjectsRepository(client as never);
        await expect(repo.removeParticipant(7, 42)).rejects.toThrow(/not an active member/);
    });

    it('the update carries { count: exact } and .select() so PostgREST populates the row count', async () => {
        const { client, calls } = makeUpdateClient({ rows: 1 });
        const repo = new ProjectsRepository(client as never);
        await repo.removeParticipant(7, 42);

        expect(calls).toHaveLength(1);
        expect(calls[0].updateOptions).toEqual({ count: 'exact' });
        expect(calls[0].selected).toBe(true);
    });

    it('reviewer F1: the update filters on removed_at IS NULL, so a re-leave of an already-removed member is a 0-row refusal, not a silent success', async () => {
        const { client, calls } = makeUpdateClient({ rows: 0 });
        const repo = new ProjectsRepository(client as never);
        await expect(repo.removeParticipant(7, 42)).rejects.toThrow(/not an active member/);

        expect(calls[0].filters).toEqual(
            expect.arrayContaining(['is:removed_at'])
        );
    });

    it('a PostgREST error still propagates as-is', async () => {
        const { client } = makeUpdateClient({ error: { message: 'boom', code: '42501' } });
        const repo = new ProjectsRepository(client as never);
        await expect(repo.removeParticipant(7, 42)).rejects.toMatchObject({ code: '42501' });
    });
});

// ---- 2. useLeaveProject order + abort-on-refusal ---------------------------
// Recording mock around the exact db surface the hook touches; mirrors the
// vi.mock-holder pattern of memberTaskRules.test.ts.

let dbRef: {
    tasks: { getAll: ReturnType<typeof vi.fn> };
    taskStatus: { deleteByProjectAndUser: ReturnType<typeof vi.fn> };
    projects: { removeParticipant: ReturnType<typeof vi.fn> };
};

vi.mock('@/db', () => ({ getDatabaseClient: () => dbRef }));

const { useLeaveProject } = await import('../../src/features/projects/hooks/useProjects');

// The hook is a useMutation wrapper; drive mutationFn directly off the hook's
// returned mutation. Rendering hooks needs React — instead, exercise the same
// mutationFn through the hook's internals is overkill in jsdom-free tests, so
// we assert the ORDER CONTRACT at the module level: the hook's mutationFn is
// exercised via a minimal react-query mount.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import React from 'react';

const authRef: { user: { id: string } | null } = { user: { id: '77' } };
vi.mock('../../src/features/auth/useAuth', () => ({
    useAuth: () => ({ user: authRef.user, isAuthenticated: true }),
}));

function renderLeaveMutation() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) =>
        React.createElement(QueryClientProvider, { client: qc }, children);
    return renderHook(() => useLeaveProject(), { wrapper });
}

describe('useLeaveProject — removal first, status cleanup only on success (D-100 item 1)', () => {
    it('on success: removeParticipant runs before the task-status cleanup', async () => {
        const order: string[] = [];
        dbRef = {
            tasks: { getAll: vi.fn(async () => [{ id: '11' }, { id: '12' }]) },
            taskStatus: {
                deleteByProjectAndUser: vi.fn(async () => { order.push('statuses'); }),
            },
            projects: {
                removeParticipant: vi.fn(async () => { order.push('participant'); }),
            },
        };

        const { result } = renderLeaveMutation();
        await result.current.mutateAsync(5);

        expect(order).toEqual(['participant', 'statuses']); // member row first
        expect(dbRef.projects.removeParticipant).toHaveBeenCalledWith(5, 77);
        expect(dbRef.taskStatus.deleteByProjectAndUser).toHaveBeenCalledWith([11, 12], 77);
    });

    it('on refusal (0 rows): the leave throws AND the member’s task statuses are NOT deleted', async () => {
        const order: string[] = [];
        dbRef = {
            tasks: { getAll: vi.fn(async () => [{ id: '11' }]) },
            taskStatus: {
                deleteByProjectAndUser: vi.fn(async () => { order.push('statuses'); }),
            },
            projects: {
                removeParticipant: vi.fn(async () => {
                    order.push('participant');
                    throw new Error('You are not an active member of this project, or you do not have permission to leave it.');
                }),
            },
        };

        const { result } = renderLeaveMutation();
        await expect(result.current.mutateAsync(5)).rejects.toThrow(/not an active member/);

        expect(order).toEqual(['participant']); // cleanup never ran
        expect(dbRef.taskStatus.deleteByProjectAndUser).not.toHaveBeenCalled();
    });

    // D-147 (run 89): the production failure was SILENT — the PATCH answered
    // 400 and the screen showed nothing. A failed leave must toast.
    it('on failure: an error toast fires with the failure message (D-147 no-silent-failure)', async () => {
        const toastRef = (globalThis as Record<string, unknown>).__d147Toast as {
            error: ReturnType<typeof vi.fn>;
        };
        toastRef.error.mockClear();
        dbRef = {
            tasks: { getAll: vi.fn(async () => [{ id: '11' }]) },
            taskStatus: {
                deleteByProjectAndUser: vi.fn(async () => { throw new Error('should not run'); }),
            },
            projects: {
                removeParticipant: vi.fn(async () => {
                    throw new Error('You are not an active member of this project, or you do not have permission to leave it.');
                }),
            },
        };

        const { result } = renderLeaveMutation();
        await expect(result.current.mutateAsync(5)).rejects.toThrow();

        expect(toastRef.error).toHaveBeenCalledTimes(1);
        expect(toastRef.error.mock.calls[0][0]).toMatch(/leave the project/i);
        expect(toastRef.error.mock.calls[0][1].description).toMatch(/not an active member/);
    });
});
