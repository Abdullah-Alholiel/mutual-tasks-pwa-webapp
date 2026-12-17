import { describe, it, expect, vi } from 'vitest';

// D-108 part 2: beforeSend must scrub sign-in tokens (?token=, handoff_token)
// from every URL that reaches Sentry — request URL, stack frames, breadcrumbs.
// The scrubber lives inside beforeSend in src/lib/sentry.ts; we drive the real
// callback through Sentry.init's captured config.

type BeforeSend = (event: Record<string, unknown>, hint: { originalException?: unknown }) => unknown;

const { captureBeforeSend, getCaptured } = vi.hoisted(() => {
  let captured: BeforeSend | undefined;
  return {
    captureBeforeSend: (fn: BeforeSend) => { captured = fn; },
    getCaptured: (): BeforeSend | undefined => captured,
  };
});

vi.mock('@sentry/react', () => ({
  init: (cfg: { beforeSend?: BeforeSend }) => {
    if (cfg.beforeSend) captureBeforeSend(cfg.beforeSend);
  },
  captureException: () => {},
  captureMessage: () => {},
  setUser: () => {},
  BrowserOptions: {},
}));

import { initializeSentry } from '@/lib/sentry';

const scrub = (event: Record<string, unknown>): Record<string, unknown> => {
  initializeSentry();
  const fn = getCaptured();
  expect(fn).toBeTruthy();
  return fn!(event, { originalException: undefined }) as Record<string, unknown>;
};

describe('sentry beforeSend token scrubbing (D-108 part 2)', () => {
  it('strips ?token= from the request URL', () => {
    const out = scrub({
      request: { url: 'https://staging.social-momentum-8zq.pages.dev/auth?token=SECRET1&x=2' },
    });
    expect((out.request as { url: string }).url).not.toContain('SECRET1');
    expect((out.request as { url: string }).url).toContain('x=2');
  });

  it('strips handoff_token from the request URL', () => {
    const out = scrub({
      request: { url: 'https://app.example.com/?handoff_token=SECRET2' },
    });
    expect((out.request as { url: string }).url).not.toContain('SECRET2');
  });

  it('strips tokens from stack-frame filenames and breadcrumb URLs', () => {
    const out = scrub({
      exception: {
        values: [{
          stacktrace: { frames: [{ filename: 'https://app.example.com/assets/index.js?token=SECRET3' }] },
        }],
      },
      breadcrumbs: [{ data: { url: 'https://sb.example.com/rest/v1/tasks?token=SECRET4' } }],
    });
    const frames = (out.exception as { values: { stacktrace?: { frames: { filename?: string } }[] }[] })
      .values[0].stacktrace!.frames;
    expect(frames[0].filename).not.toContain('SECRET3');
    expect((out.breadcrumbs as { data: { url: string } }[])[0].data.url).not.toContain('SECRET4');
  });

  it('leaves token-free URLs untouched', () => {
    const url = 'https://app.example.com/assets/index-C3.js';
    const out = scrub({ request: { url } });
    expect((out.request as { url: string }).url).toBe(url);
  });

  // Reviewer findings: query_string is a separate SDK field; hash-only tokens.
  it('strips token from event.request.query_string (raw a=1&token=X string)', () => {
    const out = scrub({
      request: { url: 'https://app.example.com/auth', query_string: 'next=/home&token=SECRET5' },
    });
    const req = out.request as { query_string: string };
    expect(req.query_string).not.toContain('SECRET5');
    expect(req.query_string).toContain('next=/home');
  });

  it('strips a hash-only token (token lives only in the fragment)', () => {
    const out = scrub({
      request: { url: 'https://app.example.com/#/auth?token=SECRET6' },
    });
    expect((out.request as { url: string }).url).not.toContain('SECRET6');
  });

  it('never throws on webpack-style frame filenames with tokens', () => {
    const out = scrub({
      exception: {
        values: [{
          stacktrace: { frames: [{ filename: 'webpack://app/./x.js?token=SECRET7' }] },
        }],
      },
    });
    const frames = (out.exception as { values: { stacktrace?: { frames: { filename?: string } }[] }[] })
      .values[0].stacktrace!.frames ?? [];
    expect(frames[0]?.filename).not.toContain('SECRET7');
  });
});
