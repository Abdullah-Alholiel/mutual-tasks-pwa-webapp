// ============================================================================
// heartbeat never-wipe tests (D-20261210-05, owner-delegated session 2026-12-18)
// ============================================================================
// scripts/heartbeat.sh runs from the factory watchdog cron in the SHARED
// checkout. The old version hard-reset to HEAD~1 whenever `pull --rebase`
// refused a dirty tree, which destroyed uncommitted kanban/DECISIONS.md rows
// (the factory requests). These tests run the real script against throwaway
// git repos and prove uncommitted work survives both the happy path and the
// forced-failure path, plus static pins so the hard reset cannot come back.
// ============================================================================

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(__dirname, '..');
const SCRIPT = join(ROOT, 'scripts/heartbeat.sh');
const HB_REL = 'docs/monitoring/VPS-WATCHDOG-HEARTBEAT.md';
const ENV = {
    ...process.env,
    GIT_AUTHOR_NAME: 'hb-test', GIT_AUTHOR_EMAIL: 'hb@test.invalid',
    GIT_COMMITTER_NAME: 'hb-test', GIT_COMMITTER_EMAIL: 'hb@test.invalid',
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
};

function git(cwd: string, ...args: string[]) {
    const r = spawnSync('git', args, { cwd, encoding: 'utf8', env: ENV });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${r.stderr}`);
    return r.stdout.trim();
}
function runHeartbeat(repo: string) {
    return spawnSync('bash', [SCRIPT], {
        encoding: 'utf8', env: { ...ENV, MOMENTUM_REPO: repo },
    });
}

let base: string, remote: string, shared: string, sibling: string;
const ROW = '| D-999 | 2026-12-18 | uncommitted factory request row |\n';

beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), 'hb-nowipe-'));
    remote = join(base, 'remote.git');
    shared = join(base, 'shared');
    sibling = join(base, 'sibling');
    git(base, 'init', '-q', '--bare', '-b', 'staging', remote);
    git(base, 'clone', '-q', remote, shared);
    git(shared, 'checkout', '-q', '-b', 'staging');
    mkdirSync(join(shared, 'kanban'), { recursive: true });
    mkdirSync(join(shared, 'docs/monitoring'), { recursive: true });
    writeFileSync(join(shared, 'kanban/DECISIONS.md'), '# decisions\n');
    writeFileSync(join(shared, HB_REL), 'last beat: never\n');
    git(shared, 'add', '.');
    git(shared, 'commit', '-q', '-m', 'init');
    git(shared, 'push', '-q', 'origin', 'staging');
    git(base, 'clone', '-q', '-b', 'staging', remote, sibling);
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe('heartbeat.sh never wipes uncommitted work', () => {
    it('static: no hard reset / checkout -- / clean / stash drop in the script', () => {
        const code = readFileSync(SCRIPT, 'utf8').split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
        expect(code).not.toMatch(/reset\s+--hard/);
        expect(code).not.toMatch(/checkout\s+--\s/);
        expect(code).not.toMatch(/\bclean\s+-/);
        expect(code).not.toMatch(/\bstash\s+(drop|clear)\b/);
        expect(code).toMatch(/rebase --autostash/);
        expect(code).not.toMatch(/reset\s+(-\S+\s+)*--hard/);
        expect(code).toMatch(/reset --soft/);
    });

    it('dirty tree + remote moved ahead: beat pushed, uncommitted row kept, row NOT committed', () => {
        // sibling (e.g. a factory run) pushes an unrelated commit first
        writeFileSync(join(sibling, 'other.txt'), 'x\n');
        git(sibling, 'add', '.'); git(sibling, 'commit', '-q', '-m', 'sibling'); git(sibling, 'push', '-q');
        writeFileSync(join(shared, 'kanban/DECISIONS.md'), '# decisions\n' + ROW);

        const r = runHeartbeat(shared);
        expect(r.status).toBe(0);
        expect(readFileSync(join(shared, 'kanban/DECISIONS.md'), 'utf8')).toContain('D-999');
        // the beat reached the remote, the uncommitted row did not
        const remoteLog = git(remote, 'log', '--format=%s', 'staging');
        expect(remoteLog).toMatch(/heartbeat beat/);
        expect(git(remote, 'show', 'staging:kanban/DECISIONS.md')).not.toContain('D-999');
        expect(git(shared, 'stash', 'list')).toBe('');
    });

    it('forced rebase conflict: beat dropped, HEAD restored, uncommitted AND staged work kept', () => {
        // sibling changes the heartbeat file itself -> our rebase must conflict
        writeFileSync(join(sibling, HB_REL), 'last beat: sibling\n');
        git(sibling, 'commit', '-q', '-am', 'sibling beat'); git(sibling, 'push', '-q');
        const headBefore = git(shared, 'rev-parse', 'HEAD');
        writeFileSync(join(shared, 'kanban/DECISIONS.md'), '# decisions\n' + ROW);
        writeFileSync(join(shared, 'kanban/STAGED.md'), 'staged work\n');
        git(shared, 'add', 'kanban/STAGED.md');

        const r = runHeartbeat(shared);
        expect(r.status).toBe(0);
        expect(r.stdout).toMatch(/rebase failed, dropping this beat/);
        expect(git(shared, 'rev-parse', 'HEAD')).toBe(headBefore);
        expect(readFileSync(join(shared, 'kanban/DECISIONS.md'), 'utf8')).toContain('D-999');
        expect(git(shared, 'diff', '--cached', '--name-only')).toContain('kanban/STAGED.md');
    });

    it('upstream changed the SAME file that is dirty here: beat skipped, no conflict markers, no stash, row kept', () => {
        writeFileSync(join(sibling, 'kanban/DECISIONS.md'), '# decisions\n| D-998 | upstream row |\n');
        git(sibling, 'commit', '-q', '-am', 'sibling row'); git(sibling, 'push', '-q');
        const headBefore = git(shared, 'rev-parse', 'HEAD');
        writeFileSync(join(shared, 'kanban/DECISIONS.md'), '# decisions\n' + ROW);

        const r = runHeartbeat(shared);
        expect(r.status).toBe(0);
        expect(r.stdout).toMatch(/skipped beat.*kanban\/DECISIONS\.md/);
        expect(r.stderr).toMatch(/skipped beat/);
        const content = readFileSync(join(shared, 'kanban/DECISIONS.md'), 'utf8');
        expect(content).toBe('# decisions\n' + ROW);          // exact: no markers
        expect(git(shared, 'ls-files', '-u')).toBe('');         // no unmerged entries
        expect(git(shared, 'stash', 'list')).toBe('');
        expect(git(shared, 'rev-parse', 'HEAD')).toBe(headBefore);
        expect(git(remote, 'show', 'staging:kanban/DECISIONS.md')).not.toContain('D-999');
    });

    it('not on staging: touches nothing', () => {
        git(shared, 'checkout', '-q', '-b', 'lane/x');
        writeFileSync(join(shared, 'kanban/DECISIONS.md'), '# decisions\n' + ROW);
        const r = runHeartbeat(shared);
        expect(r.stdout).toMatch(/not on staging/);
        expect(readFileSync(join(shared, 'kanban/DECISIONS.md'), 'utf8')).toContain('D-999');
    });
});
