#!/usr/bin/env node
// D-119 (run 70): AI backup model liveness check.
//
// Fails when NO model in the default fallback list has a live endpoint on
// OpenRouter — the 2026-12-02 incident (the single default model
// meta-llama/llama-3.3-70b-instruct:free went to 0 endpoints and users got no
// AI answer when Workers AI failed) must not repeat silently.
//
// The default list is read from netlify/functions/shared/aiProviders.ts
// (DEFAULT_OPENROUTER_MODELS) — SINGLE SOURCE OF TRUTH (reviewer MINOR, run 70):
// CI validates exactly the list production uses. Explicit model ids on argv
// replace the list (used for red-proofing):
//   node scripts/check-ai-fallback-models.mjs meta-llama/llama-3.3-70b-instruct:free
//
// No secrets needed (public OpenRouter model catalog). Network failure = exit 2
// (distinct from "models dead" exit 1) so CI flakiness never reads as an outage.
// Per-model isolation (reviewer MINOR, run 70): one model's catalog error (e.g.
// a renamed id answering 404) counts that model as dead-with-warning but never
// masks the liveness signal of the others; only a TOTAL network failure exits 2.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TS_PATH = fileURLToPath(new URL('../netlify/functions/shared/aiProviders.ts', import.meta.url));

function defaultModelsFromSource() {
    const src = readFileSync(TS_PATH, 'utf8');
    const m = src.match(/DEFAULT_OPENROUTER_MODELS\s*=\s*\[([\s\S]*?)\]/);
    if (!m) throw new Error('DEFAULT_OPENROUTER_MODELS not found in aiProviders.ts');
    return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}

const argvModels = process.argv.slice(2).filter((m) => m.trim().length > 0);
const models = argvModels.length > 0 ? argvModels : defaultModelsFromSource();
if (models.length === 0) {
    console.error('check-ai-fallback-models: no models to check (empty default list)');
    process.exit(1);
}

async function liveEndpoints(model) {
    const resp = await fetch(`https://openrouter.ai/api/v1/models/${model}/endpoints`, {
        signal: AbortSignal.timeout(15_000),
    });
    if (resp.status === 404) return 0; // unknown/removed model id = dead, not a network error
    if (!resp.ok) return -1; // catalog error (rate limit, 5xx, ...)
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
    const label = count > 0 ? `LIVE (${count} endpoint${count === 1 ? '' : 's'})`
        : count === 0 ? 'DEAD (0 endpoints or unknown id)'
        : `ERROR${err ? `: ${err}` : ''}`;
    console.log(`${model}: ${label}`);
}

const networkBroken = results.every((r) => r.count < 0);
if (networkBroken) {
    console.error('check-ai-fallback-models: catalog/network error — inconclusive (exit 2)');
    process.exit(2);
}
const live = results.filter((r) => r.count > 0);
if (live.length === 0) {
    console.error(`check-ai-fallback-models: FAIL — none of ${models.length} model(s) has a live OpenRouter endpoint. The AI backup cannot answer; update DEFAULT_OPENROUTER_MODELS (netlify/functions/shared/aiProviders.ts).`);
    process.exit(1);
}
console.log(`check-ai-fallback-models: PASS — ${live.length}/${models.length} model(s) live.`);
