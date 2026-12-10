import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import LegalPage from '@/features/pages/LegalPage';

// Run 58 (PR #62): LegalPage owns the document locale through
// useDocumentLocale — while mounted it sets lang/dir/title, on unmount it
// restores the APP BASELINE (captured at module load), never a stale sibling
// value and never a hardcoded en/ltr that clobbers a legitimate AR state.

// jsdom has no matchMedia; LegalPage uses useIsMobile.
vi.stubGlobal(
  'matchMedia',
  vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
);

const DEFAULT_TITLE = 'Momentum - Collaborative Task & Habit Tracker';

const mountAt = (ui: React.ReactNode, initialPath = '/privacy') =>
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/privacy" element={ui} />
        <Route path="/terms" element={ui} />
        <Route path="/other" element={<div>elsewhere</div>} />
      </Routes>
    </MemoryRouter>
  );

describe('LegalPage document locale (run-12 MINOR fix, baseline contract)', () => {
  beforeEach(() => {
    // The baseline is captured at hook-module load; put the document in the
    // app default state BEFORE importing/rendering so the baseline is en/ltr.
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    document.title = DEFAULT_TITLE;
  });

  afterEach(() => {
    cleanup();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    document.title = DEFAULT_TITLE;
  });

  it('sets ar/rtl + page title while mounted with ?lang=ar, restores baseline on unmount', () => {
    window.history.replaceState(null, '', '/privacy?lang=ar');
    mountAt(<LegalPage kind="privacy" />);
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');
    expect(document.title).toContain('Momentum —');
    cleanup();
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.title).toBe(DEFAULT_TITLE);
    window.history.replaceState(null, '', '/privacy');
  });

  it('unmount restores baseline even when a sibling had left ar on the document', () => {
    // Simulate finding 1's end state: the document holds ar/rtl from an
    // outgoing page at the moment LegalPage mounts. Unmount must go back to
    // the baseline (en/ltr), NOT preserve the stale ar.
    document.documentElement.lang = 'ar';
    document.documentElement.dir = 'rtl';
    window.history.replaceState(null, '', '/terms');
    mountAt(<LegalPage kind="terms" />);
    cleanup();
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.title).toBe(DEFAULT_TITLE);
    window.history.replaceState(null, '', '/privacy');
  });
});
