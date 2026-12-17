// ============================================================================
// useDocumentLocale — the ONE owner of document.documentElement lang/dir/title
// ============================================================================
// Run 58 (PR #62 reviewer finding 1+2): every page that sets lang/dir used to
// hardcode its own unmount reset (en/ltr or ltr), so navigating between pages
// clobbered whichever page set AR last, and snapshots of "pre-mount state"
// could capture a sibling page's cleanup timing. Fix: a single hook that
// snapshots the MODULE-LOAD baseline once (the index.html values: lang="en",
// dir="ltr", default title) and restores THAT on unmount. Any page mounted
// with ar gets ar; leaving any page returns to the app baseline, never to a
// stale sibling value.
//
// Usage: const releaseLocale = useDocumentLocale(isAr, title)
// (call once per page component; the hook handles mount/unmount and updates).
// ============================================================================

import { useEffect, useRef } from 'react';

const DEFAULT_TITLE = 'Momentum - Collaborative Task & Habit Tracker';

interface DocumentBaseline {
  lang: string;
  dir: string;
  title: string;
}

/** The app baseline, captured once at module load (index.html state). */
let BASELINE: DocumentBaseline | null = null;

function getBaseline(): DocumentBaseline {
  if (!BASELINE && typeof document !== 'undefined') {
    BASELINE = {
      lang: document.documentElement.lang || 'en',
      dir: document.documentElement.dir || 'ltr',
      title: document.title || DEFAULT_TITLE,
    };
  }
  return BASELINE ?? { lang: 'en', dir: 'ltr', title: DEFAULT_TITLE };
}

/** Read-only access for pages that manage their own effect (Landing). */
export function getAppLocaleBaseline(): DocumentBaseline {
  return { ...getBaseline() };
}

/**
 * Take ownership of the document locale while mounted.
 * @param isAr render this page in Arabic (dir=rtl, lang=ar) or English.
 * @param title document.title while mounted (optional — keeps baseline title).
 */
export function useDocumentLocale(isAr: boolean, title?: string): void {
  // Per-mount guard so nested/StrictMode double-invoke stays idempotent.
  const owns = useRef(false);

  useEffect(() => {
    const baseline = getBaseline();
    owns.current = true;
    document.documentElement.lang = isAr ? 'ar' : 'en';
    document.documentElement.dir = isAr ? 'rtl' : 'ltr';
    if (title) document.title = title;
    return () => {
      if (!owns.current) return;
      owns.current = false;
      document.documentElement.lang = baseline.lang;
      document.documentElement.dir = baseline.dir;
      document.title = baseline.title;
    };
  }, [isAr, title]);
}
