import { describe, it, expect } from 'vitest';
import { LEGAL_DOCS, SUPPORT_EMAIL, type Lang } from '@/features/pages/legalContent';

// D-056 contract: the lawyer draft must carry the REAL support address, name
// the service processors, and never call the address a placeholder. EN and AR
// must stay structurally identical.

const LANGS: Lang[] = ['en', 'ar'];

describe('legal content (D-056)', () => {
  it('uses the real support inbox, not the placeholder', () => {
    expect(SUPPORT_EMAIL).toBe('momentum.pwa@gmail.com');
    expect(SUPPORT_EMAIL).not.toContain('placeholder');
  });

  it.each(LANGS)('privacy (%s) names the processors and the honest AI-training claim', (lang) => {
    const doc = LEGAL_DOCS.privacy[lang];
    const all = doc.sections.map((s) => `${s.h}\n${s.p}`).join('\n');
    for (const processor of ['Cloudflare', 'OpenRouter', 'Mailjet', 'OneSignal', 'Sentry']) {
      expect(all).toContain(processor);
    }
    // Softened, verified claim: WE do not train on content; provider policies
    // are explicitly NOT claimed as verified.
    expect(all).not.toMatch(/We do not use your content to train AI models\./);
  });

  it.each(LANGS)('privacy (%s) discloses storage location, lookupability, and localStorage', (lang) => {
    const all = LEGAL_DOCS.privacy[lang].sections.map((s) => `${s.h}\n${s.p}`).join('\n');
    if (lang === 'en') {
      expect(all.toLowerCase()).toContain('riyadh');
      expect(all.toLowerCase()).toContain('local storage');
    } else {
      expect(all).toContain('الرياض');
      expect(all).toContain('التخزين المحلي');
    }
  });

  it.each(LANGS)('keeps the DRAFT banner and contact line honest (%s)', (lang) => {
    for (const key of ['privacy', 'terms'] as const) {
      const doc = LEGAL_DOCS[key][lang];
      expect(doc.draftBanner.length).toBeGreaterThan(0);
      expect(doc.contactLine.toLowerCase()).not.toContain('placeholder');
      expect(doc.contactLine).not.toContain('مؤقت');
    }
  });

  it('EN and AR stay structurally identical (leaf-key parity)', () => {
    for (const key of ['privacy', 'terms'] as const) {
      for (const lang of LANGS) {
        const doc = LEGAL_DOCS[key][lang];
        const other: Lang = lang === 'en' ? 'ar' : 'en';
        const mirror = LEGAL_DOCS[key][other];
        expect(doc.sections.length).toBe(mirror.sections.length);
        doc.sections.forEach((s, i) => {
          expect(s.h.length).toBeGreaterThan(0);
          expect(s.p.length).toBeGreaterThan(0);
          expect(mirror.sections[i].p.length).toBeGreaterThan(0);
        });
        expect(Object.keys(doc).sort()).toEqual(Object.keys(mirror).sort());
      }
    }
  });

  // D-108 part 2: the privacy draft states only VERIFIED facts.
  it.each(LANGS)('privacy (%s) says error reporting is switched off, not claimed as live', (lang) => {
    const all = LEGAL_DOCS.privacy[lang].sections.map((s: { h: string; p: string }) => `${s.h}\n${s.p}`).join('\n');
    // Old text claimed reports ARE sent; the new text must say reporting is off.
    expect(all).not.toMatch(/error reports are sent to our error-tracking provider/);
    if (lang === 'en') {
      expect(all.toLowerCase()).toContain('currently switched off');
    } else {
      expect(all).toContain('معطّلة حاليًا');
    }
  });

  it.each(LANGS)('privacy (%s) discloses the export path and backup retention', (lang) => {
    const all = LEGAL_DOCS.privacy[lang].sections.map((s: { h: string; p: string }) => `${s.h}\n${s.p}`).join('\n');
    if (lang === 'en') {
      expect(all.toLowerCase()).toContain('profile screen');
      expect(all.toLowerCase()).toContain('two weeks');
    } else {
      expect(all).toContain('شاشة الملف الشخصي');
      expect(all).toContain('أسبوعين');
    }
  });

  it.each(LANGS)('privacy (%s) no longer names the retired n8n processor', (lang) => {
    const all = LEGAL_DOCS.privacy[lang].sections.map((s: { h: string; p: string }) => `${s.h}\n${s.p}`).join('\n');
    expect(all).not.toContain('n8n');
  });

  // D-150 (run 93): one shared "Last updated" date for privacy and terms, EN + AR.
  it.each(LANGS)('privacy and terms carry the SAME last-updated date (%s)', (lang) => {
    expect(LEGAL_DOCS.privacy[lang].updated).toBe(LEGAL_DOCS.terms[lang].updated);
  });

  // D-150 (run 93): the support address lives in exactly ONE place.
  // Premium.tsx must import SUPPORT_EMAIL, never redeclare the literal.
  it('support address is single-sourced (Premium imports SUPPORT_EMAIL)', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const premiumSrc = fs.readFileSync(
      path.resolve(__dirname, '../../src/features/pages/Premium.tsx'),
      'utf8'
    );
    expect(premiumSrc).toContain('SUPPORT_EMAIL');
    expect(premiumSrc).not.toMatch(/momentum\.pwa@gmail\.com/);
    // The exported constant stays the real inbox.
    expect(SUPPORT_EMAIL).toBe('momentum.pwa@gmail.com');
  });

  // KC-35(b) (run 94, reviewer follow-up on D-150): the shared "Last updated"
  // date must stay FRESH. Equality across privacy/terms/EN/AR is pinned above;
  // here we parse the date out of both the EN and AR strings (Arabic-Indic
  // numerals) and bound it to within 45 days of the machine running the test.
  // A legal page that silently stops being updated after content edits goes red.
  it('last-updated date is fresh (within 45 days) in EN and AR', () => {
    const MONTHS_AR: Record<string, number> = {
      'يناير': 1, 'فبراير': 2, 'مارس': 3, 'أبريل': 4, 'مايو': 5, 'يونيو': 6,
      'يوليو': 7, 'أغسطس': 8, 'سبتمبر': 9, 'أكتوبر': 10, 'نوفمبر': 11, 'ديسمبر': 12,
    };
    const fromArabicIndic = (s: string): string =>
      s.split('').map((ch) => {
        const code = ch.codePointAt(0) ?? 0;
        const zero = 0x0660;
        return code >= zero && code <= zero + 9 ? String(code - zero) : ch;
      }).join('').trim();

    const parseUpdated = (raw: string): Date => {
      const en = raw.match(/(\d{4})-(\d{2})-(\d{2})/);
      if (en) return new Date(Date.UTC(+en[1], +en[2] - 1, +en[3]));
      // AR form: "آخر تحديث: ٢٨ ديسمبر ٢٠٢٦"
      const ar = fromArabicIndic(raw).match(/(\d{1,2})\s+(\S+)\s+(\d{4})/);
      if (ar && MONTHS_AR[ar[2]]) return new Date(Date.UTC(+ar[3], MONTHS_AR[ar[2]] - 1, +ar[1]));
      throw new Error(`unparseable last-updated string: "${raw}"`);
    };

    const now = Date.now();
    const MAX_AGE_MS = 45 * 24 * 60 * 60 * 1000;
    const parsedDates: Date[] = [];
    for (const key of ['privacy', 'terms'] as const) {
      for (const lang of LANGS) {
        const raw = LEGAL_DOCS[key][lang].updated;
        const parsed = parseUpdated(raw); // throws on unparseable = pin against drift
        expect(parsed.getTime(), `${key}/${lang} unparseable: "${raw}"`).toBeGreaterThan(0);
        expect(now - parsed.getTime(), `${key}/${lang} stale: "${raw}"`).toBeLessThanOrEqual(MAX_AGE_MS);
        // Sanity: not in the future (a typo'd year must not sail through).
        expect(parsed.getTime(), `${key}/${lang} in the future: "${raw}"`).toBeLessThanOrEqual(now);
        parsedDates.push(parsed);
      }
    }
    // Reviewer follow-up (run 94): EN and AR must parse to the SAME date —
    // catches a wrong Arabic month name that string equality cannot.
    expect(parsedDates[0].getTime()).toBe(parsedDates[1].getTime());
    expect(parsedDates[2].getTime()).toBe(parsedDates[3].getTime());
  });
});
