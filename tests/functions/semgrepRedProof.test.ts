/**
 * D-113 item 4: planted-fixture red proof for the ENFORCING semgrep gate.
 * The workflow (.github/workflows/semgrep.yml) now runs `--error` without
 * continue-on-error — a finding blocks the PR. This test is the counterweight:
 * it plants one vulnerable fixture per rule class in a temp tree that MIRRORS
 * the repo layout (rules are path-anchored to /src/**, /functions/**,
 * /netlify/functions/**) and asserts the live rules FIRE on every one — a
 * rules-file regression goes red HERE, not silently in CI. Fixtures live in a
 * temp dir (never in the repo), so nothing scannable ships in the repo itself.
 *
 * Flake note (run 62): this file used to spawn one `semgrep scan` subprocess
 * PER TEST (6 cold starts, ~16 s wall under local load). Under CI parallelism
 * the per-spawn 120 s timeout could expire on load spikes and fail the file
 * WITHOUT any rules regression. All fixture trees are now scanned ONCE in
 * beforeAll (2 subprocesses total: vulnerable set + clean set) and each test
 * asserts its rule against the shared findings.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const RULES = path.join(REPO, '.semgrep', 'momentum-rules.yml');

interface Finding { check_id: string; path: string }

function scan(fixtures: Record<string, string>): Finding[] {
  const dir = mkdtempSync(path.join(tmpdir(), 'semgrep-fixture-'));
  try {
    for (const [rel, code] of Object.entries(fixtures)) {
      const p = path.join(dir, rel);
      mkdirSync(path.dirname(p), { recursive: true });
      writeFileSync(p, code);
    }
    const out = execFileSync(
      'semgrep',
      ['scan', '--config', RULES, '--json', '--quiet', dir],
      { encoding: 'utf8', timeout: 120_000, cwd: REPO },
    );
    const parsed = JSON.parse(out.slice(out.indexOf('{')));
    expect(parsed.errors ?? []).toEqual([]);
    return parsed.results as Finding[];
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const fired = (findings: Finding[], rule: string) =>
  findings.some((f) => f.check_id.endsWith(rule));

// One fixture tree with ALL vulnerable samples, scanned once.
const VULNERABLE_FIXTURES = {
  'src/leak.ts': 'const k = import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY;\n',
  'functions/api/leak.ts': 'const k = "sb_secret_aaaaaaaaaaaaaaaa";\n',
  'functions/api/hook.ts': 'const r = await fetch(process.env.N8N_WEBHOOK_URL);\n',
  'src/client.ts': "const h = { 'x-momentum-secret': 'hunter2hunter2' };\n",
};

// One clean tree, scanned once (false-positive guard).
const CLEAN_FIXTURES = {
  'src/clean.ts': 'const x = 1;\n',
  'functions/api/clean.ts':
    "const r = await fetch(url, { headers: { 'x-momentum-secret': secret } });\n",
};

describe('D-113: semgrep rules FIRE on planted fixtures (enforcing-gate red proof)', () => {
  let findings: Finding[] = [];

  beforeAll(() => {
    findings = scan(VULNERABLE_FIXTURES);
    // 180s hook timeout (default 10s would flake under CI load; matches the
    // 120s child-process timeout in scan() with headroom).
  }, 180_000);

  it('F2: VITE_-prefixed service-role read under src/ is caught', () => {
    expect(fired(findings, 'no-vite-prefixed-secrets')).toBe(true);
  });

  it('F2: service-key literal under functions/ is caught', () => {
    expect(fired(findings, 'no-service-key-in-src')).toBe(true);
  });

  it('F22: n8n fetch without the secret header is caught (env-URL form)', () => {
    expect(fired(findings, 'n8n-webhook-needs-secret-env')).toBe(true);
  });

  it('F22: hardcoded x-momentum-secret value under src/ is caught', () => {
    expect(fired(findings, 'no-hardcoded-n8n-secret-in-client')).toBe(true);
  });

  it('clean code fires NOTHING (no false positives in the fixture matrix)', () => {
    expect(scan(CLEAN_FIXTURES)).toEqual([]);
  }, 180_000); // own timeout: this test runs a live semgrep scan

  it('the workflow enforces: --error present, continue-on-error absent', async () => {
    const fs = await import('node:fs');
    const wf = fs.readFileSync(
      path.join(REPO, '.github', 'workflows', 'semgrep.yml'), 'utf8');
    expect(wf).toMatch(/--error/);
    // The historical advisory note in the header comment mentions the old
    // setting; assert it is gone from actual step config (run: lines).
    const stepLines = wf.split('\n').filter((l) => /^\s+(run:|- name)/.test(l)).join('\n');
    expect(stepLines).not.toMatch(/continue-on-error/);
    expect(wf.split('\n').filter((l) => l.trim().startsWith('continue-on-error'))).toEqual([]);
  });
});
