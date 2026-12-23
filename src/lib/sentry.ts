// ============================================================================
// Sentry Error Tracking Configuration
// ============================================================================
// Centralized error tracking for production environments.
// Requires SENTRY_DSN environment variable to be set.
// ============================================================================

import * as Sentry from "@sentry/react";

// D-140 observability slice 1: release = the deployed commit stamped into
// dist/version.json by the vite `define` (D-106/D-130). The global is declared
// in src/core/vite-env.d.ts; that file is only in the app project's include,
// so re-declare here for the tests project — must match the canonical decl.
declare const __MOMENTUM_BUILD_COMMIT__: string | undefined;

const SENTRY_DSN = import.meta.env.VITE_SENTRY_DSN as string | undefined;
const SENTRY_ENVIRONMENT = import.meta.env.MODE as string | undefined;

// PDPL: never ship sign-in tokens or magic-link handoff tokens to a third
// party (D-108 part 2). Session tokens ride the ?token= query on magic-link
// landings; scrub them from every URL Sentry would capture.
type SentryEvent = Parameters<NonNullable<import('@sentry/react').BrowserOptions['beforeSend']>>[0];
type SentryHint = Parameters<NonNullable<import('@sentry/react').BrowserOptions['beforeSend']>>[1];

export const scrubEvent = (event: SentryEvent, hint: SentryHint): SentryEvent | null => {
  // Filter out client-side errors that are not actionable
  if (event.exception) {
    const error = hint.originalException;

    // Ignore network errors in development
    if (error instanceof Error) {
      if (error.message.includes('Network request failed') ||
          error.message.includes('Failed to fetch') ||
          error.message.includes('ChunkLoadError')) {
        return null;
      }
    }
  }

  const scrubUrl = (u: string | undefined): string | undefined => {
    if (!u) return u;
    try {
      const url = new URL(u);
      let changed = false;
      for (const key of [...url.searchParams.keys()]) {
        if (key === 'token' || key === 'handoff_token') {
          url.searchParams.delete(key);
          changed = true;
        }
      }
      // Hash fragments can carry tokens on their own (#/auth?token=... on SPA
      // routes) — always scrub them, not only when a query param matched.
      if (url.hash && /([?&#])(token|handoff_token)=[^&]*/.test(url.hash)) {
        url.hash = url.hash
          .replace(/([?&#])(token|handoff_token)=[^&]*/g, '$1')
          .replace(/[?&]+$/, '');
        changed = true;
      }
      if (!changed) return u;
      let out = url.toString();
      // Belt-and-braces: the regex pass also catches token-shaped strings in
      // schemes URL() parses without query semantics (webpack:// etc.).
      return out.replace(/([?&#])(token|handoff_token)=[^&]*/g, '$1').replace(/[?&]+$/, '');
    } catch {
      return u.replace(/([?&#])(token|handoff_token)=[^&]*/g, '$1').replace(/[?&]+$/, '');
    }
  };
  if (event.request?.url) {
    event.request.url = scrubUrl(event.request.url);
  }
  // The SDK fills query_string separately from url — scrub it too (it is a
  // raw 'a=1&token=X' string, not a full URL).
  if (typeof (event.request as { query_string?: unknown })?.query_string === 'string') {
    const qs = event.request as { query_string: string };
    qs.query_string = qs.query_string
      .replace(/(^|&)(token|handoff_token)=[^&]*/g, '$1')
      .replace(/^&+/, '');
  }
  for (const value of event.exception?.values ?? []) {
    const frames = value.stacktrace?.frames;
    if (frames) {
      for (const frame of frames) frame.filename = scrubUrl(frame.filename);
    }
  }
  for (const breadcrumb of event.breadcrumbs ?? []) {
    if (typeof breadcrumb?.data?.url === 'string') {
      breadcrumb.data.url = scrubUrl(breadcrumb.data.url);
    }
  }

  return event;
};

// Initialize Sentry only in production or if DSN is explicitly provided
export const initializeSentry = () => {
  // Test harness: the scrub behaviour must be testable without a DSN, so the
  // DSN guard is bypassed under vitest (SENTRY_ENVIRONMENT stays non-production
  // there, and the mocked @sentry/react records the beforeSend we assert on).
  if (import.meta.env.MODE === 'test' || import.meta.env.VITEST) {
    Sentry.init({
      dsn: 'https://test-id.ingest.sentry.io/4590001',
      environment: 'test',
      beforeSend: (event, hint) => scrubEvent(event, hint),
    });
    console.log('[Sentry] Initialized in test mode (scrub path only)');
    return;
  }

  if (SENTRY_DSN && SENTRY_ENVIRONMENT === 'production') {
    Sentry.init({
      dsn: SENTRY_DSN,
      environment: SENTRY_ENVIRONMENT,
      // D-140 observability slice 1: release = the deployed commit already
      // stamped into dist/version.json (D-075 define). Undefined when the
      // define is absent — Sentry falls back to no release tag, never a lie.
      release: typeof __MOMENTUM_BUILD_COMMIT__ !== 'undefined'
        ? `momentum@${__MOMENTUM_BUILD_COMMIT__}`
        : undefined,
      tracesSampleRate: 0.1, // Capture 10% of transactions for performance monitoring
      beforeSend: (event, hint) => scrubEvent(event, hint),
    });

    console.log('[Sentry] Initialized successfully');
  } else {
    console.log('[Sentry] Skipping initialization (no DSN or not production)');
  }
};

export const captureException = (error: Error, context?: Record<string, unknown>) => {
  if (SENTRY_DSN) {
    Sentry.captureException(error, {
      contexts: context ? { custom: context } : undefined,
    });
  }
};

export const captureMessage = (message: string, level: Sentry.SeverityLevel = 'info') => {
  if (SENTRY_DSN) {
    Sentry.captureMessage(message, level);
  }
};

// Privacy (PDPL): identity goes to Sentry as the user id ONLY. Email and other
// PII must never reach a third party (worker request D-20261122-08, run 25).
export const setUser = (user: { id: string; email?: string; username?: string }) => {
  if (SENTRY_DSN) {
    // Accept legacy callers that pass email/username, but send id only.
    Sentry.setUser({ id: user.id });
  }
};

export const clearUser = () => {
  if (SENTRY_DSN) {
    Sentry.setUser(null);
  }
};
