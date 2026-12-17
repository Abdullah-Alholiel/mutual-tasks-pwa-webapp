// ============================================================================
// uptime-probe guard tests (lane L9 remainder, run 72) — content pins
// ============================================================================
// scripts/uptime-probe.py is the external uptime probe (GitHub Actions, every
// 2 h from main). Until the 2026-12-17 promote (PR #71, main 6b3ab5f) the
// script carried a PRE_PROMOTE suppression: production's export/premium legs
// were muted as a "known pre-promote gap" while the old a639872 deployment
// lacked those Pages functions. Production now serves them (401 JSON both —
// probed live run 72), so the suppression was REMOVED (L9 remainder).
//
// These tests pin the guard against regressions:
//   1. the probe script compiles as Python;
//   2. the suppression is really gone (no PRE_PROMOTE / PROBE_FULL_PROD /
//      prod_known_pre_promote anywhere in the script);
//   3. every failed leg lands in fail_lines (the paging path) with no
//      production exception — pinned by asserting the fail-collection block
//      has no `continue` between the FAIL print and the append.
// A future person re-adding a "known gap" mute for production must delete
// these pins consciously, not silently re-mute prod legs.
// ============================================================================

import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(__dirname, '..');
const PROBE = join(ROOT, 'scripts/uptime-probe.py');
const src = () => readFileSync(PROBE, 'utf8');

describe('uptime-probe: production legs are never muted', () => {
    it('compiles as Python (a syntax error would zero the external probe in CI)', () => {
        const r = spawnSync('python3', ['-m', 'py_compile', PROBE], { encoding: 'utf8' });
        expect(r.status).toBe(0);
    });

    it('carries no pre-promote suppression (PRE_PROMOTE / PROBE_FULL_PROD removed)', () => {
        const s = src();
        expect(s).not.toMatch(/PRE_PROMOTE/);
        expect(s).not.toMatch(/PROBE_FULL_PROD/);
        expect(s).not.toMatch(/prod_known_pre_promote/);
        expect(s).not.toMatch(/known pre-promote gap/);
    });

    it('every FAIL leg appends to fail_lines (the paging path) with no condition', () => {
        // The append must be UNCONDITIONED on failure: the first body line of
        // every `if not ok:` block IS the bare fail_lines.append. This pins out
        // BOTH mute styles: a `continue`/guard inserted before the append AND a
        // re-anchored guarded append (`if not ok and <cond>: append`), either
        // of which would silently re-mute production legs.
        const bodies = [...src().matchAll(/if not ok:[^\n]*\n([ \t]*[^\n]*)/g)]
            .map(m => m[1]);
        expect(bodies.length).toBeGreaterThan(0);
        for (const line of bodies) {
            expect(line).toMatch(/fail_lines\.append\(/);
            expect(line).not.toMatch(/\b(continue|return|raise|if |elif )\b/);
        }
        // No guarded single-line append form anywhere (mute without `continue`).
        expect(src()).not.toMatch(/fail_lines\.append\([^)]*\)\s*(if|and|or)\b/);
    });

    it('pages on ALL production sites listed in SITES (both Pages origins present)', () => {
        const s = src();
        expect(s).toContain('https://social-momentum-8zq.pages.dev');
        expect(s).toContain('https://staging.social-momentum-8zq.pages.dev');
    });
});
