import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Run 58: checkIntegrity must refuse to run signed-out even when called
// directly (run-12 reviewer MINOR: sole caller gated today, but the hook
// returns and effectively exports checkIntegrity). We pin the contract on
// the SOURCE the same way the standing tests do for the auth module: the
// guard is the FIRST thing in the function body, before any DB read.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('DataIntegrityGuard.checkIntegrity signed-out guard (run-12 MINOR)', () => {
  const src = readFileSync(
    resolve(__dirname, '../../src/components/DataIntegrityGuard.tsx'),
    'utf8'
  );

  it('guards on the session token before any database read', () => {
    const fnStart = src.indexOf('const checkIntegrity = async');
    // The function ends where the next hook effect begins.
    const fnBody = src.slice(fnStart, src.indexOf('    useEffect(', fnStart));
    expect(fnBody).toContain('getSessionToken()');
    // The guard must come before the first DB read (db.tasks.getAll).
    expect(fnBody.indexOf('getSessionToken()')).toBeLessThan(
      fnBody.indexOf('db.tasks.getAll')
    );
    // Signed-out early-return returns a healthy no-op result.
    expect(fnBody).toMatch(/isHealthy:\s*true/);
  });

  it('the hook effect still gates on the same token check', () => {
    expect(src).toMatch(/if \(!getSessionToken\(\)\) return;/);
  });
});
