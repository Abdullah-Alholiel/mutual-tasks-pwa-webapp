// Cloudflare Pages Function: GET /api/export-user-data
// Wraps the Netlify handler module VERBATIM (single source of truth for both
// hosts) — same pattern as the other /api functions.
import { handler as netlifyHandler } from '../../netlify/functions/export-user-data';
import { runNetlifyHandler } from './_shared/adapter';

interface PagesContext {
    request: Request;
    env: Record<string, unknown>;
}

export const onRequest = (ctx: PagesContext): Promise<Response> =>
    runNetlifyHandler(netlifyHandler, ctx.request, ctx.env);
