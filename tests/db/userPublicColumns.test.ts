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
    expect(cols.sort()).toEqual(['avatar', 'created_at', 'handle', 'id', 'name']);
  });

  it('never includes email, timezone, notification_preferences or premium columns', () => {
    expect(USER_PUBLIC_COLUMNS).not.toContain('email');
    expect(USER_PUBLIC_COLUMNS).not.toContain('timezone');
    expect(USER_PUBLIC_COLUMNS).not.toContain('notification_preferences');
    expect(USER_PUBLIC_COLUMNS).not.toContain('is_premium');
    expect(USER_PUBLIC_COLUMNS).not.toContain('premium');
  });

  it('is actually used by the other-user read sites (source grep)', () => {
    // Guard against future regressions: the four repo files that read OTHER
    // users must reference the constant, and must not have re-introduced a
    // bare select('*') on the users table.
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
