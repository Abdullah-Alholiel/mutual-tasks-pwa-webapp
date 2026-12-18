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
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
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

// ============================================================================
// open_issue parses the URL from PLAIN gh output (run 73, D-121/D-20261217-03)
// ============================================================================
// `gh issue create --json number` is fragile across tokens/gh versions; the
// script now calls plain `gh issue create` and reads the issue number from
// the URL gh prints (last stdout line). This fake-gh harness proves the
// parse end to end against the script's real open_issue(), without network.
// ============================================================================

describe('uptime-probe: open_issue parses plain gh output', () => {
    function runWithFakeGh(stdout: string, stderr = '', code = 0): { num: number | null; warn: string } {
        const fake = [
            '#!/bin/sh',
            `printf '%s\\n' ${JSON.stringify(stdout.replace(/\n$/, ''))}`,
            `printf '%s\\n' ${JSON.stringify(stderr.replace(/\n$/, ''))} >&2`,
            `exit ${code}`,
        ].join('\n');
        const tmp = join(ROOT, 'tests', '.tmp-fake-gh-run73.sh');
        writeFileSync(tmp, fake, { mode: 0o755 });
        const py = [
            'import importlib.util, json, io, contextlib',
            `spec = importlib.util.spec_from_file_location("probe", ${JSON.stringify(PROBE)})`,
            'm = importlib.util.module_from_spec(spec)',
            'spec.loader.exec_module(m)',
            `m.GH = ${JSON.stringify(tmp)}`,
            'buf = io.StringIO()',
            'with contextlib.redirect_stdout(buf):',
            '    r = m.open_issue("FAKE first failure")',
            'print(json.dumps({"num": r, "warn": buf.getvalue()}))',
        ].join('\n');
        try {
            const r = spawnSync('python3', ['-c', py], { encoding: 'utf8', timeout: 30000 });
            const line = r.stdout.trim().split('\n').pop() || '{}';
            const parsed = JSON.parse(line) as { num: number | null; warn: string };
            return { num: parsed.num, warn: parsed.warn || '' };
        } finally {
            rmSync(tmp, { force: true });
        }
    }

    it('extracts the number from a plain gh issue URL', () => {
        expect(runWithFakeGh('https://github.com/Abdullah-Alholiel/mutual-tasks-pwa-webapp/issues/99\n').num).toBe(99);
    });

    it('extracts the number when gh prints no trailing newline', () => {
        expect(runWithFakeGh('https://github.com/Abdullah-Alholiel/mutual-tasks-pwa-webapp/issues/123').num).toBe(123);
    });

    it('returns null and warns when gh fails (non-zero exit)', () => {
        const res = runWithFakeGh('', 'gh: bad credentials\n', 1);
        expect(res.num).toBeNull();
        expect(res.warn).toContain('gh issue create failed');
    });

    it('returns null when gh prints no URL (empty output)', () => {
        expect(runWithFakeGh('').num).toBeNull();
    });

    it('no longer uses --json on gh issue create (the fragile form is gone)', () => {
        const s = src();
        expect(s).not.toMatch(/issue",\s*"create[^)]*--json/);
    });
});
