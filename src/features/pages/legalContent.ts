// Legal page content (D-025 run 12; D-056 run 20): privacy + terms, EN + AR, DRAFT text.
// Covers only what the app really collects today. Support address = the real
// inbox (momentum.pwa@gmail.com), same one the Premium screen uses.

export const SUPPORT_EMAIL = "momentum.pwa@gmail.com";

export type Lang = "en" | "ar";
export type Section = { h: string; p: string };
export type LegalStrings = {
  title: string;
  subtitle: string;
  updated: string;
  draftBanner: string;
  sections: Section[];
  contactHeading: string;
  contactLine: string;
  footerNote: string;
  backLabel: string;
  langToggle: string;
  draftTag: string;
};

const PRIVACY: Record<Lang, LegalStrings> = {
  en: {
    title: "Privacy Policy",
    subtitle: "How Momentum handles your data",
    updated: "Last updated: 2026-12-25",
    draftBanner: "DRAFT — not lawyer-reviewed. Nothing here creates obligations for you.",
    sections: [
      { h: "What we collect", p: "Momentum stores what you need for shared accountability: your email address and chosen handle; the tasks, projects, and completion records you create; your connections to friends you invite or accept; and a push-notification subscription identifier if you enable notifications. Technical error reporting is currently switched off and no error reports are sent. When it is enabled, Momentum will send technical error reports (error messages, stack traces, app version, and non-identifying device or browser information) to Sentry, a service hosted in the European Union (ingest host *.ingest.sentry.io); error reports are not linked to your task content. If error reporting is enabled, this policy will be updated first. We do not run advertising or analytics trackers." },
      { h: "What we do NOT collect", p: "No advertising identifiers, no analytics or profiling trackers, no location data, and no contacts from your device. We do not sell data." },
      { h: "Where your data is stored", p: "Your account data is stored in an access-controlled database on our own server in Riyadh, Saudi Arabia. The app itself is served through Cloudflare Pages. In your browser, Momentum keeps your signed-in session token and an offline cache of app data in the browser's local storage on your device; signing out clears the session, and clearing your browser's site data clears the cache." },
      { h: "Other users can find you", p: "Momentum works through friends inviting each other. If you sign in, other signed-in users can look up your profile by your handle, to send you an invitation. Your email address is never shown to or searchable by other users." },
      { h: "How your data is used", p: "Your data is used only to run the service for you: showing your tasks and projects, keeping shared projects in sync between you and your friends, delivering sign-in links by email, delivering push notifications you asked for, and diagnosing technical problems." },
      { h: "Email and push messages", p: "We send transactional emails (sign-in links) and push notifications only for features you enabled. A push subscription can be turned off in your browser or in the app; sign-in emails are sent only when you request a link." },
      { h: "AI features", p: "When you use an AI assist feature (for example, generating a project plan or a task description), the text you provide leaves our servers and is sent to an AI provider only to produce that result, then returned to you. Requests are limited per user per calendar month: free accounts get 3 project generations and 20 description generations each month; premium accounts get higher limits. Momentum does not use your content to train AI models — the app's code does not send your data to any training service. The AI providers process your prompts under their own terms and policies, which we cannot verify for every model — see Service providers below." },
      { h: "Service providers (processors)", p: "We run the service with the help of these providers, each handling only what its job requires: Cloudflare (app hosting and Pages functions; Cloudflare Workers AI for AI features), OpenRouter (backup AI provider when the primary is unavailable), Mailjet (transactional sign-in emails), OneSignal (push notification delivery), and Sentry (technical error reporting — currently switched off; when enabled, error reports go to Sentry's European Union ingest service, see What we collect above)." },
      { h: "Data retention and deletion", p: "Your data is kept while your account is active. You can delete tasks and projects yourself at any time. You can download your own data from the app's profile screen (an export of your rows only), and account deletion is performed by the operator on request: contact the support address below and shared content you created is kept only in a form no longer tied to you. Backups of the database are encrypted and roll off after about two weeks." },
      { h: "Security", p: "Data is stored in an access-controlled database, and connections are encrypted in transit. No system is perfectly secure, so please avoid storing highly sensitive information in tasks." },
    ],
    contactHeading: "Contact",
    contactLine: "Support:",
    footerNote: "This is a DRAFT document, not lawyer-reviewed.",
    backLabel: "Back",
    langToggle: "العربية",
    draftTag: "DRAFT",
  },
  ar: {
    title: "سياسة الخصوصية",
    subtitle: "كيف يتعامل «مومنتم» مع بياناتك",
    updated: "آخر تحديث: ٢٥ ديسمبر ٢٠٢٦",
    draftBanner: "مسودة — لم يراجعها محامٍ. لا يُنشئ أي نص هنا التزامات عليك.",
    sections: [
      { h: "ما نجمعه", p: "يخزّن «مومنتم» ما يلزم للمسؤولية المشتركة: بريدك الإلكتروني واسم المستخدم الذي تختاره؛ المهام والمشاريع وسجلات الإنجاز التي تنشئها؛ ارتباطاتك بالأصدقاء الذين تدعوهم أو تقبل دعوتهم؛ ومعرّف اشتراك الإشعارات إذا فعّلت الإشعارات. تقارير الأخطاء التقنية معطّلة حاليًا ولا تُرسل أي تقارير أخطاء. وعند تفعيلها، سيُرسل «مومنتم» تقارير أخطاء تقنية (رسائل الخطأ، آثار التتبع، إصدار التطبيق، ومعلومات غير معرِّفة عن الجهاز أو المتصفح) إلى Sentry، وهي خدمة مُستضافة في الاتحاد الأوروبي (عنوان الاستقبال *.ingest.sentry.io)؛ ولا ترتبط تقارير الأخطاء بمحتوى مهامك. وإذا تم تفعيل تقارير الأخطاء، ستُحدَّث هذه السياسة أولًا. لا نُشغّل إعلانات أو أدوات تتبع تحليلية." },
      { h: "ما لا نجمعه", p: "لا نجمع معرّفات إعلانية أو أدوات تحليل أو تتبع للملفات الشخصية أو بيانات الموقع الجغرافي أو جهات اتصال جهازك. لا نبيع البيانات." },
      { h: "أين تُخزَّن بياناتك", p: "تُخزَّن بيانات حسابك في قاعدة بيانات محكومة بالصلاحيات على خادمنا الخاص في الرياض، السعودية. ويُقدَّم التطبيق نفسه عبر Cloudflare Pages. في متصفحك، يحفظ «مومنتم» رمز جلستك وذاكرة تخزين مؤقت للبيانات للاستخدام دون اتصال في التخزين المحلي للمتصفح على جهازك؛ وتسجيل الخروج يمحو الجلسة، ومسح بيانات الموقع من المتصفح يمحو الذاكرة المؤقتة." },
      { h: "يمكن للمستخدمين الآخرين العثور عليك", p: "يعمل «مومنتم» من خلال دعوة الأصدقاء بعضهم بعضًا. إذا سجّلت الدخول، يمكن للمستخدمين الآخرين المسجّلين العثور على ملفك باسم المستخدم، لإرسال دعوة إليك. عنوان بريدك الإلكتروني لا يُعرَض أبدًا للمستخدمين الآخرين ولا يمكن البحث به عنك." },
      { h: "كيف تُستخدم بياناتك", p: "تُستخدم بياناتك لتشغيل الخدمة لك فقط: عرض مهامك ومشاريعك، ومزامنة المشاريع المشتركة بينك وبين أصدقائك، وإرسال روابط الدخول بالبريد، وتسليم الإشعارات التي طلبتها، وتشخيص الأعطال التقنية." },
      { h: "البريد والإشعارات", p: "نرسل رسائل بريد ضرورية (روابط الدخول) وإشعارات فورية فقط للميزات التي فعّلتها. يمكنك إيقاف اشتراك الإشعارات من متصفحك أو من التطبيق؛ ولا تُرسل رسائل الدخول إلا عند طلبك رابطًا." },
      { h: "ميزات الذكاء الاصطناعي", p: "عند استخدام ميزة ذكاء اصطناعي (مثل توليد خطة مشروع أو وصف مهمة)، يُرسَل النص الذي تقدمه من خوادمنا إلى مزوّد ذكاء اصطناعي فقط لإنتاج تلك النتيجة، ثم يُعاد إليك. الطلبات محدودة لكل مستخدم شهريًا: الحسابات المجانية تحصل على 3 توليدات مشاريع و20 توليد وصف شهريًا، والحسابات المميزة تحصل على حدود أعلى. لا يستخدم «مومنتم» محتواك لتدريب نماذج الذكاء الاصطناعي — فكود التطبيق لا يرسل بياناتك إلى أي خدمة تدريب. يعالج مزوّدو الذكاء الاصطناعي طلباتك وفق شروطهم وسياساتهم الخاصة التي لا يمكننا التحقق منها لكل نموذج — انظر «مزوّدو الخدمة» أدناه." },
      { h: "مزوّدو الخدمة (المعالجون)", p: "نشغّل الخدمة بمساعدة هؤلاء المزوّدين، ويتولى كل منهم ما يتطلبه دوره فقط: Cloudflare (استضافة التطبيق ودوال Pages، وCloudflare Workers AI لميزات الذكاء الاصطناعي)، وOpenRouter (مزوّد ذكاء اصطناعي احتياطي عند تعذر الأساسي)، وMailjet (رسائل الدخول عبر البريد الإلكتروني)، وOneSignal (تسليم الإشعارات الفورية)، وSentry (تقارير الأخطاء التقنية — معطّلة حاليًا؛ عند التفعيل تُرسَل تقارير الأخطاء إلى خدمة Sentry المُستضافة في الاتحاد الأوروبي، انظر «ما نجمعه» أعلاه)." },
      { h: "الاحتفاظ بالبيانات وحذفها", p: "تبقى بياناتك محفوظة أثناء نشاط حسابك. يمكنك حذف المهام والمشاريع بنفسك في أي وقت. ويمكنك تنزيل بياناتك الخاصة من شاشة الملف الشخصي في التطبيق (تصدير لسجلاتك أنت فقط)، أما حذف الحساب فيجريه المشغّل عند الطلب: راسلنا على عنوان الدعم أدناه، ويُحتفظ بالمحتوى المشترك الذي أنشأته فقط بصيغة لم تعد مرتبطة بك. نسخ قاعدة البيانات الاحتياطية مشفّرة وتُحذف تلقائيًا بعد نحو أسبوعين." },
      { h: "الأمان", p: "تُخزّن البيانات في قاعدة بيانات محكومة بالصلاحيات، ويُمشّف الاتصال أثناء النقل. لا يوجد نظام آمن تمامًا، لذا نرجو ألا تخزّن معلومات شديدة الحساسية داخل المهام." },
    ],
    contactHeading: "التواصل",
    contactLine: "الدعم:",
    footerNote: "هذه الوثيقة مسودة ولم يراجعها محامٍ.",
    backLabel: "رجوع",
    langToggle: "English",
    draftTag: "مسودة",
  },
};

const TERMS: Record<Lang, LegalStrings> = {
  en: {
    title: "Terms of Service",
    subtitle: "The rules for using Momentum",
    updated: "Last updated: 2026-12-24",
    draftBanner: "DRAFT — not lawyer-reviewed. Nothing here creates obligations for you.",
    sections: [
      { h: "The service", p: "Momentum is a collaborative task and habit tracker: friends co-own tasks, keep streaks, and hold each other accountable. The service is provided as is, in draft-launch state, and may change or pause while it is being finished." },
      { h: "Your account", p: "You sign in with a magic link to your email — there is no password. You are responsible for access to your inbox and for the content you create. One handle per person; do not impersonate others." },
      { h: "Acceptable use", p: "Do not use Momentum to harass anyone, to share unlawful content, to spam invitations, or to break the service for others. Shared projects are visible to the friends you invite — invite only people you trust." },
      { h: "Shared content", p: "Tasks and projects you share are visible to the friends in that project. You keep responsibility for what you share; deleting content removes it for everyone in the project." },
      { h: "AI features", p: "AI assist (project and description generation) is optional and limited per user per calendar month. AI output can be wrong — review it before relying on it. AI features may pause when monthly limits are reached. The AI providers involved and what they receive are listed in the Privacy Policy." },
      { h: "Availability and limits", p: "The service may have downtime, changing features, and monthly AI limits. Premium features, when introduced, will show their terms before any purchase." },
      { h: "Ending the service relationship", p: "You can stop using Momentum at any time and request deletion of your data via the support address. We may suspend accounts that break these rules." },
    ],
    contactHeading: "Contact",
    contactLine: "Support:",
    footerNote: "This is a DRAFT document, not lawyer-reviewed.",
    backLabel: "Back",
    langToggle: "العربية",
    draftTag: "DRAFT",
  },
  ar: {
    title: "شروط الاستخدام",
    subtitle: "قواعد استخدام «مومنتم»",
    updated: "آخر تحديث: ٢٤ ديسمبر ٢٠٢٦",
    draftBanner: "مسودة — لم يراجعها محامٍ. لا يُنشئ أي نص هنا التزامات عليك.",
    sections: [
      { h: "الخدمة", p: "«مومنتم» متتبع مهام وعادات تعاوني: يتقاسم الأصدقاء ملكية المهام، ويحافظون على سلاسل الإنجاز، ويحاسب بعضهم بعضًا. تُقدَّم الخدمة كما هي في حالة الإطلاق التجريبي، وقد تتغير أو تتوقف أثناء إكمالها." },
      { h: "حسابك", p: "تدخل برابط سحري يُرسل إلى بريدك الإلكتروني — لا توجد كلمة مرور. أنت مسؤول عن الوصول إلى بريدك وعن المحتوى الذي تنشئه. اسم مستخدم واحد لكل شخص؛ ولا تنتحل هوية الآخرين." },
      { h: "الاستخدام المقبول", p: "لا تستخدم «مومنتم» لمضايقة أحد أو نشر محتوى غير قانوني أو إغراق الآخرين بالدعوات أو تعطيل الخدمة. المشاريع المشتركة يراها الأصدقاء الذين تدعوهم — ادعُ من تثق بهم فقط." },
      { h: "المحتوى المشترك", p: "المهام والمشاريع التي تشاركها يراها الأصدقاء في ذلك المشروع. تبقى مسؤولًا عما تشاركه؛ وحذف المحتوى يحذفه للجميع في المشروع." },
      { h: "ميزات الذكاء الاصطناعي", p: "المساعدة بالذكاء الاصطناعي (توليد المشاريع والأوصاف) اختيارية ومحدودة لكل مستخدم شهريًا. قد يكون ناتج الذكاء الاصطناعي خاطئًا — راجعه قبل الاعتماد عليه. قد تتوقف الميزات عند بلوغ الحد الشهري. مزوّدو الذكاء الاصطناعي وما يتلقونه مذكورون في سياسة الخصوصية." },
      { h: "التوفر والحدود", p: "قد تتوقف الخدمة أو تتغير ميزاتها، وللميزات الذكية حدود شهرية. الميزات المميزة، عند طرحها، ستُعرض شروطها قبل أي شراء." },
      { h: "إنهاء العلاقة مع الخدمة", p: "يمكنك التوقف عن استخدام «مومنتم» في أي وقت وطلب حذف بياناتك عبر عنوان الدعم. يجوز لنا إيقاف الحسابات المخالفة." },
    ],
    contactHeading: "التواصل",
    contactLine: "الدعم:",
    footerNote: "هذه الوثيقة مسودة ولم يراجعها محامٍ.",
    backLabel: "رجوع",
    langToggle: "English",
    draftTag: "مسودة",
  },
};

export const LEGAL_DOCS: Record<"privacy" | "terms", Record<Lang, LegalStrings>> = {
  privacy: PRIVACY,
  terms: TERMS,
};
