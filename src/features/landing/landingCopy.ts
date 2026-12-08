// ============================================================================
// G2 landing copy — ALL user-facing text in ONE file (D-047/D-093 contract).
// ============================================================================
// This is a DRAFT for the owner to edit: marketing wording lives nowhere else.
// Plan numbers interpolate from src/lib/planLimits.ts — the same constants the
// server enforces (never hardcode plan numbers; D-081). Arabic uses Arabic-
// Indic digits consistently (toArDigits helper) — no mixed numeral systems.
//
// i18n contract: en + ar objects have IDENTICAL key trees; Arabic ships with
// dir=rtl (the page sets it while mounted). Product screenshots referenced
// by key live in public/landing/.
// ============================================================================

import { PLAN_LIMITS } from '@/lib/planLimits';

const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const toAr = (n: number | string): string =>
  String(n).replace(/\d/g, (d) => AR_DIGITS[Number(d)]).replace(/,/g, '٬');

const FREE_PROJECTS = PLAN_LIMITS.free.project_generation;
const FREE_DESCRIPTIONS = PLAN_LIMITS.free.description_generation;
const PREMIUM_PROJECTS = PLAN_LIMITS.premium.project_generation;
const PREMIUM_DESCRIPTIONS = PLAN_LIMITS.premium.description_generation;
const FREE_PROJECTS_AR = toAr(FREE_PROJECTS);
const FREE_DESCRIPTIONS_AR = toAr(FREE_DESCRIPTIONS);
const PREMIUM_PROJECTS_AR = toAr(PREMIUM_PROJECTS);
const PREMIUM_DESCRIPTIONS_AR = toAr(PREMIUM_DESCRIPTIONS.toLocaleString('en-US'));

export type LandingLang = 'en' | 'ar';

/** Arabic-Indic digit converter (exported for the contract test). */
export const toArDigits = toAr;

export const LANDING_COPY = {
  en: {
    meta: {
      title: 'Momentum — Accountability, together',
      description:
        'Build momentum with a friend. Create projects, share tasks, keep streaks alive — Momentum is the accountability app that makes goals a two-person sport.',
    },
    nav: {
      brand: 'Momentum',
      signIn: 'Sign in',
    },
    hero: {
      headline: 'Goals stick better with a witness',
      promise:
        'Momentum pairs you with a friend who co-owns your projects, sees your streaks, and nudges you when you slip. Free to start.',
      cta: 'Get started — it\'s free',
      secondaryCta: 'See how it works',
      screenshotAlt: 'The Momentum app showing a shared project with tasks',
    },
    benefits: {
      title: 'Why pairs beat willpower',
      items: [
        {
          title: 'A friend in every project',
          body: 'Invite someone who cares. They see your tasks, you see theirs — silent accountability that works better than any reminder app.',
        },
        {
          title: 'Streaks worth protecting',
          body: 'Every completed task feeds a shared streak. Miss a day and your partner notices before your excuse does.',
        },
        {
          title: 'AI does the busywork',
          body: `Describe a goal in one line and Momentum turns it into a project with tasks. Free plan includes ${FREE_PROJECTS} AI projects and ${FREE_DESCRIPTIONS} task descriptions every month.`,
        },
      ],
    },
    how: {
      title: 'How it works',
      steps: [
        { title: 'Create a project', body: 'Start from scratch or let AI draft it from one sentence.' },
        { title: 'Invite your partner', body: 'Add them by their handle or email. They join as a participant and the project is now co-owned.' },
        { title: 'Keep the streak alive', body: 'Check tasks off, watch the streak grow, and don\'t be the one who breaks it.' },
      ],
    },
    pricing: {
      title: 'Simple pricing',
      freeLabel: 'Free',
      freeNumbers: `${FREE_PROJECTS} + ${FREE_DESCRIPTIONS}`,
      freeItem: `AI projects + task descriptions per month`,
      premiumLabel: 'Premium',
      premiumNumbers: `${PREMIUM_PROJECTS} + ${PREMIUM_DESCRIPTIONS.toLocaleString('en-US')}`,
      premiumItem: `AI projects + task descriptions per month`,
      note: 'No card needed. Sign in and upgrade from the app whenever you outgrow Free.',
    },
    finalCta: {
      headline: 'Ready to build momentum?',
      cta: 'Create your free account',
    },
    footer: {
      privacy: 'Privacy',
      terms: 'Terms',
      rights: 'Momentum. Build things that matter, together.',
    },
  },
  ar: {
    meta: {
      title: 'مومنتم — التزام، معًا',
      description:
        'ابنِ زخمك مع صديق. أنشئ مشاريع، شارك المهام، حافظ على سلسلة إنجازك — مومنتم تطبيق الالتزام الذي يجعل الأهداف رياضةً لشخصين.',
    },
    nav: {
      brand: 'مومنتم',
      signIn: 'تسجيل الدخول',
    },
    hero: {
      headline: 'الأهداف تصمد أطول مع شاهد',
      promise:
        'مومنتم يربطك بصديق يشاركك ملكية مشاريعك، ويرى سلسلة إنجازك، وينبّهك عندما تتأخر. ابدأ مجانًا.',
      cta: 'ابدأ مجانًا',
      secondaryCta: 'كيف يعمل',
      screenshotAlt: 'تطبيق مومنتم يعرض مشروعًا مشتركًا مع المهام',
    },
    benefits: {
      title: 'لماذا الشريك أقوى من الإرادة وحدها',
      items: [
        {
          title: 'صديق في كل مشروع',
          body: 'ادعُ شخصًا يهتم. يرى مهامك وترى أنت مهامه — التزام صامت يعمل أفضل من أي تذكيرات.',
        },
        {
          title: 'سلسلة تستحق الحماية',
          body: 'كل مهمة مكتملة تُغذّي سلسلة مشتركة. لو تأخرت يومًا، سينتبه شريكك قبل أن تجد عذرًا.',
        },
        {
          title: 'الذكاء الاصطناعي يتكفل بالروتين',
          body: `اكتب هدفك في سطر واحد وسيحوّله مومنتم إلى مشروع بمهامه. الخطة المجانية تشمل ${FREE_PROJECTS_AR} مشاريع بالذكاء الاصطناعي و${FREE_DESCRIPTIONS_AR} وصفًا للمهام كل شهر.`,
        },
      ],
    },
    how: {
      title: 'كيف يعمل',
      steps: [
        { title: 'أنشئ مشروعًا', body: 'ابدأ من الصفر أو دع الذكاء الاصطناعي يصيغه من جملة واحدة.' },
        { title: 'ادعُ شريكك', body: 'أضفه باسم المستخدم أو بريده الإلكتروني. ينضم كمشارك ويصبح المشروع ملكًا مشتركًا.' },
        { title: 'حافظ على السلسلة', body: 'أنجز مهامك وشاهد السلسلة تنمو — ولا تكن من يكسرها.' },
      ],
    },
    pricing: {
      title: 'أسعار بسيطة',
      freeLabel: 'مجاني',
      freeNumbers: `${FREE_PROJECTS_AR} + ${FREE_DESCRIPTIONS_AR}`,
      freeItem: 'مشاريع ذكاء اصطناعي + وصفًا للمهام شهريًا',
      premiumLabel: 'بريميوم',
      premiumNumbers: `${PREMIUM_PROJECTS_AR} + ${PREMIUM_DESCRIPTIONS_AR}`,
      premiumItem: 'مشروع ذكاء اصطناعي + وصفًا للمهام شهريًا',
      note: 'لا حاجة لبطاقة. سجّل دخولك وحدّث خطتك من داخل التطبيق عندما تتجاوز حدود المجاني.',
    },
    finalCta: {
      headline: 'جاهز تبني زخمك؟',
      cta: 'أنشئ حسابك المجاني',
    },
    footer: {
      privacy: 'الخصوصية',
      terms: 'الشروط',
      rights: 'مومنتم. ابنِ أشياء تهمك، مع من يهمك.',
    },
  },
} as const;

export type LandingCopy = typeof LANDING_COPY.en;

