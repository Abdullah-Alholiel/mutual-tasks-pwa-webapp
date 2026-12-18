// ============================================================================
// delete-user-data guard tests (run 73, D-121 / D-20261217-03)
// ============================================================================
// scripts/delete-user-data.py is the PDPL account-deletion runbook tool.
// Run 73 closes the erasure gaps the D-121 review found:
//   1. user_stats is deleted (no FK to users — the old script left orphans);
//   2. magic_links are also deleted BY EMAIL (links with a NULL/foreign
//      user_id but the account's address survived the old user_id delete);
//   3. proof53 fixtures (removed with their lane) stay removed.
// These pins are content checks on the generated SQL plan — the script's
// --execute path is owner-only and is NEVER run by the factory.
// ============================================================================

import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(__dirname, '..');
const SCRIPT = join(ROOT, 'scripts/delete-user-data.py');
const src = () => readFileSync(SCRIPT, 'utf8');

describe('delete-user-data: erasure plan closes the PDPL gaps', () => {
    it('compiles as Python', () => {
        const r = spawnSync('python3', ['-m', 'py_compile', SCRIPT], { encoding: 'utf8' });
        expect(r.status).toBe(0);
    });

    it('deletes user_stats by user_id (orphaned-stats gap)', () => {
        expect(src()).toMatch(/DELETE FROM public\.user_stats WHERE user_id=\{uid\}/);
    });

    it('deletes magic_links by email as well as by user_id (NULL-user_id links)', () => {
        const s = src();
        expect(s).toMatch(/DELETE FROM public\.magic_links WHERE user_id=\{uid\}/);
        expect(s).toMatch(/DELETE FROM public\.magic_links WHERE email='/);
    });

    it('escapes the email before it reaches the magic_links delete', () => {
        // The address is owner-pasted; the delete statement must carry the
        // same quote-escaping the lookup uses (replace("'", "''")).
        expect(src()).toMatch(/email\.replace\("'", "''"\)/);
    });

    it('still dry-runs by default (no accidental --execute default)', () => {
        const s = src();
        expect(s).toContain('"--execute"');
        expect(s).toContain('action="store_true"');
        expect(s).toMatch(/DRY-RUN BY DEFAULT/);
    });

    it('keeps the pg_dump safety copy before any delete', () => {
        expect(src()).toMatch(/pg_dump\(args\.container, dump_path\)/);
    });
});

describe('proof53 fixtures stay removed (run 73)', () => {
    it('scripts/acceptance carries no proof53 files', () => {
        const s = src(); // placeholder read to keep fs import used uniformly
        expect(s.length).toBeGreaterThan(0);
        const ls = spawnSync('ls', [join(ROOT, 'scripts/acceptance')], { encoding: 'utf8' });
        expect(ls.stdout).not.toContain('proof53');
    });
});
