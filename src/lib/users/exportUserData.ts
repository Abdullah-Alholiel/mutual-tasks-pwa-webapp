/**
 * Client adapter for GET /api/export-user-data (D-082, PDPL export).
 * The ONLY place the endpoint's JSON shape becomes this app's types.
 *
 * Server contract (netlify/functions/export-user-data.ts):
 *   200 { exported_at, account, user_stats, projects_owned[],
 *         project_memberships[], tasks_created[], task_statuses[],
 *         completion_logs[], notifications[], friends[], ai_usage[],
 *         premium_interest[] }
 *   401 { error } — session expired → user must sign in again
 *   405/429/500 { error } — generic messages
 * Download happens client-side (Blob + <a download>) so the file never
 * touches a third party.
 */

export interface ExportData {
  exported_at: string;
  account: Record<string, unknown> | null;
  user_stats: Record<string, unknown> | null;
  projects_owned: Record<string, unknown>[];
  project_memberships: Record<string, unknown>[];
  tasks_created: Record<string, unknown>[];
  task_statuses: Record<string, unknown>[];
  completion_logs: Record<string, unknown>[];
  notifications: Record<string, unknown>[];
  friends: Record<string, unknown>[];
  ai_usage: Record<string, unknown>[];
  premium_interest: Record<string, unknown>[];
}

export type ExportUiState =
  | { s: 'idle' }
  | { s: 'loading' }
  | { s: 'done'; fileName: string; count: number }
  | { s: 'error'; retryable: boolean };

export async function downloadMyData(
  token: string,
): Promise<{ ok: true; fileName: string; count: number } | { ok: false; retryable: boolean }> {
  let res: Response;
  try {
    res = await fetch('/api/export-user-data', {
      method: 'GET',
      headers: { authorization: `Bearer ${token}` },
    });
  } catch {
    return { ok: false, retryable: true };
  }

  if (res.status === 401) return { ok: false, retryable: false };

  if (!res.ok) return { ok: false, retryable: true };

  let data: ExportData;
  try {
    data = (await res.json()) as ExportData;
  } catch {
    return { ok: false, retryable: true };
  }
  if (!data || typeof data.exported_at !== 'string' || !data.account) {
    return { ok: false, retryable: true };
  }

  const count =
    data.projects_owned.length +
    data.project_memberships.length +
    data.tasks_created.length +
    data.task_statuses.length +
    data.completion_logs.length +
    data.notifications.length +
    data.friends.length +
    data.ai_usage.length +
    data.premium_interest.length;

  const dateStamp = data.exported_at.slice(0, 10).replace(/-/g, '');
  const fileName = `momentum-export-${dateStamp}.json`;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return { ok: true, fileName, count };
}
