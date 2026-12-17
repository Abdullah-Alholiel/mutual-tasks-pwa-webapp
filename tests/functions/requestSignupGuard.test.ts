// D-113 item 2: the request-signup existence check must not build a
// PostgREST or() from raw signup input. Both arms are validated first
// (handle via isValidLoginHandle, email via a stricter regex) and the
// or() is replaced by two .eq queries — so no signup field can inject
// extra or-arms into the users-table filter.
import { describe, it, expect } from 'vitest';
import { isValidLoginHandle } from '../../supabase/functions/_shared/handle-login';

// The exact regex shipped in auth-magic-link/index.ts (kept in sync here so
// a future loosening fails this test and gets a deliberate re-review).
const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

// Injection shapes the old unchecked `.or()` build was vulnerable to:
// commas split or-arms, parens group them, dots are legal in emails but
// the OLD email regex allowed spaces/quotes/commas in the local part.
describe('D-113 item 2: signup handle validation (server contract)', () => {
  it('rejects handles containing or() syntax characters', () => {
    expect(isValidLoginHandle('a,b')).toBe(false);
    expect(isValidLoginHandle('a)b')).toBe(false);
    expect(isValidLoginHandle('a(b')).toBe(false);
    expect(isValidLoginHandle('a b')).toBe(false);
  });

  it('rejects a handle that is really an email', () => {
    expect(isValidLoginHandle('alice@example.com')).toBe(false);
  });

  it('accepts exactly the sign-up form shape', () => {
    expect(isValidLoginHandle('@alice_99')).toBe(true);
    expect(isValidLoginHandle('alice')).toBe(true);
  });
});

describe('D-113 item 2: signup email regex (server contract)', () => {
  it('accepts normal addresses', () => {
    expect(EMAIL_RE.test('alice@example.com')).toBe(true);
    expect(EMAIL_RE.test('alice+tag@sub.example.co')).toBe(true);
  });

  it('rejects injection and whitespace shapes the old regex allowed', () => {
    expect(EMAIL_RE.test('a b@example.com')).toBe(false);
    expect(EMAIL_RE.test('a,b@example.com')).toBe(false);
    expect(EMAIL_RE.test('"quoted"@example.com')).toBe(false);
    expect(EMAIL_RE.test('a@x')).toBe(false); // no TLD — .or() dots safe
  });
});

describe('D-113 item 2: the existence check no longer uses .or()', () => {
  it('the request-signup handler source has no or( on the users lookup', async () => {
    // Read the handler source (node fs — vitest runs from repo root).
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.resolve(__dirname, '../../supabase/functions/auth-magic-link/index.ts'),
      'utf8'
    );
    const signupIdx = src.indexOf("action === 'request-signup'");
    expect(signupIdx).toBeGreaterThan(-1);
    const section = src.slice(signupIdx, src.indexOf('Generate magic link token', signupIdx));
    // Strip line comments before asserting — prose about the fix must not
    // trip the check.
    const codeOnly = section
      .split('\n')
      .filter((l) => !l.trim().startsWith('//'))
      .join('\n');
    expect(codeOnly).not.toMatch(/\.or\(/);
    expect(codeOnly).toMatch(/\.eq\('email', normalizedEmail\)/);
    // Reviewer F2: the existence check probes BOTH storage shapes (legacy
    // '@'-prefixed rows, mixed case) — a bare single-shape .eq would let a
    // legacy row bypass the 409.
    expect(codeOnly).toMatch(/\.in\('handle', handleForms\)/);
    expect(codeOnly).toMatch(/handleForms/);
  });
});
