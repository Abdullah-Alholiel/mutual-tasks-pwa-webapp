import type { Handler, HandlerEvent } from '@netlify/functions';
import { createClient } from '@supabase/supabase-js';
import {
    verifyMagicLinkSession,
    checkRateLimit,
    incrementUsage,
    getCorsHeaders,
    buildRateLimitResponse,
    getTodayDate,
    getMonthResetMs,
    type AIUsageType
} from './shared/utils';
import { generateDescriptionWithAI, useN8n, type ProviderDeps } from './shared/aiProviders';

const USAGE_TYPE: AIUsageType = 'description_generation';

/** The Pages bridge installs the workerd `AI` binding into process.env (object). */
function getAiBinding(): unknown {
    const v = (process.env as Record<string, unknown> | undefined)?.AI;
    return v !== null && typeof v === 'object' ? v : undefined;
}

function aiDeps(): ProviderDeps {
    return { aiBinding: getAiBinding(), env: process.env, fetchImpl: fetch, timeoutMs: 22_000 };
}

const handler: Handler = async (event: HandlerEvent) => {
    const headers = getCorsHeaders(event.headers['origin']);

    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 200, headers, body: '' };
    }

    if (event.httpMethod !== 'POST') {
        console.log('[AI Description] Method not allowed:', event.httpMethod);
        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed. Use POST.' }) };
    }

    try {
        let title: string | undefined;
        let type: 'task' | 'project' = 'task';

        if (event.body) {
            try {
                const body = JSON.parse(event.body);
                title = body.title;
                type = body.type === 'project' ? 'project' : 'task';
            } catch {
                return { statusCode: 400, headers, body: JSON.stringify({ error: 'Invalid JSON body' }) };
            }
        }

        if (!title || typeof title !== 'string' || !title.trim()) {
            return { statusCode: 400, headers, body: JSON.stringify({ error: 'Missing required parameter: title' }) };
        }

        const authHeader = event.headers['authorization'];
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            console.log('[AI Description] Missing authorization header');
            return { statusCode: 401, headers, body: JSON.stringify({ error: 'Unauthorized: Missing or invalid authorization header' }) };
        }
        const sessionToken = authHeader.substring(7);

        const userTimezone = event.headers['x-user-timezone'] || 'UTC';
        const usageDate = getTodayDate();

        console.log('[AI Description] Starting generation:', { type, titleLength: title.length, timezone: userTimezone, usageDate });

        const userId = await verifyMagicLinkSession(sessionToken);
        if (!userId) {
            console.log('[AI Description] Session verification failed');
            return { statusCode: 401, headers, body: JSON.stringify({ error: 'Unauthorized: Invalid or expired session' }) };
        }

        console.log('[AI Description] Session verified for user:', userId);

        const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
        const supabaseAdmin = createClient(
            supabaseUrl!,
            process.env.SUPABASE_SERVICE_ROLE_KEY!,
            { global: { headers: { 'apikey': process.env.SUPABASE_SERVICE_ROLE_KEY! } } }
        );

        const rateLimit = await checkRateLimit(supabaseAdmin, userId, USAGE_TYPE);
        console.log('[AI Description] Rate limit check:', rateLimit);

        if (!rateLimit.allowed) {
            console.log('[AI Description] Rate limit exceeded for user:', userId);
            return buildRateLimitResponse(headers, rateLimit.limit);
        }

        // L4c: Workers AI (Pages `AI` binding) → OpenRouter fallback, n8n kept for
        // Netlify production (auto mode) and AI_PROVIDER_MODE=n8n.
        if (!useN8n(aiDeps())) {
            const outcome = await generateDescriptionWithAI(aiDeps(), title.trim(), type);

            if (outcome.ok) {
                console.log('[AI Description] provider chain OK:', {
                    provider: outcome.provider,
                    model: outcome.model,
                    usage: outcome.usage ?? null,
                    attempts: outcome.attempts,
                });

                // ONLY increment usage if we have valid content (kept). Premium users
                // are exempt server-side (checkRateLimit returns -1).
                if (rateLimit.remaining !== -1) {
                    try {
                        await incrementUsage(supabaseAdmin, userId, USAGE_TYPE);
                        console.log('[AI Description] Usage incremented for userId:', userId, 'date:', usageDate);
                    } catch (e) {
                        console.error('[AI Description] Failed to increment usage:', e);
                        // We still return the content even if usage logging fails
                    }
                }

                const remainingHeader = rateLimit.remaining === -1 ? -1 : Math.max(0, rateLimit.remaining - 1);
                const aiHeaders: Record<string, string> = {
                    'X-AI-Provider': outcome.provider,
                    'X-AI-Model': outcome.model,
                };
                if (outcome.usage) {
                    aiHeaders['X-AI-Usage'] = JSON.stringify(outcome.usage);
                }

                // Body: {description} — the client's FIRST parse branch
                // (ai/actions.ts data.description). Plain text also parses today.
                return {
                    statusCode: 200,
                    headers: {
                        ...headers,
                        ...aiHeaders,
                        'X-RateLimit-Limit': String(rateLimit.limit),
                        'X-RateLimit-Remaining': String(remainingHeader),
                        'X-RateLimit-Reset': String(getMonthResetMs()),
                    },
                    body: JSON.stringify({ description: outcome.text }),
                };
            }

            if (outcome.exhausted) {
                console.error('[AI Description] AI exhausted:', outcome.attempts);
                return {
                    statusCode: 503,
                    headers,
                    body: JSON.stringify({ error: 'AI_EXHAUSTED' }),
                };
            }

            // F19: attempt detail logged server-side only.
            console.error('[AI Description] provider chain failed:', outcome.attempts, outcome.error);
            return {
                statusCode: 502,
                headers,
                body: JSON.stringify({ error: 'AI service unavailable' }),
            };
        }

        // ---------------- Legacy n8n path (Netlify production; unchanged) ----------------
        const n8nUrl = process.env.N8N_DESCRIPTION_WEBHOOK_URL;
        if (!n8nUrl) {
            console.error('[AI Description] Missing N8N_DESCRIPTION_WEBHOOK_URL');
            return { statusCode: 500, headers, body: JSON.stringify({ error: 'Server configuration error: Missing Description Webhook URL' }) };
        }

        const secretKey = process.env.x_momentum_secret;

        console.log('[AI Description] Calling n8n:', {
            urlPrefix: n8nUrl.substring(0, 50) + '...',
            hasSecret: !!secretKey,
            title: title.trim().substring(0, 50)
        });

        const response = await fetch(n8nUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-momentum-secret': secretKey || '',
                'x_momentum_secret': secretKey || '',
            },
            body: JSON.stringify({
                title: title.trim(),
                project_title: title.trim(), // Added to match n8n prompt
                type
            }),
            cache: 'no-store',
        });

        console.log('[AI Description] n8n response status:', response.status);

        if (!response.ok) {
            const errText = await response.text();
            console.error('[AI Description] n8n Error:', response.status, errText);
            return {
                statusCode: 502,
                headers,
                body: JSON.stringify({ error: 'AI service unavailable' })
            };
        }

        const responseText = await response.text();
        console.log('[AI Description] n8n success, response length:', responseText.length);

        // CHECK: Is the response actually valid content?
        if (!responseText || responseText.trim().length === 0) {
            console.warn('[AI Description] n8n returned an empty response. Usage NOT incremented.');
            return {
                statusCode: 204, // No Content
                headers,
                body: ''
            };
        }

        // ONLY increment usage if we have valid content. Premium users are
        // exempt server-side (checkRateLimit returns -1) — keep the logs clean
        // and consistent with ai-generate-project (no increment for unlimited).
        if (rateLimit.remaining !== -1) {
            try {
                await incrementUsage(supabaseAdmin, userId, USAGE_TYPE);
                console.log('[AI Description] Usage incremented for userId:', userId, 'date:', usageDate);
            } catch (e) {
                console.error('[AI Description] Failed to increment usage:', e);
                // We still return the content even if usage logging fails
            }
        }

        const remainingHeader = rateLimit.remaining === -1 ? -1 : Math.max(0, rateLimit.remaining - 1);

        return {
            statusCode: 200,
            headers: {
                ...headers,
                'X-RateLimit-Limit': String(rateLimit.limit),
                'X-RateLimit-Remaining': String(remainingHeader),
                'X-RateLimit-Reset': String(Date.now() + 86400000),
            },
            body: responseText,
        };

    } catch (error) {
        console.error('[AI Description] Function error:', error);
        // F19: strip internal details — never leak upstream error text to clients.
        return {
            statusCode: 500,
            headers,
            body: JSON.stringify({ error: 'Failed to generate description' }),
        };
    }
};

export { handler };
