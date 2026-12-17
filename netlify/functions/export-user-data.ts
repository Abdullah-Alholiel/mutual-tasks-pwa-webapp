import type { Handler, HandlerEvent } from '@netlify/functions';
import { verifyMagicLinkSession, getCorsHeaders, getSupabaseAdmin } from './shared/utils';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * GET /api/export-user-data — D-082 (PDPL access/portability right).
 * Returns the signed-in user's OWN rows only as one JSON document:
 * no other user's personal data is included (friend counterparts are reduced
 * to public identity: id/handle/name — the same fields any signed-in user can
 * look up by handle, per the privacy policy's "Other users can find you").
 *
 * Contract (docs/plans/2026-11-28-run36-d082-pdpl/01-program-design.md):
 *   caller auth : Bearer session token (verifyMagicLinkSession — F1 class);
 *                 user_id comes from the SESSION, never from the client.
 *   200         : { exported_at, account, user_stats, projects_owned[],
 *                   project_memberships[], tasks_created[], task_statuses[],
 *                   completion_logs[], notifications[], friends[],
 *                   ai_usage[], premium_interest[] }
 *   401         : { error } (no/invalid session — details never leaked)
 *   405         : { error } (method; this endpoint is GET-only)
 *   500         : { error } (generic; full detail logged server-side — F19)
 *   CORS        : origin allowlist via getCorsHeaders (F12)
 * Reads run with the SERVICE-role key (server-side only) and filter every
 * query by the session's user id — RLS is bypassed by that key, so the
 * own-rows-only filter is enforced HERE, in code, per query.
 * premium_interest may not exist yet on prod (005 is owner-applied): a
 * missing table (42P01) degrades that array to [] instead of failing.
 */

interface ExportPayload {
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

const ACCOUNT_COLUMNS = 'id,name,handle,email,timezone,avatar,notification_preferences,created_at,is_premium';

async function fetchOwnRows(
    admin: SupabaseClient,
    userId: number,
): Promise<{ payload: ExportPayload; warnings: string[] }> {
    const warnings: string[] = [];

    const [accountRes, statsRes, ownedRes, membershipsRes, tasksRes, statusesRes, logsRes, notifsRes, friendsRes, usageRes] =
        await Promise.all([
            admin.from('users').select(ACCOUNT_COLUMNS).eq('id', userId).maybeSingle(),
            admin.from('user_stats').select('*').eq('user_id', userId).maybeSingle(),
            admin.from('projects').select('id,name,description,icon,color,is_public,total_tasks,created_at,updated_at').eq('owner_id', userId),
            admin.from('project_participants').select('project_id,role,added_at,removed_at,project:projects(id,name,icon,color)').eq('user_id', userId),
            admin.from('tasks').select('id,project_id,title,description,type,due_date,created_at,updated_at').eq('creator_id', userId),
            admin.from('task_statuses').select('id,task_id,status,archived_at,recovered_at,ring_color,completed_at').eq('user_id', userId),
            admin.from('completion_logs').select('id,task_id,difficulty_rating,penalty_applied,xp_earned,created_at').eq('user_id', userId),
            admin.from('notifications').select('id,type,message,task_id,project_id,created_at,is_read,email_sent').eq('user_id', userId),
            admin.from('friends').select('id,user_id,friend_id,status,created_at').or(`user_id.eq.${userId},friend_id.eq.${userId}`),
            admin.from('ai_usage_logs').select('id,usage_type,usage_date,count,created_at').eq('user_id', userId),
        ]);

    if (accountRes.error) throw accountRes.error;
    // Fail loudly on ANY core-table read error — a partial export served with
    // 200 would silently under-report the user's own data (caught by test).
    for (const r of [ownedRes, membershipsRes, tasksRes, statusesRes, logsRes, notifsRes, usageRes]) {
        if (r.error) throw r.error;
    }
    if (statsRes.error) throw statsRes.error;

    // Friend counterparts reduced to public identity (id/handle/name).
    let friends: Record<string, unknown>[] = [];
    if (friendsRes.error) throw friendsRes.error;
    const friendRows = friendsRes.data ?? [];
    if (friendRows.length > 0) {
        const otherIds = [...new Set(friendRows.map((r) => (r.user_id === userId ? r.friend_id : r.user_id)))];
        const { data: others, error: othersError } = await admin
            .from('users')
            .select('id,handle,name')
            .in('id', otherIds);
        if (othersError) throw othersError;
        const byId = new Map((others ?? []).map((u) => [u.id, u]));
        friends = friendRows.map((r) => {
            const mine = r.user_id === userId;
            const counterpart = byId.get(mine ? r.friend_id : r.user_id);
            return {
                status: r.status,
                created_at: r.created_at,
                direction: mine ? 'outgoing' : 'incoming',
                friend_user: counterpart
                    ? { id: counterpart.id, handle: counterpart.handle, name: counterpart.name }
                    : { id: mine ? r.friend_id : r.user_id },
            };
        });
    }

    // premium_interest: tolerate the table not existing yet (005 owner-applied).
    // PostgREST reports a schema-cache miss as PGRST205 (the raw pg code is
    // 42P01) — accept BOTH (live probe caught the PGRST205 case on staging).
    let premiumInterest: Record<string, unknown>[] = [];
    const piRes = await admin.from('premium_interest').select('*').eq('user_id', userId);
    if (piRes.error) {
        if (piRes.error.code === '42P01' || piRes.error.code === 'PGRST205') {
            warnings.push('premium_interest table not present yet (005 not applied on this database)');
        } else {
            throw piRes.error;
        }
    } else {
        premiumInterest = piRes.data ?? [];
    }

    return {
        warnings,
        payload: {
            exported_at: new Date().toISOString(),
            account: accountRes.data ?? null,
            user_stats: statsRes.data ?? null,
            projects_owned: ownedRes.data ?? [],
            project_memberships: membershipsRes.data ?? [],
            tasks_created: tasksRes.data ?? [],
            task_statuses: statusesRes.data ?? [],
            completion_logs: logsRes.data ?? [],
            notifications: notifsRes.data ?? [],
            friends,
            ai_usage: usageRes.data ?? [],
            premium_interest: premiumInterest,
        },
    };
}

const handler: Handler = async (event: HandlerEvent) => {
    const headers = getCorsHeaders(event.headers['origin']);

    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 200, headers, body: '' };
    }

    if (event.httpMethod !== 'GET') {
        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed. Use GET.' }) };
    }

    const authHeader = event.headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return { statusCode: 401, headers, body: JSON.stringify({ error: 'Unauthorized: Missing or invalid authorization header' }) };
    }
    const userId = await verifyMagicLinkSession(authHeader.substring(7));
    if (!userId) {
        return { statusCode: 401, headers, body: JSON.stringify({ error: 'Unauthorized: Invalid or expired session' }) };
    }

    try {
        const admin = getSupabaseAdmin();
        const { payload, warnings } = await fetchOwnRows(admin, userId);
        for (const w of warnings) console.log('[Export User Data]', w);
        console.log('[Export User Data] Exported for user:', { userId });
        return {
            statusCode: 200,
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        };
    } catch (error) {
        console.error('[Export User Data] Function error:', error instanceof Error ? error.message : error);
        return {
            statusCode: 500,
            headers,
            body: JSON.stringify({ error: 'Could not export your data right now. Please try again later.' }),
        };
    }
};

export { handler };
