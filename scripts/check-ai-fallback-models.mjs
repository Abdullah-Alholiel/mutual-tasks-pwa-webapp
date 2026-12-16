#!/usr/bin/env node
// D-119 (run 70): AI backup model liveness check.
//
// Fails when NO model in the default fallback list has a live endpoint on
// OpenRouter — the 2026-12-02 incident (the single default model
// meta-llama/llama-3.3-70b-instruct:free went to 0 endpoints and users got no
// AI answer when Workers AI failed) must not repeat silently.
//
// Runs in the weekly security workflow (report-only there) and standalone:
//   node scripts/check-ai-fallback-models.mjs
//   node scripts/check-ai-fallback-models.mjs meta-llama/llama-3.3-70b-instruct:free
//     (explicit model ids on argv replace the default list; used for red-proofing)
//
// No secrets needed (public OpenRouter model catalog). Network failure = exit 2
// (distinct from "models dead" exit 1) so CI flakiness never reads as an outage.

const DEFAULT_MODELS = [
    'google/gemma-4-31b-it:free',
    'z-ai/glm-5.3:free',
    'nvidia/nemotron-3-ultra-550b-a55b:free',
];

const argvModels = process.argv.slice(2).filter((m) => m.trim().length > 0);
const models = argvModels.length > 0 ? argvModels : DEFAULT_MODELS;

async function liveEndpoints(model) {
    const resp = await fetch(`https://openrouter.ai/api/v1/models/${model}/endpoints`, {
        signal: AbortSignal.timeout(15_000),
    });
    if (!resp.ok) return -1; // catalog error (e.g. unknown model id)
    const data = await resp.json();
    const eps = data?.data?.endpoints;
    return Array.isArray(eps) ? eps.length : -1;
}

const results = [];
for (const model of models) {
    let count = -1;
    let err = '';
    try {
        count = await liveEndpoints(model);
    } catch (e) {
        err = String(e?.message || e);
    }
    results.push({ model, count, err });
    const label = count > 0 ? `LIVE (${count} endpoint${count === 1 ? '' : 's'})` : count === 0 ? 'DEAD (0 endpoints)' : `ERROR${err ? `: ${err}` : ''}`;
    console.log(`${model}: ${label}`);
}

if (results.some((r) => r.count < 0)) {
    console.error('check-ai-fallback-models: catalog/network error — inconclusive (exit 2)');
    process.exit(2);
}
const live = results.filter((r) => r.count > 0);
if (live.length === 0) {
    console.error(`check-ai-fallback-models: FAIL — none of ${models.length} model(s) has a live OpenRouter endpoint. The AI backup cannot answer; update DEFAULT_OPENROUTER_MODELS (netlify/functions/shared/aiProviders.ts).`);
    process.exit(1);
}
console.log(`check-ai-fallback-models: PASS — ${live.length}/${models.length} model(s) live.`);
