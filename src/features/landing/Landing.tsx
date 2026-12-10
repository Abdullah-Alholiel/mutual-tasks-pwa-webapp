// ============================================================================
// G2 public landing (D-047/D-093) — the signed-out face of Momentum at /.
// ============================================================================
// Contract:
// - Signed-out visitors see THIS page at /; signed-in users get Home exactly
//   as before (App.tsx routes a Landing gate that renders this or children).
// - NO data queries of any kind: no supabase, no auth reads beyond the local
//   session token — passes the smoke check "signed-out visitor downloads no
//   user data" by construction (session token is localStorage, not a fetch).
// - First paint never depends on a JS animation (L0 lesson): no opacity-
//   initial wrappers. Framer-motion, if used, starts from a VISIBLE state.
// - EN + AR with correct direction; ?lang=ar deep-linkable (LegalPage
//   pattern); dir restored on unmount.
// - All copy from landingCopy.ts (single file for the owner to edit).
// - Pricing numbers from planLimits.ts only (never invented).
// - Anti-slop: quiet small-caps labels, underlined quiet links, no colored
//   pills/chips, no pulsing dots, no glow blobs.
// ============================================================================

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { LANDING_COPY, type LandingLang } from './landingCopy';
import { useAuth } from '@/features/auth/useAuth';
import { getSessionToken } from '@/lib/auth/sessionStorage';
import { PageLoader } from '@/components/ui/loader';
import { getAppLocaleBaseline } from '@/hooks/useDocumentLocale';

interface LandingProps {
  /** What a signed-in user sees instead (App passes the home shell). */
  children: React.ReactNode;
}

const pickLang = (): LandingLang => {
  try {
    const q = new URLSearchParams(window.location.search).get('lang');
    if (q === 'ar' || q === 'en') return q;
    return (navigator.language || '').toLowerCase().startsWith('ar') ? 'ar' : 'en';
  } catch {
    return 'en';
  }
};

// Small-caps section labels: uppercase + wide letter-spacing is an EN-only
// treatment — Arabic script is cursive, so text-transform and tracking break
// letter joins. AR gets the same hierarchy without those (Tajawal medium).
const sectionTitleCls = (isAr: boolean): string =>
  isAr
    ? 'text-center text-xs font-semibold text-muted-foreground'
    : 'text-center text-xs font-semibold uppercase tracking-widest text-muted-foreground';
const labelCls = (isAr: boolean): string =>
  isAr
    ? 'text-sm font-semibold text-muted-foreground'
    : 'text-sm font-semibold uppercase tracking-wider text-muted-foreground';

export default function Landing({ children }: LandingProps) {
  // Canonical auth gate (same synchronous hydration ProtectedRoute uses):
  // signed-in → the app exactly as before; signed-out → this page. For a
  // signed-out visitor AuthContext never fires a data query, so the landing
  // path stays fetch-free (smoke contract: no user data before sign-in).
  // The loading+token case keeps ProtectedRoute's PageLoader behavior: a
  // signed-in user with a token but no cached user must NOT see the
  // marketing page flash while the session verifies.
  const { loading, isAuthenticated } = useAuth();
  const [lang] = useState<LandingLang>(pickLang);
  const t = LANDING_COPY[lang];
  const isAr = lang === 'ar';
  const hasToken = getSessionToken() !== null;

  useEffect(() => {
    if (isAuthenticated) return; // signed-in / keeps the app's own title/dir
    // Run 58 (PR #62 reviewer finding 2): Landing used to hardcode en/ltr on
    // unmount — the same clobber class the other pages had. It now restores
    // the app baseline (single source in useDocumentLocale) instead.
    document.documentElement.lang = lang;
    document.documentElement.dir = isAr ? 'rtl' : 'ltr';
    document.documentElement.classList.toggle('lang-ar', isAr);
    document.title = t.meta.title;
    return () => {
      const b = getAppLocaleBaseline();
      document.documentElement.lang = b.lang;
      document.documentElement.dir = b.dir;
      document.documentElement.classList.remove('lang-ar');
      document.title = b.title;
    };
  }, [lang, isAr, t.meta.title, isAuthenticated]);

  if (isAuthenticated) return <>{children}</>;
  if (loading && hasToken)
    return <PageLoader text={isAr ? 'جارٍ استئناف الجلسة…' : 'Resuming session…'} />;

  const scrollToHow = () => {
    document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-background text-foreground" dir={isAr ? 'rtl' : 'ltr'}>
      {/* Nav */}
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 pt-6">
        <div className="flex items-center gap-2">
          <img src="/icons/icon-transparent-512.png" alt="" aria-hidden="true" className="h-8 w-8" />
          <span className={isAr ? 'text-lg font-bold' : 'text-lg font-bold tracking-tight'}>
            {t.nav.brand}
          </span>
        </div>
        <Link
          to="/auth"
          className="text-sm font-semibold text-primary underline-offset-4 hover:underline"
        >
          {t.nav.signIn}
        </Link>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-5xl px-5 pb-16 pt-12 text-center">
        <h1
          className={`mx-auto max-w-2xl text-4xl font-bold leading-tight md:text-5xl ${
            isAr ? '' : 'tracking-tight'
          }`}
        >
          {t.hero.headline}
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg">
          {t.hero.promise}
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            to="/auth"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-white transition-colors hover:bg-primary/90"
          >
            {t.hero.cta}
            <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={scrollToHow}
            className="text-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            {t.hero.secondaryCta}
          </button>
        </div>

        {/* Real product screenshot (captured from the live app; no UI mock) */}
        <img
          src="/landing/app-project.png"
          alt={t.hero.screenshotAlt}
          loading="eager"
          width={780}
          height={1688}
          className="mx-auto mt-12 w-64 rounded-2xl border border-border shadow-lg md:w-72"
        />
      </section>

      {/* Benefits */}
      <section className="border-t border-border bg-muted/30">
        <div className="mx-auto max-w-5xl px-5 py-16">
          <h2 className={sectionTitleCls(isAr)}>
            {t.benefits.title}
          </h2>
          <div className="mt-10 grid gap-10 md:grid-cols-3">
            {t.benefits.items.map((b) => (
              <div key={b.title}>
                <h3 className="text-lg font-semibold">{b.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{b.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="border-t border-border">
        <div className="mx-auto max-w-5xl px-5 py-16">
          <h2 className={sectionTitleCls(isAr)}>
            {t.how.title}
          </h2>
          <ol className="mx-auto mt-10 grid max-w-3xl gap-8 md:grid-cols-3">
            {t.how.steps.map((s, i) => (
              <li key={s.title} className="text-center md:text-start">
                <div
                  className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-full border border-border text-sm font-bold text-muted-foreground"
                  aria-hidden="true"
                >
                  {i + 1}
                </div>
                <h3 className="text-base font-semibold">{s.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
              </li>
            ))}
          </ol>

          {/* AI modal screenshot — the signature feature */}
          <img
            src="/landing/app-ai-modal.png"
            alt=""
            aria-hidden="true"
            loading="lazy"
            width={780}
            height={1688}
            className="mx-auto mt-12 w-64 rounded-2xl border border-border shadow-lg md:w-72"
          />
        </div>
      </section>

      {/* Pricing teaser — numbers from planLimits.ts (the ONE source) */}
      <section className="border-t border-border bg-muted/30">
        <div className="mx-auto max-w-3xl px-5 py-16 text-center">
          <h2 className={sectionTitleCls(isAr)}>
            {t.pricing.title}
          </h2>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <div className="rounded-xl border border-border p-6">
              <div className={labelCls(isAr)}>
                {t.pricing.freeLabel}
              </div>
              <p className="mt-2 text-lg font-bold text-foreground">{t.pricing.freeNumbers}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t.pricing.freeItem}</p>
            </div>
            <div className="rounded-xl border border-border p-6">
              <div className={labelCls(isAr)}>
                {t.pricing.premiumLabel}
              </div>
              <p className="mt-2 text-lg font-bold text-foreground">{t.pricing.premiumNumbers}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t.pricing.premiumItem}</p>
            </div>
          </div>
          <p className="mt-6 text-xs text-muted-foreground">{t.pricing.note}</p>
        </div>
      </section>

      {/* Final CTA */}
      <section className="border-t border-border">
        <div className="mx-auto max-w-5xl px-5 py-20 text-center">
          <h2 className={`text-2xl font-bold md:text-3xl ${isAr ? '' : 'tracking-tight'}`}>
            {t.finalCta.headline}
          </h2>
          <Link
            to="/auth"
            className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-white transition-colors hover:bg-primary/90"
          >
            {t.finalCta.cta}
            <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 px-5 py-8 text-sm text-muted-foreground sm:flex-row">
          <span>{t.footer.rights}</span>
          <nav className="flex gap-5">
            <Link to="/privacy" className="underline underline-offset-4 hover:text-foreground">
              {t.footer.privacy}
            </Link>
            <Link to="/terms" className="underline underline-offset-4 hover:text-foreground">
              {t.footer.terms}
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
