// AI providers for the two AI functions (L4c, D-20261115-13): Cloudflare Workers AI
// primary (Pages `AI` binding, and since D-080 the REST API with CF_ACCOUNT_ID +
// CF_AI_TOKEN when the binding is absent), OpenRouter free-model fallback, legacy
// n8n kept for Netlify production and explicit `AI_PROVIDER_MODE=n8n`.
//
// Contract (docs/plans/2026-11-20-run19-l4c-ai-port/01-program-design.md):
// - Responses use the client's ALREADY-ACCEPTED shapes: canonical project JSON and
//   {description: "..."} / plain text — no client parser change.
// - Error contracts: provider internals NEVER leak (F19). The only special body is
//   { error: "AI_EXHAUSTED" } (Workers AI free allowance spent) — the client maps it
//   to a localized "AI help is back tomorrow" message (EN + AR).
// - Prompts ported VERBATIM from plans/ai-port/n8n-workflows.json, plus README step 3:
//   "Write in the same language as the user's text." (fixes English-for-Arabic).
// - Prompts and validation are DATA (the module exports them for tests); the runtime
//   functions stay thin so vitest can drive the full chain with mock providers.

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface AiTokenUsage {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
}

export interface ValidatedProject {
    name: string;
    description: string;
    icon: string;
    color: string;
    isPublic: boolean;
    tasks: Array<{
        title: string;
        description: string;
        daysFromNow: number;
        type: 'one_off' | 'habit';
        recurrencePattern?: 'Daily' | 'weekly' | 'custom';
        recurrenceInterval?: number;
    }>;
}

export type ProviderOutcome =
    | { ok: true; text: string; provider: 'workers-ai' | 'openrouter'; model: string; usage?: AiTokenUsage; attempts: string[] }
    | { ok: false; error: string; exhausted: boolean; attempts: string[] };

interface AiBinding {
    run(model: string, inputs: Record<string, unknown>): Promise<unknown>;
}

/** Reviewer-A IMPORTANT fix (run 19): the chain carries ONE deadline budget
 *  (default 40s < the client's 45s AbortController), so a slow chain surfaces as
 *  a timeout instead of running past the client's window. Exhaustion errors are
 *  instant throws, so the realistic exhaustion path still reaches the fallback. */
const CHAIN_BUDGET_MS = 40_000;

export interface ProviderDeps {
    aiBinding: unknown;
    fetchImpl?: typeof fetch;
    env?: Record<string, string | undefined>;
    /** Cut an individual provider attempt at this many ms (default 30s). */
    timeoutMs?: number;
}

/**
 * D-080 (2026-11-27): Workers AI REST path. The Pages `AI` binding does NOT
 * reach Direct Upload deployments on this project (run 31: project-level
 * ai_bindings show null on every deployment), so signed-in AI calls 204-empty.
 * This path calls the same models through api.cloudflare.com with a scoped
 * token from Pages secrets (CF_ACCOUNT_ID + CF_AI_TOKEN), used when no
 * env.AI binding exists, BEFORE the OpenRouter fallback. Secrets are read from
 * env only, never logged, never returned (F2/F19). The owner sets the two
 * secrets — the factory never sets them (D-080: "stop and list the secret
 * names for the owner").
 */
export interface WorkersAiRestConfig {
    accountId: string;
    apiToken: string;
}

const CF_REST_BASE = 'https://api.cloudflare.com/client/v4';

/** Both secrets present → REST config; either missing → undefined (skip the path). */
export function workersAiRestConfig(env: Record<string, string | undefined> | undefined): WorkersAiRestConfig | undefined {
    const accountId = env?.CF_ACCOUNT_ID?.trim();
    const apiToken = env?.CF_AI_TOKEN?.trim();
    if (!accountId || !apiToken) return undefined;
    return { accountId, apiToken };
}

// ---------------------------------------------------------------------------
// Env switches (README step 7: plain env vars, safe defaults in code)
// ---------------------------------------------------------------------------

// D-119 (2026-12-16): the single default `meta-llama/llama-3.3-70b-instruct:free`
// went DEAD on OpenRouter (0 live endpoints, probed 2026-12-02 and re-probed
// 2026-12-16) — when Workers AI failed, users got no answer at all. Replaced by
// an ORDERED LIST read from `AI_FALLBACK_MODELS` (comma-separated; the old
// `AI_FALLBACK_MODEL` single model is still honored first for compatibility).
// Default list = models verified live on 2026-12-16 via
// GET https://openrouter.ai/api/v1/models/<id>/endpoints (1 endpoint each):
//   1. google/gemma-4-31b-it:free      — instruct-tuned, 262k context, Google-supported
//   2. z-ai/glm-5.3:free               — strong instruct model, 1M context
//   3. nvidia/nemotron-3-ultra-550b-a55b:free — large instruct model, 1M context
// scripts/check-ai-fallback-models.mjs (weekly security workflow) re-verifies
// liveness and fails when the whole list is dead.
export const DEFAULT_OPENROUTER_MODELS = [
    'google/gemma-4-31b-it:free',
    'z-ai/glm-5.3:free',
    'nvidia/nemotron-3-ultra-550b-a55b:free',
] as const;

/** Back-compat: the FIRST default model (tests + older callers). */
export const DEFAULT_OPENROUTER_MODEL = DEFAULT_OPENROUTER_MODELS[0];

/** D-119: ordered fallback models — AI_FALLBACK_MODEL (legacy single) first,
 *  then AI_FALLBACK_MODELS (comma-separated). An env-provided list REPLACES the
 *  defaults entirely (same override semantics the old single AI_FALLBACK_MODEL
 *  had — an operator pinning models must get exactly those); no env → defaults. */
export function openRouterModels(env: Record<string, string | undefined> | undefined): string[] {
    const legacy = env?.AI_FALLBACK_MODEL?.trim();
    const list = env?.AI_FALLBACK_MODELS
        ?.split(',')
        .map((m) => m.trim())
        .filter((m) => m.length > 0) ?? [];
    const models = [...(legacy ? [legacy] : []), ...list];
    return models.length > 0 ? models : [...DEFAULT_OPENROUTER_MODELS];
}

/**
 * D-119 drill switch: AI_FORCE_FALLBACK=true skips Workers AI entirely and goes
 * straight to the OpenRouter backup — so the fallback can be DRILLED on the
 * staging preview without touching Cloudflare settings. Production MUST ignore
 * the flag: it is honored only when CF_PAGES_BRANCH is present AND is not
 * 'main' (reviewer fix, run 70 — a missing branch marker is treated as
 * production, fail-closed: the drill flag can never fire where the branch is
 * unknown, e.g. a misconfigured production env).
 */
export function forceFallbackRequested(env: Record<string, string | undefined> | undefined): boolean {
    const flag = envFlag(env, 'AI_FORCE_FALLBACK', false);
    if (!flag) return false;
    const branch = env?.CF_PAGES_BRANCH?.trim();
    // Fail-closed: only a KNOWN non-main branch (a real Pages preview) drills.
    return branch !== undefined && branch !== '' && branch !== 'main';
}

function envFlag(env: Record<string, string | undefined> | undefined, name: string, def: boolean): boolean {
    const v = env?.[name];
    if (v === undefined || v === '') return def;
    return !['false', '0', 'no', 'off'].includes(v.toLowerCase());
}

function providerMode(env: ProviderDeps['env']): 'auto' | 'workers' | 'n8n' {
    const v = env?.AI_PROVIDER_MODE?.toLowerCase();
    return v === 'workers' || v === 'n8n' ? v : 'auto';
}

export function hasAiBinding(deps: ProviderDeps): boolean {
    return !!deps.aiBinding && typeof (deps.aiBinding as AiBinding).run === 'function';
}

/** True when the n8n webhook should be used (Netlify prod keeps working unchanged).
 *  Auto mode (D-080): object binding → Workers AI binding; no binding but both REST
 *  secrets present → Workers AI REST; neither → legacy n8n. */
export function useN8n(deps: ProviderDeps): boolean {
    const mode = providerMode(deps.env);
    if (mode === 'n8n') return true;
    if (mode === 'workers') return false;
    if (hasAiBinding(deps)) return false;
    return !workersAiRestConfig(deps.env); // auto: REST secrets → Workers AI; absent → n8n
}

// ---------------------------------------------------------------------------
// Prompts (verbatim from n8n-workflows.json; the {{ }} placeholders resolved)
// ---------------------------------------------------------------------------

export const PROJECT_SYSTEM_PROMPT = [
    'You are an expert project planning assistant for a task management app called "Momentum".',
    'Your primary goal is to convert a user\'s idea into a structured JSON object.',
    'You MUST follow the user\'s schema constraints exactly.',
    'Do NOT output markdown code blocks (like ```json).',
    'Do NOT output conversational text (like "Here is your project").',
    'Output ONLY the raw JSON string.',
].join('\n');

export const PROJECT_USER_TEMPLATE = (description: string) => `Given a user's project description, create a structured project with tasks.

User's description:
"${description}"

Output MUST be valid JSON with this EXACT structure (no markdown, no code blocks, ONLY raw JSON):
{
  "name": "Project Name (max 50 chars, catchy and descriptive)",
  "description": "Brief project description (max 200 chars, explains the goal)",
  "icon": "MUST be one of: Target, Rocket, Zap, Star, Flag, Briefcase, Presentation, Building2, Laptop, Code, Dumbbell, Coffee, Book, Music, Home, Plane, Users, Heart, Smile, PartyPopper, PiggyBank, CreditCard, GraduationCap, Palette, Camera, Gamepad2, Gift",
  "color": "MUST be one of these exact HSL values: hsl(199, 89%, 48%), hsl(142, 76%, 36%), hsl(32, 95%, 58%), hsl(280, 70%, 50%), hsl(340, 75%, 55%), hsl(180, 70%, 45%)",
  "isPublic": true,
  "tasks": [
    {
      "title": "Task title (max 100 chars, action-oriented)",
      "description": "Brief task description (max 200 chars, what to do)",
      "daysFromNow": 0,
      "type": "one_off"
    }
  ]
}

TASK RULES:
- Generate 3-10 tasks based on project complexity
- daysFromNow: 0 = today, 1 = tomorrow, 7 = next week, etc.
- Space tasks logically over the project timeline
- type: "one_off" for single tasks, "habit" for recurring tasks
- For habit tasks, add: "recurrencePattern": "Daily" | "weekly" | "custom" and optionally "recurrenceInterval": number (for custom pattern, represents days between repetitions)
- Use action verbs in task titles (Complete, Review, Set up, etc.)
- Keep descriptions motivating and clear

ICON SELECTION:
- Goals/Achievements: Target, Rocket, Zap, Star, Flag
- Work/Professional: Briefcase, Presentation, Building2, Laptop, Code
- Lifestyle/Health: Dumbbell, Coffee, Book, Music, Home, Plane
- Social: Users, Heart, Smile, PartyPopper
- Finance: PiggyBank, CreditCard
- Education: GraduationCap
- Creative: Palette, Camera, Gamepad2, Gift

COLOR SELECTION:
- Blue (hsl(199, 89%, 48%)): Professional, calm, productivity
- Green (hsl(142, 76%, 36%): Health, growth, nature
- Orange (hsl(32, 95%, 58%)): Energy, creativity, warmth
- Purple (hsl(280, 70%, 50%)): Creativity, wisdom, luxury
- Pink (hsl(340, 75%, 55%)): Fun, social, compassion
- Teal (hsl(180, 70%, 45%)): Balance, sophistication, unique

IMPORTANT:
- Output ONLY the JSON object, no explanation, no markdown formatting
- Ensure all strings are properly escaped
- isPublic should generally be true unless the description mentions privacy
- Write in the same language as the user's text.`;

export const DESCRIPTION_PROMPT = (title: string, type: 'task' | 'project') =>
    `You are a helpful productivity assistant. The user has provided a title for a ${type === 'project' ? 'project' : 'task'}: "${title}".

If this is a 'project':
- Generate a comprehensive, high-level overview of what is needed to complete this project.
- Keep it under 40 words.
- Be professional and structured.

If this is a 'task':
- Generate a concise, actionable, and motivating description.
- Keep it under 20 words.

Output ONLY the description text. Do not include quotes or labels like "Description:".

Write in the same language as the user's text.`;

// ---------------------------------------------------------------------------
// Models (probed live 2026-11-16; results + neuron pricing in plans/ai-port/README.md)
// ---------------------------------------------------------------------------

const PROJECT_PRIMARY = { label: 'primary', model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', maxTokens: 1800 };
const PROJECT_BACKUP = { label: 'backup', model: '@cf/openai/gpt-oss-120b', maxTokens: 4000 };
const DESCRIPTION_PRIMARY = { label: 'primary', model: '@cf/mistralai/mistral-small-3.1-24b-instruct', maxTokens: 300 };

// The exact allowlists from the prompt (single source with validateProject).
const ALLOWED_ICONS = ['Target', 'Rocket', 'Zap', 'Star', 'Flag', 'Briefcase', 'Presentation', 'Building2', 'Laptop', 'Code', 'Dumbbell', 'Coffee', 'Book', 'Music', 'Home', 'Plane', 'Users', 'Heart', 'Smile', 'PartyPopper', 'PiggyBank', 'CreditCard', 'GraduationCap', 'Palette', 'Camera', 'Gamepad2', 'Gift'];
const ALLOWED_COLORS = ['hsl(199, 89%, 48%)', 'hsl(142, 76%, 36%)', 'hsl(32, 95%, 58%)', 'hsl(280, 70%, 50%)', 'hsl(340, 75%, 55%)', 'hsl(180, 70%, 45%)'];

// ---------------------------------------------------------------------------
// Provider calls — each returns ProviderOutcome with `attempts` accumulated
// ---------------------------------------------------------------------------

/** Workers AI shapes differ: llama/mistral `{response}` vs gpt-oss OpenAI-style. */
export function extractWorkersAiText(raw: unknown): { text?: string; usage?: AiTokenUsage } {
    const r = raw as { response?: unknown; choices?: Array<{ message?: { content?: unknown } }>; usage?: Record<string, unknown> };
    let text: string | undefined;
    if (typeof r?.response === 'string') {
        text = r.response;
    } else if (Array.isArray(r?.choices) && r.choices.length > 0) {
        const c = r.choices[0]?.message?.content;
        if (typeof c === 'string') text = c;
    }
    let usage: AiTokenUsage | undefined;
    const u = r?.usage;
    if (u && typeof u === 'object') {
        const pick = (k: string) => (typeof u[k] === 'number' ? (u[k] as number) : undefined);
        usage = { prompt_tokens: pick('prompt_tokens'), completion_tokens: pick('completion_tokens'), total_tokens: pick('total_tokens') };
    }
    return { text, usage };
}

type Attempt = { ok: true; text: string; usage?: AiTokenUsage } | { ok: false; reason: 'invalid-content' | 'exhausted' | 'error' };

async function callWorkersAi(
    binding: AiBinding,
    model: string,
    messages: Array<{ role: string; content: string }>,
    maxTokens: number,
    timeoutMs: number,
): Promise<Attempt> {
    try {
        const raw = (await Promise.race([
            binding.run(model, { messages, max_tokens: maxTokens }),
            new Promise((_r, rej) => setTimeout(() => rej(new Error('timeout')), timeoutMs)),
        ])) as unknown;
        const { text, usage } = extractWorkersAiText(raw);
        if (typeof text !== 'string' || !text.trim()) return { ok: false, reason: 'invalid-content' };
        return { ok: true, text, usage };
    } catch (e) {
        const msg = String((e as Error)?.message || e);
        if (isExhaustionText(msg)) return { ok: false, reason: 'exhausted' };
        return { ok: false, reason: 'error' };
    }
}

async function callOpenRouter(
    fetchImpl: typeof fetch,
    apiKey: string,
    model: string,
    messages: Array<{ role: string; content: string }>,
    maxTokens: number,
    timeoutMs: number,
): Promise<Attempt> {
    try {
        const resp = (await Promise.race([
            fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
                body: JSON.stringify({ model, messages, max_tokens: maxTokens }),
            }),
            new Promise((_r, rej) => setTimeout(() => rej(new Error('timeout')), timeoutMs)),
        ])) as Response;
        if (!resp.ok) {
            const bodyText = await resp.text().catch(() => '');
            if (isExhaustionText(`${resp.status} ${bodyText}`)) return { ok: false, reason: 'exhausted' };
            return { ok: false, reason: 'error' };
        }
        const data = (await resp.json().catch(() => undefined)) as { choices?: Array<{ message?: { content?: string } }> } | undefined;
        const text = data?.choices?.[0]?.message?.content;
        if (typeof text !== 'string' || !text.trim()) return { ok: false, reason: 'invalid-content' };
        const u = (data as { usage?: Record<string, unknown> })?.usage;
        const usage: AiTokenUsage | undefined = u && typeof u === 'object'
            ? {
                prompt_tokens: typeof u.prompt_tokens === 'number' ? u.prompt_tokens : undefined,
                completion_tokens: typeof u.completion_tokens === 'number' ? u.completion_tokens : undefined,
                total_tokens: typeof u.total_tokens === 'number' ? u.total_tokens : undefined,
            }
            : undefined;
        return { ok: true, text, usage };
    } catch (e) {
        const msg = String((e as Error)?.message || e);
        if (isExhaustionText(msg)) return { ok: false, reason: 'exhausted' };
        return { ok: false, reason: 'error' };
    }
}

/** Workers AI REST caller (D-080): POST /client/v4/accounts/{account}/ai/run/{model}
 *  with the scoped token from CF_AI_TOKEN. The REST endpoint accepts OpenAI-style
 *  messages inputs and answers { success, result } — llama/mistral models return the
 *  completion directly in `result` (a string), gpt-oss returns OpenAI-style choices,
 *  and extractWorkersAiText already handles both shapes, so the REST raw feeds the
 *  same extractor as the binding path. Failure messages carry status + a 200-char
 *  body excerpt for exhaustion classification only; the token never enters any
 *  message, log, or attempt entry (F2/F19/F22). */
async function callWorkersAiRest(
    config: WorkersAiRestConfig,
    model: string,
    messages: Array<{ role: string; content: string }>,
    maxTokens: number,
    timeoutMs: number,
    fetchImpl: typeof fetch,
): Promise<Attempt> {
    const run = async (): Promise<unknown> => {
        const resp = await fetchImpl(`${CF_REST_BASE}/accounts/${config.accountId}/ai/run/${model}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${config.apiToken}`,
            },
            body: JSON.stringify({ messages, max_tokens: maxTokens }),
        });
        if (!resp.ok) {
            const bodyText = await resp.text().catch(() => '');
            throw new Error(`CF REST ${resp.status} ${bodyText.slice(0, 200)}`);
        }
        return await resp.json().catch(() => undefined);
    };
    try {
        const raw = (await Promise.race([
            run(),
            new Promise((_r, rej) => {
                const t = setTimeout(() => rej(new Error('timeout')), timeoutMs);
                // Reviewer MINOR (run 34): unref the race timer so a settled call
                // never keeps the isolate alive for the full timeout window.
                (t as unknown as { unref?: () => void }).unref?.();
            }),
        ])) as unknown;
        // REST envelope: { success, result, errors, messages } — the model output
        // (llama {response} | gpt-oss {choices}) sits in `result`; the extractor
        // reads those shapes, so unwrap result first (fall back to raw).
        const inner = (raw as { result?: unknown } | undefined)?.result ?? raw;
        const { text, usage } = extractWorkersAiText(inner);
        if (typeof text !== 'string' || !text.trim()) return { ok: false, reason: 'invalid-content' };
        return { ok: true, text, usage };
    } catch (e) {
        const msg = String((e as Error)?.message || e);
        if (isExhaustionText(msg)) return { ok: false, reason: 'exhausted' };
        return { ok: false, reason: 'error' };
    }
}

/** Free-allowance / rate-limit / quota markers (README step 10). Deliberately NOT
 *  matching bare '429' (reviewer MINOR: a model id or trace in an error body would
 *  misclassify); real exhaustion errors name the allowance/quota/rate limit. */
export function isExhaustionText(s: string): boolean {
    const l = s.toLowerCase();
    return (
        l.includes('free allowance') ||
        l.includes('free allocations') ||
        l.includes('neurons') && (l.includes('exceeded') || l.includes('insufficient') || l.includes('limit')) ||
        l.includes('rate limit') ||
        l.includes('quota') ||
        l.includes('insufficient')
    );
}

// ---------------------------------------------------------------------------
// Chain runners
// ---------------------------------------------------------------------------

/** Resilient JSON extraction (client uses the same pattern server-side now). */
export function extractJsonCandidate(text: string): string | undefined {
    const cleaned = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    const match = cleaned.match(/\{[\s\S]*\}/);
    return match ? match[0] : undefined;
}

export function validateProject(data: unknown): ValidatedProject | undefined {
    if (!data || typeof data !== 'object') return undefined;
    const obj = data as Record<string, unknown>;
    if (typeof obj.name !== 'string' || !obj.name.trim()) return undefined;
    if (!Array.isArray(obj.tasks)) return undefined;
    const project: ValidatedProject = {
        name: obj.name.trim().slice(0, 50),
        description: typeof obj.description === 'string' ? obj.description.trim().slice(0, 200) : '',
        icon: typeof obj.icon === 'string' && ALLOWED_ICONS.includes(obj.icon) ? obj.icon : 'Target',
        color: typeof obj.color === 'string' && ALLOWED_COLORS.includes(obj.color) ? obj.color : 'hsl(199, 89%, 48%)',
        isPublic: typeof obj.isPublic === 'boolean' ? obj.isPublic : true,
        tasks: [],
    };
    for (const task of obj.tasks) {
        if (!task || typeof task !== 'object') continue;
        const t = task as Record<string, unknown>;
        if (typeof t.title !== 'string' || t.title.trim() === '') continue;
        project.tasks.push({
            title: t.title.trim().slice(0, 100),
            description: typeof t.description === 'string' ? t.description.trim().slice(0, 200) : '',
            daysFromNow: typeof t.daysFromNow === 'number' ? Math.max(0, Math.floor(t.daysFromNow)) : 0,
            type: t.type === 'habit' ? 'habit' : 'one_off',
            recurrencePattern: t.recurrencePattern === 'Daily' || t.recurrencePattern === 'weekly' || t.recurrencePattern === 'custom'
                ? t.recurrencePattern
                : undefined,
            recurrenceInterval: typeof t.recurrenceInterval === 'number' ? t.recurrenceInterval : undefined,
        });
    }
    if (project.tasks.length === 0) return undefined;
    return project;
}

function fallbackEnabled(env: ProviderDeps['env']): boolean {
    return envFlag(env, 'AI_FALLBACK_ENABLED', true);
}

/** Validate a project across attempts; returns the first valid one (used by the chain). */
function validateFromAttempts(texts: Array<{ ok: true; text: string }>): ValidatedProject | undefined {
    for (const { text } of texts) {
        const json = extractJsonCandidate(text);
        if (json) {
            try {
                const v = validateProject(JSON.parse(json));
                if (v) return v;
            } catch { /* next attempt */ }
        }
    }
    return undefined;
}

async function runChain(
    deps: ProviderDeps,
    messages: Array<{ role: string; content: string }>,
    cfAttempts: Array<{ label: string; model: string; maxTokens: number }>,
    fallbackMaxTokens: number,
    validate?: (texts: Array<{ ok: true; text: string }>) => ValidatedProject | undefined,
): Promise<ProviderOutcome> {
    const attempts: string[] = [];
    const env = deps.env ?? (typeof process !== 'undefined' ? process.env : undefined);
    const timeoutMs = deps.timeoutMs ?? 30_000;
    const texts: Array<{ ok: true; text: string }> = [];
    const chainDeadline = Date.now() + Math.min(CHAIN_BUDGET_MS, timeoutMs * 2);
    const remainingBudget = () => Math.max(0, chainDeadline - Date.now());

    // D-119 drill switch computed FIRST: AI_FORCE_FALLBACK=true on a
    // NON-PRODUCTION deployment bypasses even the n8n auto-routing — the drill
    // explicitly targets the OpenRouter backup path (staging preview has REST
    // secrets so useN8n is false in practice; the bypass covers drill setups
    // without any Workers AI transport).
    const forced = forceFallbackRequested(env);
    if (!forced && useN8n(deps)) {
        return { ok: false, error: 'N8N_MODE', exhausted: false, attempts: ['mode=n8n'] };
    }
    // D-119 drill switch: AI_FORCE_FALLBACK=true on a NON-PRODUCTION deployment
    // skips Workers AI entirely so the OpenRouter backup can be exercised live
    // (production ignores the flag — forceFallbackRequested pins the branch).
    const restCfg = workersAiRestConfig(env);
    if (!forced && !hasAiBinding(deps) && !restCfg) {
        // D-080: Workers AI has TWO transports — the Pages `AI` binding (workerd)
        // and the REST API (CF_ACCOUNT_ID + CF_AI_TOKEN). With neither, auto mode
        // already routed to n8n above; this catches workers-forced mode with no
        // provider (reviewer MINOR run 34: a distinct error code — N8N_MODE would
        // be wrong here since the operator explicitly left n8n behind). D-119: the
        // force-fallback drill path deliberately CONTINUES to the fallback instead.
        return { ok: false, error: 'NO_AI_TRANSPORT', exhausted: false, attempts: [`mode=${providerMode(deps.env)}-no-transport`] };
    }

    let exhausted = false;
    if (forced) {
        attempts.push('workers-ai:forced-skip');
    } else {
        for (const a of cfAttempts) {
        const budget = remainingBudget();
        if (budget <= 0) { attempts.push(`${a.label}:skipped-chain-budget`); continue; }
        const r = hasAiBinding(deps)
            ? await callWorkersAi(deps.aiBinding as AiBinding, a.model, messages, a.maxTokens, Math.min(timeoutMs, budget))
            : await callWorkersAiRest(restCfg!, a.model, messages, a.maxTokens, Math.min(timeoutMs, budget), deps.fetchImpl ?? fetch);
        if (r.ok) {
            attempts.push(`${a.label}:ok`);
            texts.push({ ok: true, text: r.text });
            if (validate) {
                const v = validate(texts);
                if (v) return { ok: true, text: JSON.stringify(v), provider: 'workers-ai', model: a.model, usage: r.usage, attempts };
            } else {
                return { ok: true, text: r.text, provider: 'workers-ai', model: a.model, usage: r.usage, attempts };
            }
        } else {
            attempts.push(`${a.label}:${r.reason}`);
            if (r.reason === 'exhausted') exhausted = true;
            if (r.reason === 'exhausted') break; // skip remaining CF attempts, go to fallback
        }
        }
    }

    // OpenRouter fallback (README step 7, D-119 ordered list) — only when enabled
    // + key present + budget left. Models are tried in order within the SAME
    // chain budget; the first that returns text wins.
    if (fallbackEnabled(env) && typeof env?.OPENROUTER_API_KEY === 'string' && env.OPENROUTER_API_KEY.length > 0) {
        const models = openRouterModels(env);
        for (const model of models) {
            const budget = remainingBudget();
            if (budget <= 0) {
                attempts.push('openrouter:skipped-chain-budget');
                break;
            }
            const r = await callOpenRouter(deps.fetchImpl ?? fetch, env.OPENROUTER_API_KEY, model, messages, fallbackMaxTokens, Math.min(timeoutMs, budget));
            if (r.ok) {
                attempts.push(`openrouter:${model}:ok`);
                texts.push({ ok: true, text: r.text });
                if (validate) {
                    const v = validate(texts);
                    if (v) return { ok: true, text: JSON.stringify(v), provider: 'openrouter', model, usage: r.usage, attempts };
                } else {
                    return { ok: true, text: r.text, provider: 'openrouter', model, usage: r.usage, attempts };
                }
            } else {
                attempts.push(`openrouter:${model}:${r.reason}`);
                if (r.reason === 'exhausted') exhausted = true;
            }
        }
    } else {
        attempts.push('openrouter:skipped-disabled-or-no-key');
    }

    if (exhausted) {
        return { ok: false, error: 'AI_EXHAUSTED', exhausted: true, attempts };
    }
    return { ok: false, error: 'AI_NO_VALID_RESPONSE', exhausted: false, attempts };
}

export type ProjectOutcome =
    | { ok: true; project: ValidatedProject; provider: 'workers-ai' | 'openrouter'; model: string; usage?: AiTokenUsage; attempts: string[] }
    | { ok: false; error: string; exhausted: boolean; attempts: string[] };

export async function generateProjectWithAI(deps: ProviderDeps, description: string): Promise<ProjectOutcome> {
    const messages = [
        { role: 'system', content: PROJECT_SYSTEM_PROMPT },
        { role: 'user', content: PROJECT_USER_TEMPLATE(description) },
    ];
    const outcome = await runChain(deps, messages, [PROJECT_PRIMARY, PROJECT_BACKUP], 4000, validateFromAttempts);
    if (!outcome.ok) return outcome;
    // runChain's validate path already returned JSON.stringify(validProject) as text.
    try {
        const project = validateProject(JSON.parse(outcome.text));
        if (project) return { ok: true, project, provider: outcome.provider, model: outcome.model, usage: outcome.usage, attempts: outcome.attempts };
    } catch { /* falls through */ }
    return { ok: false, error: 'AI_NO_VALID_RESPONSE', exhausted: false, attempts: [...outcome.attempts, 'final-validation-failed'] };
}

export async function generateDescriptionWithAI(deps: ProviderDeps, title: string, type: 'task' | 'project'): Promise<ProviderOutcome> {
    const messages = [{ role: 'user', content: DESCRIPTION_PROMPT(title, type) }];
    return runChain(deps, messages, [DESCRIPTION_PRIMARY], 300);
}
