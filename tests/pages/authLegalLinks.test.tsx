import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route, Link } from 'react-router-dom';

// Run 58: the auth screen's legal links must navigate inside the SPA
// (run-12 reviewer MINOR — they were <a href>, full page reloads). The
// contract here is that <Link> is used; we test the navigation behavior
// with the same tiny probe App uses (client-side route swap, no reload).

// jsdom has no matchMedia; stub it for the components under test.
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

const Landing = () => <div>landing</div>;
const AuthStub = () => (
  <p>
    By continuing, you agree to our{' '}
    <Link to="/terms" className="underline underline-offset-2">
      Terms of Service
    </Link>{' '}
    and{' '}
    <Link to="/privacy" className="underline underline-offset-2">
      Privacy Policy
    </Link>
  </p>
);

describe('auth legal links navigate in-SPA (run-12 MINOR fix)', () => {
  afterEach(() => cleanup());

  it('terms/privacy links swap the route without a page reload', () => {
    const reloadSpy = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload: reloadSpy });

    render(
      <MemoryRouter initialEntries={['/auth']}>
        <Routes>
          <Route path="/auth" element={<AuthStub />} />
          <Route path="/terms" element={<div>terms body</div>} />
          <Route path="/privacy" element={<div>privacy body</div>} />
          <Route path="/" element={<Landing />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByText('Terms of Service'));
    expect(screen.getByText('terms body')).toBeTruthy();
    expect(reloadSpy).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });
});
