// D-102: username sign-in must not read the users table from the browser.
// These tests cover the Deno-free server-side helper (handle validation,
// handle → email resolution semantics) and the neutral no-oracle response
// contract of the auth-magic-link handle path.
import { describe, it, expect, vi } from 'vitest';
import {
  isValidLoginHandle,
  normalizeHandle,
  resolveHandleToEmail,
  escapeIlikePattern,
  NEUTRAL_LOGIN_MESSAGE,
} from '../../supabase/functions/_shared/handle-login';
import { deliverMagicLink } from '../../supabase/functions/_shared/magic-link-delivery';

// ---------------------------------------------------------------------------
// isValidLoginHandle — signed-out input accepted only in the sign-up shape
// ---------------------------------------------------------------------------
describe('D-102: isValidLoginHandle', () => {
  it('accepts a plain handle', () => {
    expect(isValidLoginHandle('alice')).toBe(true);
  });
  it('accepts an @-prefixed handle', () => {
    expect(isValidLoginHandle('@alice')).toBe(true);
  });
  it('accepts mixed case and underscores', () => {
    expect(isValidLoginHandle('@Alice_99')).toBe(true);
  });
  it('rejects an email address', () => {
    expect(isValidLoginHandle('alice@example.com')).toBe(false);
  });
  it('rejects empty and whitespace input', () => {
    expect(isValidLoginHandle('')).toBe(false);
    expect(isValidLoginHandle('   ')).toBe(false);
  });
  it('rejects spaces and special characters', () => {
    expect(isValidLoginHandle('al ice')).toBe(false);
    expect(isValidLoginHandle('alice!')).toBe(false);
  });
  it('rejects input longer than 29 chars (without @)', () => {
    expect(isValidLoginHandle('a'.repeat(30))).toBe(false);
    expect(isValidLoginHandle('a'.repeat(29))).toBe(true);
  });
  it('rejects non-string input', () => {
    expect(isValidLoginHandle(undefined as unknown as string)).toBe(false);
    expect(isValidLoginHandle(null as unknown as string)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// normalizeHandle — matches db.users.getByHandle semantics
// ---------------------------------------------------------------------------
describe('D-102: normalizeHandle', () => {
  it('lowercases and strips the @ prefix', () => {
    expect(normalizeHandle('@Alice')).toBe('alice');
    expect(normalizeHandle('ALICE')).toBe('alice');
    expect(normalizeHandle('  @Bob  ')).toBe('bob');
  });
  it('handles empty input', () => {
    expect(normalizeHandle('')).toBe('');
  });
});

describe('D-113 item 1: escapeIlikePattern', () => {
  it('escapes underscore so a_b no longer matches axb', () => {
    expect(escapeIlikePattern('a_b')).toBe('a\\_b');
  });
  it('escapes percent and backslash', () => {
    expect(escapeIlikePattern('100%')).toBe('100\\%');
    expect(escapeIlikePattern('a\\b')).toBe('a\\\\b');
  });
  it('escapes PostgREST or() delimiters (reviewer F3 defense in depth)', () => {
    expect(escapeIlikePattern('a,b')).toBe('a\\,b');
    expect(escapeIlikePattern('a)b')).toBe('a\\)b');
    expect(escapeIlikePattern('a(b')).toBe('a\\(b');
  });
  it('leaves plain handles untouched', () => {
    expect(escapeIlikePattern('alice')).toBe('alice');
  });
});

describe('D-113 item 1: resolveHandleToEmail escapes the pattern', () => {
  it('builds the ilike or() from the ESCAPED handle', async () => {
    const { client, recorded } = makeSupabase({ rows: [] });
    await resolveHandleToEmail(client, 'a_b');
    expect(recorded.or).toBe('handle.ilike.a\\_b,handle.ilike.@a\\_b');
  });
});

// ---------------------------------------------------------------------------
// resolveHandleToEmail — service-client query shape + no-throw on miss
// ---------------------------------------------------------------------------
function makeSupabase(opts: { rows?: Record<string, unknown>[]; error?: unknown; record?: (q: Record<string, unknown>) => void }) {
  const recorded: Record<string, unknown> = {};
  const builder: any = {
    select: () => builder,
    or: (expr: string) => { recorded.or = expr; return builder; },
    limit: () => builder,
    maybeSingle: async () => {
      opts.record?.(recorded);
      return { data: opts.rows?.[0] ?? null, error: opts.error ?? null };
    },
  };
  return {
    client: { from: () => builder },
    recorded,
  };
}

describe('D-102: resolveHandleToEmail', () => {
  it('queries with both ilike arms (plain + legacy @ prefix)', async () => {
    const { client, recorded } = makeSupabase({ rows: [{ id: 1, email: 'a@x.com', name: 'Alice' }] });
    await resolveHandleToEmail(client, '@Alice');
    expect(recorded.or).toBe('handle.ilike.alice,handle.ilike.@alice');
  });

  it('returns id+email+name for a known handle', async () => {
    const { client } = makeSupabase({ rows: [{ id: 7, email: 'a@x.com', name: 'Alice' }] });
    const r = await resolveHandleToEmail(client, 'alice');
    expect(r).toEqual({ id: 7, email: 'a@x.com', name: 'Alice' });
  });

  it('returns null for an unknown handle', async () => {
    const { client } = makeSupabase({ rows: [] });
    expect(await resolveHandleToEmail(client, 'nobody')).toBeNull();
  });

  it('returns null on a query error (never throws)', async () => {
    const { client } = makeSupabase({ rows: [], error: { message: 'boom' } });
    expect(await resolveHandleToEmail(client, 'alice')).toBeNull();
  });

  it('tolerates a null name', async () => {
    const { client } = makeSupabase({ rows: [{ id: 2, email: 'a@x.com', name: null }] });
    const r = await resolveHandleToEmail(client, 'alice');
    expect(r?.name).toBeNull();
    expect(r?.id).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Neutral response contract: known vs unknown handle are byte-identical
// ---------------------------------------------------------------------------
const neutralBody = JSON.stringify({ success: true, message: NEUTRAL_LOGIN_MESSAGE });

describe('D-102: no-oracle response contract', () => {
  it('the neutral message leaks no user data', () => {
    const parsed = JSON.parse(neutralBody);
    expect(Object.keys(parsed).sort()).toEqual(['message', 'success']);
    expect(parsed.message).not.toMatch(/@/);
    expect(parsed.message.toLowerCase()).not.toContain('not found');
  });

  it('NEUTRAL_LOGIN_MESSAGE is the exact brief-required copy class', () => {
    expect(NEUTRAL_LOGIN_MESSAGE).toBe('If that account exists, a sign-in link is on its way');
  });
});

// ---------------------------------------------------------------------------
// deliverMagicLink — failed send maps to ok:false (L1 contract preserved)
// ---------------------------------------------------------------------------
describe('D-102: deliverMagicLink', () => {
  it('passes type/to/magicLink/userName to send-email', async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { success: true }, error: null });
    const client = { functions: { invoke } };
    const delivery = await deliverMagicLink(client as any, {
      type: 'signin', to: 'a@x.com', magicLink: 'https://app/auth/verify?token=t', userName: 'Alice',
    });
    expect(delivery.ok).toBe(true);
    expect(invoke).toHaveBeenCalledWith('send-email', {
      body: { type: 'signin', to: 'a@x.com', magicLink: 'https://app/auth/verify?token=t', userName: 'Alice' },
    });
  });

  it('maps a send-email failure to ok:false with a generic user message', async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { success: false, error: 'MailJet API error' }, error: null });
    const client = { functions: { invoke } };
    const delivery = await deliverMagicLink(client as any, {
      type: 'signup', to: 'a@x.com', magicLink: 'https://app/auth/verify?token=t', userName: 'Alice',
    });
    expect(delivery.ok).toBe(false);
    expect(delivery.userMessage).not.toContain('MailJet');
  });

  it('maps a thrown invoke error to ok:false (never throws)', async () => {
    const invoke = vi.fn().mockRejectedValue(new Error('network down'));
    const client = { functions: { invoke } };
    const delivery = await deliverMagicLink(client as any, {
      type: 'signin', to: 'a@x.com', magicLink: 'x', userName: null,
    });
    expect(delivery.ok).toBe(false);
  });

  it('omits userName from the body when null', async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { success: true }, error: null });
    const client = { functions: { invoke } };
    await deliverMagicLink(client as any, {
      type: 'signin', to: 'a@x.com', magicLink: 'x', userName: null,
    });
    expect(invoke.mock.calls[0][1].body.userName).toBeUndefined();
  });
});
