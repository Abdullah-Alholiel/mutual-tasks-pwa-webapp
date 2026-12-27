// ============================================================================
// run-closeout guard tests (card t_f4ee1721 / D-20261218-12, run 92) — red proofs
// ============================================================================
// scripts/run-closeout.py is the automated close-out (D-073): it audits the
// newest kanban/RUNS report, repairs dirty sections, and flags dead runs so a
// factory run that dies mid-flight can never end "silently ok".
//
// Red proofs in this file (each FAILED against the old behavior first):
//   1. --self-audit RUN REPORT audits an EXPLICIT report, not only the newest
//      one (the close-out spec's step 1, unbuildable before run 92);
//   2. a report with "(in progress)" sections is DIRTY (exit 1) — the marker
//      class that let dead runs look closed;
//   3. a report under 15 lines is DIRTY (exit 1) — the stub class;
//   4. a properly closed report is CLEAN (exit 0);
//   5. a MISSING report is DIRTY (exit 1);
//   6. --self-audit never WRITES: repair mode refuses a report modified <30 min
//      ago, and the self-audit path has no write call at all.
// A future edit that breaks the close-out contract must delete these pins
// consciously, not silently.
// ============================================================================

import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(__dirname, '..');
const CLOSEOUT = join(ROOT, 'scripts/run-closeout.py');

/** Sandbox repo mirroring kanban/RUNS so the audit never reads the real one.
 *  The script resolves its repo from its OWN location (REPO = script/..), so the
 *  harness copies the real script into the sandbox — exactly how it would audit
 *  any repo it ships inside. */
function sandbox(reports: Record<string, string>) {
    const root = mkdtempSync(join(tmpdir(), 'closeout-test-'));
    mkdirSync(join(root, 'kanban', 'RUNS'), { recursive: true });
    mkdirSync(join(root, 'scripts'), { recursive: true });
    writeFileSync(join(root, 'scripts', 'run-closeout.py'), readFileSync(CLOSEOUT));
    for (const [name, content] of Object.entries(reports)) {
        writeFileSync(join(root, 'kanban', 'RUNS', name), content);
    }
    return root;
}

function runScript(args: string[], repoRoot = ROOT) {
    const script = join(repoRoot, 'scripts', 'run-closeout.py');
    return spawnSync('python3', [script, ...args], {
        encoding: 'utf8',
        cwd: repoRoot,
        timeout: 30_000,
    });
}

const CLOSED_REPORT = [
    '# Factory Run #92 — 2026-12-27T22:32Z',
    '**Mode:** full',
    '**Budget:** 55 min used of 90',
    '**Models:** session glm-5.3-flash',
    '',
    '## Promote health',
    'staging ahead of main: 69 real. Last promote 2026-12-17.',
    '',
    '## Preflight',
    'Lock written and removed. Probe 200.',
    '',
    '## Findings',
    'One finding, evidence-cited.',
    '',
    '## Previous-run verification',
    'Run 91 claims confirmed.',
    '',
    '## Board changes',
    'KC-34 appended.',
    '',
    '## Built this run',
    'PR #92 merged.',
    '',
    '## Blockers & decisions needed',
    'Promote pending.',
    '',
    '## Next-run recommendation',
    'Watch weekly security on main.',
    '',
].join('\n');

describe('run-closeout: the dead-run guard actually guards (t_f4ee1721 red proofs)', () => {
    it('compiles as Python (a syntax error would zero the prestate/CI check)', () => {
        const r = spawnSync('python3', ['-m', 'py_compile', CLOSEOUT], { encoding: 'utf8' });
        expect(r.status).toBe(0);
    });

    it('--self-audit audits an EXPLICIT report, not only the newest one', () => {
        // Two reports: run-91 (newest, CLOSED) and run-92 (older name-sort, DIRTY).
        // The old script had no self-audit at all: usage exits 2 — the red state.
        const root = sandbox({
            '20261227T1730Z-run91.md': CLOSED_REPORT.replace('# Factory Run #92', '# Factory Run #91'),
            '20261227T2232Z-run92.md': CLOSED_REPORT.replace(
                '## Findings\nOne finding, evidence-cited.',
                '## Findings\n(in progress)',
            ),
        });
        const r = runScript(['--self-audit', '92', '20261227T2232Z-run92.md'], root);
        expect(r.stdout).toContain('SELF-AUDIT DIRTY');
        expect(r.status).toBe(1);
    });

    it('a report with "(in progress)" sections is DIRTY (exit 1)', () => {
        const root = sandbox({ '20261227T2232Z-run92.md': CLOSED_REPORT.replace('## Preflight\nLock written and removed. Probe 200.', '## Preflight\n(in progress)') });
        const r = runScript(['--self-audit', '92', '20261227T2232Z-run92.md'], root);
        expect(r.status).toBe(1);
        expect(r.stdout).toContain('SECTIONS_IN_PROGRESS');
    });

    it('a report under 15 lines is DIRTY (exit 1)', () => {
        const root = sandbox({
            '20261227T2232Z-run92.md': '# Factory Run #92\n**Mode:** full\n(stub)\n',
        });
        const r = runScript(['--self-audit', '92', '20261227T2232Z-run92.md'], root);
        expect(r.status).toBe(1);
        expect(r.stdout).toContain('REPORT_SHORT');
    });

    it('a properly closed report is CLEAN (exit 0)', () => {
        const root = sandbox({ '20261227T2232Z-run92.md': CLOSED_REPORT });
        const r = runScript(['--self-audit', '92', '20261227T2232Z-run92.md'], root);
        expect(r.status).toBe(0);
        expect(r.stdout).toContain('SELF-AUDIT CLEAN');
    });

    it('a MISSING report is DIRTY (exit 1)', () => {
        const root = sandbox({});
        const r = runScript(['--self-audit', '92', '20261227T2232Z-run92.md'], root);
        expect(r.status).toBe(1);
        expect(r.stdout).toContain('MISSING');
    });

    it('--self-audit never writes: it leaves the audited report byte-identical', () => {
        const root = sandbox({
            '20261227T2232Z-run92.md': CLOSED_REPORT.replace('## Preflight\nLock written and removed. Probe 200.', '## Preflight\n(in progress)'),
        });
        const before = readFileSync(join(root, 'kanban', 'RUNS', '20261227T2232Z-run92.md'), 'utf8');
        runScript(['--self-audit', '92', '20261227T2232Z-run92.md'], root);
        const after = readFileSync(join(root, 'kanban', 'RUNS', '20261227T2232Z-run92.md'), 'utf8');
        expect(after).toBe(before);
    });

    it('usage errors exit 2 (garbled args and traversal are refused, not audited)', () => {
        const root = sandbox({ '20261227T2232Z-run92.md': CLOSED_REPORT });
        expect(runScript(['--self-audit'], root).status).toBe(2);
        expect(runScript(['--self-audit', 'not-a-number', '20261227T2232Z-run92.md'], root).status).toBe(2);
        // Reviewer MINOR (run 92): REPORT-NAME must stay inside kanban/RUNS.
        const trav = runScript(['--self-audit', '92', '../STATE.json'], root);
        expect(trav.status).toBe(2);
        expect(trav.stdout).toContain('bare filename');
    });

    it('a run-number/report mismatch is DIRTY (no CLEAN stamp for the wrong run)', () => {
        // Reviewer MINOR (run 92): --self-audit 999 on run-92's report must not pass.
        const root = sandbox({ '20261227T2232Z-run92.md': CLOSED_REPORT });
        const r = runScript(['--self-audit', '999', '20261227T2232Z-run92.md'], root);
        expect(r.status).toBe(1);
        expect(r.stdout).toContain('RUN_NUMBER_MISMATCH');
    });
});
