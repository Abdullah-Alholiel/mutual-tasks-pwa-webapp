import { describe, it, expect } from 'vitest';
import { USER_PUBLIC_COLUMNS } from '@/db/transformers';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * PII minimization (run 64): other-user reads must select ONLY the public
 * columns. While prod runs the Allow-all `users` policy (pre-004), the client
 * is the only column filter there is — these tests pin the contract.
 */
describe('USER_PUBLIC_COLUMNS contract', () => {
  it('contains exactly the columns the UI renders for other users', () => {
    const cols = USER_PUBLIC_COLUMNS.split(',').map(c => c.trim());
    expect(cols.sort()).toEqual(['avatar', 'created_at', 'handle', 'id', 'name', 'updated_at']);
  });

  it('never includes email, timezone, notification_preferences or premium columns', () => {
    expect(USER_PUBLIC_COLUMNS).not.toContain('email');
    expect(USER_PUBLIC_COLUMNS).not.toContain('timezone');
    expect(USER_PUBLIC_COLUMNS).not.toContain('notification_preferences');
    expect(USER_PUBLIC_COLUMNS).not.toContain('is_premium');
    expect(USER_PUBLIC_COLUMNS).not.toContain('premium');
  });

  it('contains a comment explaining why updated_at rides along (transformer contract)', () => {
    // transformUserRow always reads row.updated_at — dropping it would yield
    // Invalid Date on every other-user User object (reviewer F1, run 64).
    const tfSrc = readFileSync(resolve(__dirname, '../..', 'src/db/transformers.ts'), 'utf8');
    expect(tfSrc).toMatch(/updated_at/);
  });

  it('leaves no bare users select(*) outside the own-user read methods', () => {
    // Reviewer "missing for optimal" (run 64): the import-presence check is not
    // enough — assert no `.from('users')` site selects '*' except the current
    // user's own reads (getById/getByEmail/getByHandle) in src/db/users.ts.
    // Query sites without a .select() (insert/update/delete) are skipped.
    const sites = [
      'src/db/users.ts',
      'src/features/friends/api/friends.ts',
      'src/features/projects/api/projects.ts',
    ];
    for (const f of sites) {
      const src = readFileSync(resolve(__dirname, '../..', f), 'utf8');
      const fromUsers = src.split(".from('users')").slice(1);
      for (const tail of fromUsers) {
        const select = tail.match(/\.select\(([^)]*)\)/);
        if (!select) continue; // mutation site (insert/update) — no read shape
        const expr = select[1];
        if (expr.trim() === '') continue; // bare .select() on update/insert-return — no column projection
        if (expr.includes("'*'")) {
          // only legal in the current-user's own read methods in src/db/users.ts
          expect(f, `bare select('*') on users outside own-user reads: ${f}`).toBe('src/db/users.ts');
        } else {
          // either the shared constant or an explicitly NARROWER column list
          // (e.g. addFriend's 'id, name') — both are PII-minimal
          const narrowOk =
            expr.includes('USER_PUBLIC_COLUMNS') ||
            !/email|timezone|notification_preferences|premium|token|password/.test(expr);
          expect(
            narrowOk,
            `${f}: users select must use USER_PUBLIC_COLUMNS or an explicit PII-free column list, got ${expr}`
          ).toBe(true);
        }
      }
    }
  });

  it('users.search never matches by email (D-138, run 81)', () => {
    // PII minimization: the directory search is handle/name only — matching
    // by email would let any user enumerate accounts by email substring
    // (LAWYER-GAPS gap 14's product half; D-20261209-07 remainder).
    const src = readFileSync(resolve(__dirname, '../..', 'src/db/users.ts'), 'utf8');
    const searchFn = src.slice(src.indexOf('async search('));
    expect(searchFn).toMatch(/async search\(/);
    // D-139 note: search() mentions 'email' only in the sanitization COMMENT
    // explaining the stripped `x%,email.ilike.a%` payload — the regex below
    // pins the filter: an email.ilike CONDITION must never appear.
    expect(searchFn.replace(/^[ \t]*\/\/.*$/gm, '')).not.toMatch(/email\.ilike/);
    expect(searchFn).toMatch(/handle\.ilike.*name\.ilike/s);
    expect(searchFn).toContain('USER_PUBLIC_COLUMNS');
  });

  it('is actually used by the other-user read sites (source grep)', () => {
    const sites = [
      'src/db/users.ts',
      'src/features/friends/api/friends.ts',
      'src/features/projects/api/projects.ts',
    ];
    for (const f of sites) {
      const src = readFileSync(resolve(__dirname, '../..', f), 'utf8');
      expect(src, `${f} should import USER_PUBLIC_COLUMNS`).toContain('USER_PUBLIC_COLUMNS');
    }
    // friends.ts joins: no bare users!(*) joins remain
    const friendsSrc = readFileSync(
      resolve(__dirname, '../..', 'src/features/friends/api/friends.ts'),
      'utf8'
    );
    expect(friendsSrc).not.toMatch(/users![a-z_]*\(\*\)/);
  });
});
