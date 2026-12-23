import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { hasOrMeta, sanitizeOrLiteral } from '@/lib/postgrest';

const src = (p: string) => readFileSync(resolve(__dirname, '../../src', p), 'utf8');

describe('sanitizeOrLiteral (D-139)', () => {
  it('strips every PostgREST or-string metacharacter', () => {
    expect(sanitizeOrLiteral('x%,email.ilike.a%')).toBe('xemaililikea');
    expect(sanitizeOrLiteral('a,b(c)d"e\\f')).toBe('abcdef');
    expect(sanitizeOrLiteral('a_b.c')).toBe('abc');
  });

  it('keeps ordinary search text untouched (letters, digits, spaces, @, -, +)', () => {
    expect(sanitizeOrLiteral('ahmed 123')).toBe('ahmed 123');
    expect(sanitizeOrLiteral('@Ahmed-99+')).toBe('@Ahmed-99+');
    expect(sanitizeOrLiteral('')).toBe('');
  });

  it('strips control characters', () => {
    expect(sanitizeOrLiteral('ab\tc\nd')).toBe('abcd');
    expect(sanitizeOrLiteral('a\u0000b')).toBe('ab');
  });

  it('Arabic text, RTL marks and combining chars survive untouched', () => {
    expect(sanitizeOrLiteral('عبدالله')).toBe('عبدالله');
    expect(sanitizeOrLiteral('محمد\u200fاحمد')).toBe('محمد\u200fاحمد');
    expect(sanitizeOrLiteral('e\u0301cole')).toBe('e\u0301cole');
  });

  it('quote and backslash payloads are neutralized (reviewer grammar fuzz)', () => {
    expect(sanitizeOrLiteral('a"or=(email.eq.x)"b')).toBe('aor=emaileqxb');
    expect(sanitizeOrLiteral('a\\b')).toBe('ab');
  });

  it('hasOrMeta detects the comma payload', () => {
    expect(hasOrMeta('x%,email.ilike.a%')).toBe(true);
    expect(hasOrMeta('plain')).toBe(false);
  });
});

describe('users.search is sanitized before the or= filter (KC-25/F4)', () => {
  it('sanitizes the query before interpolation', () => {
    const s = src('db/users.ts');
    expect(s).toMatch(/const safeQuery = sanitizeOrLiteral\(query\)/);
  });

  it('never interpolates the raw query into .or( — no template literal reaches the filter', () => {
    const s = src('db/users.ts');
    expect(s).not.toMatch(/\.or\(`[^`]*\$\{/);
  });

  it('the comma payload cannot survive into the filter (the sanitizer call sits between query and .or()', () => {
    const s = src('db/users.ts');
    const searchIdx = s.indexOf('async search(query: string)');
    const orIdx = s.indexOf('.or(', searchIdx);
    const segment = s.slice(searchIdx, orIdx);
    expect(segment).toContain('sanitizeOrLiteral(query)');
    // the raw parameter name must not appear inside the filter string build
    const orCall = s.slice(orIdx, s.indexOf(');', orIdx));
    expect(orCall).toContain("safeQuery");
    expect(orCall).not.toMatch(/query/);
  });

  it('getByHandle sanitizes normalizedHandle before its or= filter', () => {
    const s = src('db/users.ts');
    const idx = s.indexOf('async getByHandle');
    const segment = s.slice(idx, s.indexOf('.or(', idx));
    expect(segment).toMatch(/sanitizeOrLiteral\(/);
  });
});

describe('friends.searchUsers and addFriend are sanitized (D-139)', () => {
  it('searchUsers sanitizes the query before its .or( filter', () => {
    const s = src('features/friends/api/friends.ts');
    const idx = s.indexOf('async searchUsers');
    const orIdx = s.indexOf('.or(', idx);
    const segment = s.slice(idx, orIdx);
    expect(segment).toMatch(/sanitizeOrLiteral\(/);
    const orCall = s.slice(orIdx, s.indexOf(');', orIdx));
    expect(orCall).not.toMatch(/cleanQuery|query/);
  });

  it('addFriend sanitizes the handle before its .or( filter (raw user input)', () => {
    const s = src('features/friends/api/friends.ts');
    const idx = s.indexOf('async addFriend');
    const segment = s.slice(idx, s.indexOf('.or(', idx));
    expect(segment).toMatch(/sanitizeOrLiteral\(/);
  });
});

describe('no raw template literal reaches any .or( filter in src/ (gate pin)', () => {
  it('grep pin: zero `.or(`…${…}` occurrences', () => {
    const files = [
      'db/users.ts',
      'features/friends/api/friends.ts',
      'features/projects/api/projects.ts',
    ];
    for (const f of files) {
      expect(src(f), f).not.toMatch(/\.or\(`[^`]*\$\{/);
    }
  });
});
