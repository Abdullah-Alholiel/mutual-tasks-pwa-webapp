// ============================================================================
// release-verify deploy-window race guard (KC-13 run-71 follow-up) — behavior
// ============================================================================
// The 2026-12-17 promote proved the race: release-verify fired 21 s after the
// merge, caught the Cloudflare Pages deploy mid-flight and went RED on a
// healthy production (false positive; run 49996111721). The guard is a
// --retry-once flag on scripts/run-release-smoke.py: on any FAIL, wait
// RELEASE_SMOKE_RETRY_WAIT seconds and re-run every check; the FINAL verdict
// comes from the LAST attempt only. It is a RETRY, not a mute — a genuinely
// broken promote fails BOTH attempts and still exits 1.
//
// Behavioral layers (no mocks of the retry logic itself):
//  1. subprocess against a REAL local HTTP server (spawned as its own process
//     — a same-process node server starves: spawnSync blocks the event loop,
//     so the server can never answer the child; proven live in run 86). The
//     fake's export-user-data leg answers the broken 405-empty deploy-window
//     shape; local DB-origin legs fail TLS (HTTP 0) — extra FAILs only.
//     Proves: no flag = stays RED, one attempt; flag + persistent FAIL = RED
//     after the retry really hit the server a second time.
//  2. a python wrapper importing the module by path (the same way
//     scripts/uptime-probe.py loads it) with check_site scripted to fail
//     once then pass — proves the FAIL→PASS recovery verdict through the
//     real main(). (A local server cannot produce a green attempt: the
//     runner speaks TLS to the advertised database host.)
// ============================================================================

import { describe, it, expect } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import type { ChildProcess } from 'node:child_process';
import { join, resolve } from 'node:path';

const ROOT = resolve(__dirname, '..');
const SMOKE = join(ROOT, 'scripts/run-release-smoke.py');
const FAKE_SITE = join(ROOT, 'scripts/test-fake-release-site.py');

interface FakeSiteHandle {
    url: string;
    kill(): Promise<void>;
}

// Start the fake-site server process; resolve once it prints its port.
function startFakeSite(): Promise<FakeSiteHandle> {
    return new Promise((res, rej) => {
        const child: ChildProcess = spawn('python3', [FAKE_SITE], { stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '';
        const stdout = child.stdout;
        if (!stdout) throw new Error('no stdout pipe');
        const timer = setTimeout(() => rej(new Error(`fake site did not start: ${out}`)), 10_000);
        stdout.on('data', (d: Buffer) => {
            out += d.toString();
            const m = out.match(/PORT=(\d+)/);
            if (m) {
                clearTimeout(timer);
                res({
                    url: `http://127.0.0.1:${m[1]}`,
                    kill: () => new Promise<void>(done => {
                        child.on('exit', () => done());
                        child.kill();
                    }),
                });
            }
        });
        child.on('exit', (code: number | null) => {
            clearTimeout(timer);
            if (code !== 0 && code !== null) rej(new Error(`fake site exited ${code}: ${out}`));
        });
    });
}

function runSmoke(url: string, extraArgs: string[] = [], wait = '1'): Promise<{ status: number | null; stdout: string }> {
    return new Promise((res, rej) => {
        const child = spawn('python3', [SMOKE, ...extraArgs, url], {
            env: { ...process.env, RELEASE_SMOKE_RETRY_WAIT: wait },
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        let stdout = '';
        child.stdout.on('data', (d: Buffer) => { stdout += d.toString(); });
        child.stderr.on('data', (d: Buffer) => { stdout += d.toString(); });
        const timer = setTimeout(() => { child.kill(); rej(new Error('smoke run timed out')); }, 60_000);
        child.on('exit', (status: number | null) => {
            clearTimeout(timer);
            res({ status, stdout });
        });
    });
}

// ---- layer 2 harness: scripted check_site through the real main() ----
function runSmokeWithScriptedChecks(scriptRows: Array<{ ok: boolean; detail: string }>, extraArgs: string[] = [], wait = '1'): Promise<{ status: number | null; stdout: string }> {
    const wrapper = `
import importlib.util, sys
spec = importlib.util.spec_from_file_location("rrs", ${JSON.stringify(SMOKE)})
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
rows = ${JSON.stringify(scriptRows).replace(/"ok":true/g, '"ok":True').replace(/"ok":false/g, '"ok":False')}
state = {"n": 0}
def fake_check_site(site):
    row = rows[min(state["n"], len(rows) - 1)]
    state["n"] += 1
    m.add(site, "unauth PDPL export endpoint answers 401 JSON", row["ok"], row["detail"])
m.check_site = fake_check_site
# Rebuild argv explicitly: spawn passes [wrapper, ...extraArgs, site], so
# sys.argv[1:] IS the smoke's argument list. A naive sys.argv[2:] slice
# silently DROPS the flag (verified live in run 86).
sys.argv = ["run-release-smoke.py"] + sys.argv[1:]
try:
    m.main()
except SystemExit as e:
    sys.exit(e.code)
`;
    const dir = mkdtempSync(join(tmpdir(), 'run86-wrapper-'));
    const wrapperPath = join(dir, 'wrapper.py');
    writeFileSync(wrapperPath, wrapper);
    return new Promise((res, rej) => {
        const child = spawn('python3', [wrapperPath, ...extraArgs, 'https://fake-site.example'], {
            env: { ...process.env, RELEASE_SMOKE_RETRY_WAIT: wait },
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        let stdout = '';
        child.stdout.on('data', (d: Buffer) => { stdout += d.toString(); });
        child.stderr.on('data', (d: Buffer) => { stdout += d.toString(); });
        const timer = setTimeout(() => { child.kill(); rej(new Error('wrapper run timed out')); }, 60_000);
        child.on('exit', (status: number | null) => {
            clearTimeout(timer);
            rmSync(dir, { recursive: true, force: true });
            res({ status, stdout });
        });
    });
}

describe('release-verify race guard: subprocess against a real flaky server', () => {
    it('RED PROOF: without the flag a deploy-window FAIL stays RED (exit 1, no retry)', async () => {
        const f = await startFakeSite();
        try {
            const r = await runSmoke(f.url);
            expect(r.status).toBe(1);
            expect(r.stdout).not.toContain('Deploy-window race guard');
            expect(r.stdout).toContain('SMOKE: FAIL');
        } finally {
            await f.kill();
        }
    }, 60_000);

    it('with --retry-once, a PERSISTENT FAIL still exits 1 (retry is not a mute)', async () => {
        const f = await startFakeSite();
        try {
            const r = await runSmoke(f.url, ['--retry-once']);
            expect(r.status).toBe(1);
            expect(r.stdout).toContain('Deploy-window race guard');
            expect(r.stdout).toContain('SMOKE: FAIL');
        } finally {
            await f.kill();
        }
    }, 60_000);
});

describe('release-verify race guard: recovery verdict through main()', () => {
    it('with --retry-once, a transient FAIL recovers to PASS (exit 0)', async () => {
        const r = await runSmokeWithScriptedChecks(
            [{ ok: false, detail: 'HTTP 405 body=b' }, { ok: true, detail: 'HTTP 401' }],
            ['--retry-once'],
        );
        expect(r.status).toBe(0);
        expect(r.stdout).toContain('Deploy-window race guard');
        expect(r.stdout).toContain('SMOKE: PASS');
        expect(r.stdout).not.toContain('FAIL  '); // last attempt prints no FAIL rows
        // Reviewer IMPORTANT (run 87): the first attempt's FAIL row must not be
        // silently discarded — it survives in the "Recovered on retry" summary.
        expect(r.stdout).toContain('Recovered on retry');
        expect(r.stdout).toContain('unauth PDPL export endpoint answers 401 JSON');
    }, 60_000);

    it('a PERSISTENT FAIL reports the check in "Still failing after retry"', async () => {
        const r = await runSmokeWithScriptedChecks(
            [{ ok: false, detail: 'HTTP 405 body=b' }, { ok: false, detail: 'HTTP 405 body=b' }],
            ['--retry-once'],
        );
        expect(r.status).toBe(1);
        expect(r.stdout).toContain('Still failing after retry');
        expect(r.stdout).toContain('SMOKE: FAIL');
    }, 60_000);

    it('a first-attempt PASS does NOT retry (no guard line, single attempt)', async () => {
        const r = await runSmokeWithScriptedChecks([{ ok: true, detail: 'HTTP 401' }], ['--retry-once']);
        expect(r.status).toBe(0);
        expect(r.stdout).not.toContain('Deploy-window race guard');
        expect(r.stdout).toContain('SMOKE: PASS');
    }, 60_000);
});

describe('release-verify race guard: wiring pins', () => {
    it('release-verify.yml runs the smoke with --retry-once', () => {
        const yml = readFileSync(join(ROOT, '.github/workflows/release-verify.yml'), 'utf8');
        expect(yml).toMatch(/run-release-smoke\.py --retry-once/);
    });

    it('uptime-probe.yml stays UNRETRIED (2h cadence already smooths blips)', () => {
        const yml = readFileSync(join(ROOT, '.github/workflows/uptime-probe.yml'), 'utf8');
        expect(yml).not.toMatch(/--retry-once/);
    });

    it('py_compile: the modified runner still compiles', () => {
        const r = spawnSync('python3', ['-m', 'py_compile', SMOKE], { encoding: 'utf8' });
        expect(r.status).toBe(0);
    });
});
