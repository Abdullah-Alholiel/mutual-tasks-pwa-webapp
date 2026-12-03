// D-102 client contract: the browser never reads the users table before a
// session exists. requestLogin sends {handle} for username (resolved
// server-side) and keeps the {email} body byte-unchanged for email.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const fetchMock = vi.fn();

vi.mock('../../src/lib/env', () => ({
  getSupabaseUrl: () => 'https://supabase.example.com',
  getSupabaseAnonKey: () => 'anon-key',
  getSupabaseUrlLazy: () => 'https://supabase.example.com',
  getSupabaseAnonKeyLazy: () => 'anon-key',
}));

import { requestLogin } from '../../src/lib/auth/auth';

describe('D-102: requestLogin request shapes', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  const okJson = { success: true, message: 'ok' };
  const jsonResponse = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });

  it('username method sends { action, handle } — never a users REST read', async () => {
    fetchMock.mockResolvedValue(jsonResponse(okJson));
    await requestLogin('@Alice', 'username');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://supabase.example.com/functions/v1/auth-magic-link');
    expect(JSON.parse(init.body)).toEqual({ action: 'request-login', handle: '@Alice' });
    expect(url).not.toContain('/rest/v1/users');
  });

  it('username method trims the input', async () => {
    fetchMock.mockResolvedValue(jsonResponse(okJson));
    await requestLogin('  alice  ', 'username');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      action: 'request-login',
      handle: 'alice',
    });
  });

  it('email method keeps the exact legacy body (production-build contract)', async () => {
    fetchMock.mockResolvedValue(jsonResponse(okJson));
    await requestLogin('Alice@Example.COM  ', 'email');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      action: 'request-login',
      email: 'alice@example.com',
    });
  });

  it('email method remains the default (old callers unaffected)', async () => {
    fetchMock.mockResolvedValue(jsonResponse(okJson));
    await requestLogin('a@x.com');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      action: 'request-login',
      email: 'a@x.com',
    });
  });

  it('surfaces the neutral success message', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ success: true, message: 'If that account exists, a sign-in link is on its way' })
    );
    const r = await requestLogin('alice', 'username');
    expect(r.success).toBe(true);
    expect(r.message).toBe('If that account exists, a sign-in link is on its way');
  });

  it('maps a 502 delivery failure to success:false with the generic error', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ success: false, error: 'The sign-in email could not be sent right now. Please try again.' }, 502)
    );
    const r = await requestLogin('alice', 'username');
    expect(r.success).toBe(false);
    expect(r.error).not.toContain('MailJet');
  });
});
