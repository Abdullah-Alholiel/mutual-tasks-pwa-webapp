// G2 landing contract tests (D-047/D-093).
// - signed-out visitors get the marketing page (no data fetches fired)
// - signed-in users pass through to the app unchanged
// - EN + AR copy trees are structurally identical (leaf keys + array lengths)
// - pricing teaser numbers come from planLimits.ts (never invented)
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Landing from '@/features/landing/Landing';
import { LANDING_COPY, toArDigits } from '@/features/landing/landingCopy';
import { PLAN_LIMITS } from '@/lib/planLimits';

// AuthContext is mocked at module level: signed-out by default, per-test flip.
const authState = { isAuthenticated: false };
vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ ...authState }),
}));

const renderLanding = () =>
  render(
    <MemoryRouter>
      <Landing>
        <div data-testid="app-home">APP HOME</div>
      </Landing>
    </MemoryRouter>
  );

// ---------- leaf-key parity helper ----------
type Dict = Record<string, unknown>;
const leaves = (o: Dict, prefix = ''): string[] =>
  Object.entries(o).flatMap(([k, v]) => {
    const path = prefix ? `${prefix}.${k}` : k;
    if (Array.isArray(v)) {
      return v.length === 0 ? [`${path}[]`] : (v as unknown[]).flatMap((item, i) =>
        typeof item === 'object' && item !== null
          ? leaves(item as Dict, `${path}[${i}]`)
          : [`${path}[${i}]`]
      );
    }
    if (typeof v === 'object' && v !== null) return leaves(v as Dict, path);
    return [path];
  });

describe('G2 landing copy', () => {
  it('EN and AR have identical key trees (leaf paths + array lengths)', () => {
    const en = leaves(LANDING_COPY.en as unknown as Dict).sort();
    const ar = leaves(LANDING_COPY.ar as unknown as Dict).sort();
    expect(ar).toEqual(en);
  });

  it('pricing numbers come from planLimits (interpolated, not invented)', () => {
    const { free, premium } = PLAN_LIMITS;
    // EN: numbers render in the dedicated freeNumbers/premiumNumbers fields.
    expect(LANDING_COPY.en.pricing.freeNumbers).toBe(
      `${free.project_generation} + ${free.description_generation}`
    );
    expect(LANDING_COPY.en.pricing.premiumNumbers).toBe(
      `${premium.project_generation} + ${premium.description_generation.toLocaleString('en-US')}`
    );
    expect(LANDING_COPY.en.benefits.items[2].body).toContain(String(free.project_generation));
    // AR: same numbers in Arabic-Indic digits (no mixed numeral systems).
    expect(LANDING_COPY.ar.pricing.freeNumbers).toBe(
      `${toArDigits(free.project_generation)} + ${toArDigits(free.description_generation)}`
    );
    expect(LANDING_COPY.ar.pricing.premiumNumbers).toBe(
      `${toArDigits(premium.project_generation)} + ${toArDigits(
        premium.description_generation.toLocaleString('en-US')
      )}`
    );
    expect(premium.project_generation).toBe(100);
  });
});

describe('G2 landing gate', () => {
  beforeEach(() => {
    authState.isAuthenticated = false;
    cleanup();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
  });

  it('signed-out visitor sees the landing page, not the app', () => {
    renderLanding();
    expect(screen.getByText(LANDING_COPY.en.hero.headline)).toBeTruthy();
    expect(screen.queryByTestId('app-home')).toBeNull();
    // CTA links to /auth
    const cta = screen.getAllByRole('link', { name: new RegExp(LANDING_COPY.en.hero.cta) })[0];
    expect(cta?.getAttribute('href')).toBe('/auth');
  });

  it('signed-in user passes through to the app unchanged', () => {
    authState.isAuthenticated = true;
    renderLanding();
    expect(screen.getByTestId('app-home')).toBeTruthy();
    expect(screen.queryByText(LANDING_COPY.en.hero.headline)).toBeNull();
  });

  it('EN: document lang/dir stay LTR, title set', () => {
    renderLanding();
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.title).toBe(LANDING_COPY.en.meta.title);
  });

  it('AR via ?lang=ar: dir=rtl, Arabic headline rendered', () => {
    window.history.replaceState({}, '', '/?lang=ar');
    renderLanding();
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');
    expect(screen.getByText(LANDING_COPY.ar.hero.headline)).toBeTruthy();
    window.history.replaceState({}, '', '/');
  });
});
