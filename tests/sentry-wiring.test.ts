import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as Sentry from '@sentry/react';

// D-140 observability slice 1: the production init must carry a release tag
// built from the __MOMENTUM_BUILD_COMMIT__ define (the same commit that lands
// in dist/version.json), and must stay OFF without a DSN or outside
// production — the wiring is env-gated, never unconditional.
//
// Vitest notes (both discovered this run, do not "simplify" away):
// 1. import.meta.env.VITEST is truthy under vitest and pins initializeSentry
//    to the test-harness branch regardless of MODE — stub VITEST='' (falsy)
//    and import the module AFTER stubbing (the DSN/MODE consts are
//    module-level, evaluated once at first import).
// 2. vi.stubEnv("VITEST", "") POISONS import.meta.env.VITEST for the rest of
//    the file (it stays '' even after unstubAllEnvs — vitest 4.0.17), so every
//    test here loads its own FRESH module copy via a unique query tag. Never
//    reuse a tag, never import '@/lib/sentry' bare in this file.
// 3. vi.stubGlobal("__MOMENTUM_BUILD_COMMIT__", ...) leaks across tests in the
//    same file, so the no-define case must run BEFORE any test that stubs it.

vi.mock('@sentry/react', () => ({
  init: vi.fn(),
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  setUser: vi.fn(),
}));

const loadSentry = async (tag: string) => {
  vi.stubEnv('VITEST', '');
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  return import(`@/lib/sentry?case=${tag}`);
};

describe('initializeSentry wiring (D-140)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('release stays undefined when the build-commit define is absent (before any define stub)', async () => {
    vi.stubEnv('VITE_SENTRY_DSN', 'https://abc123@o1.ingest.de.sentry.io/42');
    vi.stubEnv('MODE', 'production');
    const { initializeSentry } = await loadSentry('no-define');
    initializeSentry();
    expect(Sentry.init).toHaveBeenCalledTimes(1);
    const opts = vi.mocked(Sentry.init).mock.calls[0][0] as { release?: string };
    expect(opts.release).toBeUndefined();
  });

  it('does not init Sentry without a DSN in production mode', async () => {
    vi.stubEnv('MODE', 'production');
    const { initializeSentry } = await loadSentry('no-dsn');
    initializeSentry();
    expect(Sentry.init).not.toHaveBeenCalled();
  });

  it('does not init Sentry with a DSN outside production mode', async () => {
    vi.stubEnv('VITE_SENTRY_DSN', 'https://abc123@o1.ingest.de.sentry.io/42');
    vi.stubEnv('MODE', 'staging');
    const { initializeSentry } = await loadSentry('not-prod');
    initializeSentry();
    expect(Sentry.init).not.toHaveBeenCalled();
  });

  it('inits with dsn + release=momentum@<commit> when DSN and production mode are both present', async () => {
    vi.stubEnv('VITE_SENTRY_DSN', 'https://abc123@o1.ingest.de.sentry.io/42');
    vi.stubEnv('MODE', 'production');
    vi.stubGlobal('__MOMENTUM_BUILD_COMMIT__', 'abc1234');
    const { initializeSentry } = await loadSentry('with-define');
    initializeSentry();
    expect(Sentry.init).toHaveBeenCalledTimes(1);
    const opts = vi.mocked(Sentry.init).mock.calls[0][0] as {
      dsn?: string;
      release?: string;
      beforeSend?: unknown;
    };
    expect(opts.dsn).toBe('https://abc123@o1.ingest.de.sentry.io/42');
    expect(opts.release).toBe('momentum@abc1234');
    expect(typeof opts.beforeSend).toBe('function');
  });

  it('beforeSend scrub keeps dropping token query params (guard unchanged)', async () => {
    const { scrubEvent } = await loadSentry('scrub');
    const event = {
      request: { url: 'https://app.example/#/auth?token=secret123&x=1' },
    } as Parameters<typeof scrubEvent>[0];
    const scrubbed = scrubEvent(event, { originalException: null });
    expect(scrubbed?.request?.url).not.toContain('secret123');
  });
});
