// D-120 (owner card, 2026-12-16): the repo's Edge Function source must be
// deployable as-is on the self-hosted edge runtime (Deno.serve), and every
// identifier a function uses must actually be imported or defined.
//
// Brief evidence (verified live 2026-12-16):
// - auth-magic-link used LINK_COOLDOWN_MAX_ACTIVE without importing it →
//   live log: "cooldown trim failed (non-fatal): ReferenceError".
// - both functions declared `function serve` AND imported std/http serve,
//   while the self-hosted runtime needs `Deno.serve` — copying the repo files
//   verbatim gave "ReferenceError: serve is not defined" (HTTP 500).
//
// These checks run in vitest (no deno binary on the runner): they read the
// function sources as text and fail on the exact defects the brief lists.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const FN = 'supabase/functions';
const SOURCES = [
  `${FN}/auth-magic-link/index.ts`,
  `${FN}/send-email/index.ts`,
].map((p) => ({ path: p, text: readFileSync(resolve(process.cwd(), p), 'utf8') }));

describe('D-120: edge functions deploy as-is (self-hosted Deno.serve)', () => {
  it('no function imports serve from deno.land/std', () => {
    for (const { path, text } of SOURCES) {
      expect(text.match(/from 'https:\/\/deno\.land\/std/g), `${path} imports deno.land/std`).toBeNull();
    }
  });

  it('no function declares or shadows serve (must use Deno.serve)', () => {
    for (const { path, text } of SOURCES) {
      expect(text.match(/^\s*declare function serve\b/m), `${path} declares serve`).toBeNull();
      expect(text.match(/^\s*import \{ serve \}/m), `${path} imports serve`).toBeNull();
      expect(text.match(/(?<!\w)(?<!Deno\.)\bserve\(async/), `${path} must call Deno.serve(async`).toBeNull();
      expect((text.match(/\bDeno\.serve\(async/g) || []).length, `${path} Deno.serve count`).toBe(1);
    }
  });

  it('auth-magic-link imports LINK_COOLDOWN_MAX_ACTIVE (cooldown trim works)', () => {
    const auth = SOURCES[0].text;
    expect(
      auth.match(/import \{[^}]*LINK_COOLDOWN_MAX_ACTIVE[^}]*\} from '\.\.\/_shared\/link-cooldown\.ts';/),
      'LINK_COOLDOWN_MAX_ACTIVE missing from the link-cooldown import',
    ).not.toBeNull();
  });

  it('every imported binding in the two functions resolves to a local export', () => {
    // Source-level resolution for relative _shared imports: parse the import
    // list, read the module, collect exported names, flag unknown identifiers.
    for (const { path, text } of SOURCES) {
      const dir = resolve(process.cwd(), FN);
      const imports = [...text.matchAll(/import \{([^}]+)\} from '\.\.?\/([^']+)';/g)];
      expect(imports.length, `${path} has relative imports`).toBeGreaterThan(0);
      for (const [, names, mod] of imports) {
        const modText = readFileSync(resolve(dir, mod), 'utf8');
        const exported = new Set(
          [...modText.matchAll(/export (?:async )?(?:const|function|class|type|interface|enum) ([A-Za-z_$][\w$]*)/g)].map((m) => m[1]),
        );
        for (const raw of names.split(',')) {
          const name = raw.trim().split(/\s+as\s+/)[0].trim();
          if (!name) continue;
          expect(exported.has(name), `${path}: '${name}' is not exported by ./${mod}`).toBe(true);
        }
      }
    }
  });
});
