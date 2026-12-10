import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import LegalPage from '@/features/pages/LegalPage';

// Run 58: LegalPage must restore the PRE-MOUNT document state on unmount
// (run-12 reviewer MINOR — the old cleanup hardcoded en/ltr and clobbered
// ar/rtl pages). These tests pin the behavior, not the old constants.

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

describe('LegalPage document-state restore (run-12 MINOR fix)', () => {
  beforeEach(() => {
    document.documentElement.lang = 'ar';
    document.documentElement.dir = 'rtl';
    document.title = 'Momentum — Home';
  });

  afterEach(() => {
    cleanup();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    document.title = 'Momentum - Collaborative Task & Habit Tracker';
  });

  it('restores the pre-mount lang/dir/title after unmount (even when page rendered AR)', () => {
    // Simulate the page opened with ?lang=ar: the component reads
    // window.location.search directly (linkable ?lang= contract), jsdom
    // starts with an empty search so we push the param on.
    window.history.replaceState(null, '', '/privacy?lang=ar');
    // The document held a pre-mount AR state from elsewhere — the old code
    // reset to en/ltr; the fix restores the pre-mount state instead.
    mountAt(<LegalPage kind="privacy" />);
    expect(document.documentElement.dir).toBe('rtl'); // while mounted
    cleanup();
    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.title).toBe('Momentum — Home');
    window.history.replaceState(null, '', '/privacy');
  });

  it('restores pre-mount LTR state after an EN render', () => {
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    document.title = 'Before';
    mountAt(<LegalPage kind="terms" />, '/terms');
    cleanup();
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.title).toBe('Before');
  });
});
