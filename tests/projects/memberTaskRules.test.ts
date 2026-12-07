// ============================================================================
// D-103/D-104 owner rulings (2026-12-02) — members add tasks, never edit/delete
// ============================================================================
// Pins the app-side behavior the rulings require:
// 1. getProjectsWhereCanCreateTasks offers ANY active member's projects
//    (plain members get New Task; the old owner/manager-only filter is gone).
// 2. notifyTaskCreated notifies ALL active participants except the creator —
//    owner and managers included (the ruling's "managers and owners will be
//    notified that a task is made").
// 3. The modify gate refuses plain members and accepts owner/managers
//    (projectPermissions.canManage — the rule both the TaskCard gate and the
//    new handler-level guards mirror).

import { describe, it, expect, vi, beforeEach } from 'vitest';

// The notification service resolves the db client lazily on every call, so a
// holder + vi.mock routes every lookup (including re-imports) to the mock.
let dbRef: {
  tasks: { getById: ReturnType<typeof vi.fn> };
  projects: { getById: ReturnType<typeof vi.fn> };
  users: { getById: ReturnType<typeof vi.fn> };
  notifications: { create: ReturnType<typeof vi.fn> };
};

vi.mock('@/db', () => ({
  getDatabaseClient: () => dbRef,
}));

vi.mock('@/lib/onesignal/pushNotificationApi', () => ({
  sendPushNotification: vi.fn(async () => true),
}));

import { getProjectsWhereCanCreateTasks } from '../../src/lib/projects/projectUtils';
import { notificationService } from '../../src/lib/notifications/notificationService';
import { getProjectPermissions } from '../../src/lib/projects/projectPermissions';
import type { Project } from '../../src/types';

// ---- helpers ---------------------------------------------------------------

let idSeq = 100;
const uid = () => ++idSeq;

function makeProject(opts: {
  ownerId: number;
  participants?: Array<{ userId: number; role?: string; removedAt?: string | null }>;
}): Project {
  return {
    id: String(uid()),
    name: 'P',
    ownerId: String(opts.ownerId),
    isPublic: false,
    participantRoles: (opts.participants ?? []).map(p => ({
      userId: String(p.userId),
      role: p.role ?? 'member',
      removedAt: p.removedAt ?? null,
    })),
  } as unknown as Project;
}

// ---- 1. New Task offered to every active member ----------------------------

describe('getProjectsWhereCanCreateTasks (D-104: members may add tasks)', () => {
  it('offers a project to a PLAIN active member (not only owner/manager)', () => {
    const owner = uid();
    const member = uid();
    const projects = [
      makeProject({ ownerId: owner, participants: [{ userId: member, role: 'member' }] }),
    ];
    expect(getProjectsWhereCanCreateTasks(projects, member)).toHaveLength(1);
  });

  it('still offers the project to the owner and managers', () => {
    const owner = uid();
    const manager = uid();
    const projects = [
      makeProject({ ownerId: owner, participants: [{ userId: manager, role: 'manager' }] }),
    ];
    expect(getProjectsWhereCanCreateTasks(projects, owner)).toHaveLength(1);
    expect(getProjectsWhereCanCreateTasks(projects, manager)).toHaveLength(1);
  });

  it('does NOT offer the project to a removed member or a non-member', () => {
    const owner = uid();
    const removed = uid();
    const outsider = uid();
    const projects = [
      makeProject({
        ownerId: owner,
        participants: [{ userId: removed, role: 'member', removedAt: '2026-12-01T00:00:00Z' }],
      }),
    ];
    expect(getProjectsWhereCanCreateTasks(projects, removed)).toHaveLength(0);
    expect(getProjectsWhereCanCreateTasks(projects, outsider)).toHaveLength(0);
  });
});

// ---- 2. task_created recipients: owner + managers included -----------------

describe('notifyTaskCreated recipients (D-103: owner and managers are notified)', () => {
  let notified: number[];

  beforeEach(() => {
    notified = [];
    dbRef = {
      tasks: { getById: vi.fn(async () => ({ id: 555, title: 'T' })) },
      projects: { getById: vi.fn(async () => null) }, // replaced per-test
      users: { getById: vi.fn(async (id: number) => ({ id, name: `u${id}` })) },
      notifications: {
        create: vi.fn(async (row: { userId: number }) => {
          notified.push(row.userId);
          return row;
        }),
      },
    };
  });

  it('sends to every active participant except the creator, owner and managers included', async () => {
    const owner = uid();
    const manager = uid();
    const creator = uid();
    const otherMember = uid();
    const projectId = uid();

    dbRef.projects.getById.mockResolvedValue({
      id: projectId,
      name: 'Proj',
      participantRoles: [
        { userId: owner, role: 'owner', removedAt: null },
        { userId: manager, role: 'manager', removedAt: null },
        { userId: creator, role: 'member', removedAt: null },
        { userId: otherMember, role: 'member', removedAt: null },
      ],
    });

    await notificationService.notifyTaskCreated(555, projectId, creator);

    expect(notified).toHaveLength(3);
    expect(notified).not.toContain(creator);
    expect(notified).toContain(owner);
    expect(notified).toContain(manager);
    expect(notified).toContain(otherMember);
  });

  it('does not notify removed participants', async () => {
    const owner = uid();
    const creator = uid();
    const removed = uid();
    const projectId = uid();

    dbRef.projects.getById.mockResolvedValue({
      id: projectId,
      name: 'Proj',
      participantRoles: [
        { userId: owner, role: 'owner', removedAt: null },
        { userId: creator, role: 'member', removedAt: null },
        { userId: removed, role: 'member', removedAt: '2026-12-01T00:00:00Z' },
      ],
    });

    await notificationService.notifyTaskCreated(555, projectId, creator);

    expect(notified).toEqual([owner]);
    expect(notified).not.toContain(removed);
    expect(notified).not.toContain(creator);
  });
});

// ---- 3. the modify gate: members cannot modify -----------------------------

describe('modify gate (D-104: edit/delete owner/managers only)', () => {
  it('owner and manager can manage; plain member cannot', () => {
    const owner = uid();
    const manager = uid();
    const member = uid();
    const project = { id: '1', ownerId: String(owner), isPublic: false } as unknown as Project;

    const part = (userId: number, role: string) =>
      [{ userId: String(userId), role }] as never;

    expect(getProjectPermissions(project, owner, part(manager, 'manager')).canManage).toBe(true);
    expect(getProjectPermissions(project, manager, part(manager, 'manager')).canManage).toBe(true);
    expect(getProjectPermissions(project, member, part(member, 'member')).canManage).toBe(false);
  });
});
