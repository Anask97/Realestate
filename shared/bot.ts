/**
 * Dari WhatsApp bot — a channel-agnostic state machine.
 *
 *   start → choose_role
 *     landlord: landlord_photos → landlord_details → landlord_review ⇄ (edit) → [verify_phone → verify_code] → landlord_published
 *     tenant:   tenant_town → tenant_budget → tenant_rooms → tenant_results → [verify_phone → verify_code] → tenant_alert_set
 *
 * `botStep(session, event, services)` is the only entry point. It never touches the network or the database itself:
 * everything with side effects goes through `BotServices`, so the same machine runs in the in-app chat simulator
 * today and behind the WhatsApp Business (Meta Cloud API) webhook later. See docs/whatsapp-bot.md.
 */
import { detectLang, missingFields, composeTexts, parseEntryDate, parseFloor, parsePrice, parseRooms, parseSqm } from './parseListing';
import { normalizePhone, toLatinDigits } from './phone';
import { TOWNS, findTownInText, townName } from './towns';
import type { Bi, Lang, ListingDraft, ListingType } from './types';

export type BotStateId =
  | 'start'
  | 'choose_role'
  | 'landlord_photos'
  | 'landlord_details'
  | 'landlord_review'
  | 'landlord_edit_pick'
  | 'landlord_edit_value'
  | 'verify_phone'
  | 'verify_code'
  | 'landlord_published'
  | 'tenant_town'
  | 'tenant_budget'
  | 'tenant_rooms'
  | 'tenant_results'
  | 'tenant_alert_set';

export type EditableField = 'price' | 'rooms' | 'sqm' | 'floor' | 'town' | 'type' | 'entryDate' | 'mamad' | 'parking' | 'elevator' | 'furnished' | 'balcony';

export interface BotSearch {
  town: string | null;
  maxPrice: number | null;
  rooms: number | null;
  type: ListingType;
}

export interface BotSession {
  id: string;
  channel: 'web' | 'whatsapp';
  lang: Lang;
  state: BotStateId;
  /** Verified phone (E.164 digits). On WhatsApp the sender number is verified by the channel itself. */
  phone: string | null;
  pendingPhone: string | null;
  /** What to do once the phone is verified. */
  afterVerify: 'publish' | 'alert' | null;
  photoIds: string[];
  rawText: string;
  draft: ListingDraft | null;
  /** Values the user set by hand (edit flow or draft card). They survive when the AI re-drafts from new text. */
  edits: Partial<ListingDraft>;
  editField: EditableField | null;
  search: BotSearch;
  listingId: string | null;
}

export type BotEvent =
  | { type: 'text'; text: string }
  | { type: 'image'; photoId: string }
  | { type: 'audio' }
  | { type: 'button'; id: string }
  /** Web only: the user edited the draft card directly. */
  | { type: 'draft'; draft: ListingDraft };

export interface BotListingCard {
  id: string;
  title: string;
  price: number | null;
  rooms: number | null;
  sqm: number | null;
  town: string | null;
  url: string;
  thumb: string | null;
  verified: boolean;
}

export interface BotReply {
  text: string;
  /** Up to 3 quick replies (WhatsApp reply buttons: max 3, 20 characters each). */
  buttons?: Array<{ id: string; label: string }>;
  /** Longer pick-lists (WhatsApp list message: max 10 rows). The user can also just type. */
  options?: Array<{ id: string; label: string }>;
  cards?: BotListingCard[];
  /** The current draft, so rich clients can render an editable card. */
  draft?: ListingDraft;
  link?: { url: string; label: string };
}

export interface BotServices {
  draftListing(text: string, photoIds: string[], lang: Lang): Promise<ListingDraft>;
  publishListing(input: { draft: ListingDraft; photoIds: string[]; phone: string; rawText: string; channel: BotSession['channel']; lang: Lang }): Promise<{ id: string; url: string }>;
  searchListings(query: BotSearch, lang: Lang): Promise<BotListingCard[]>;
  saveAlert(phone: string, query: BotSearch, lang: Lang): Promise<void>;
  requestOtp(phone: string, lang: Lang): Promise<{ ok: boolean; devCode?: string; error?: 'throttled' | 'failed' }>;
  verifyOtp(phone: string, code: string): Promise<boolean>;
  /** Called when a landlord asks for the "verified by lawyer" badge — creates a lead for the team. */
  requestBadge?(listingId: string, phone: string, lang: Lang): Promise<void>;
  /** Optional speech-to-text for voice notes. When absent the bot asks the user to type instead. */
  transcribe?(event: BotEvent): Promise<string | null>;
}

export const MAX_PHOTOS = 10;

/** Human-readable transition table — the source for docs and tests. Behaviour lives in the handlers below. */
export const BOT_FLOW: Record<BotStateId, { on: string; next: BotStateId[] }> = {
  start: { on: 'any message', next: ['choose_role'] },
  choose_role: { on: 'landlord | tenant', next: ['landlord_photos', 'tenant_town'] },
  landlord_photos: { on: 'image* | done | text (details)', next: ['landlord_photos', 'landlord_details', 'landlord_review'] },
  landlord_details: { on: 'text / voice note', next: ['landlord_details', 'landlord_review'] },
  landlord_review: { on: 'confirm | edit | text (more details)', next: ['verify_phone', 'landlord_published', 'landlord_edit_pick', 'landlord_review'] },
  landlord_edit_pick: { on: 'field', next: ['landlord_edit_value', 'landlord_review'] },
  landlord_edit_value: { on: 'new value', next: ['landlord_review', 'landlord_edit_value'] },
  verify_phone: { on: 'phone number', next: ['verify_code', 'verify_phone'] },
  verify_code: { on: 'code | resend', next: ['landlord_published', 'tenant_alert_set', 'verify_code', 'verify_phone'] },
  landlord_published: { on: 'verify badge | new listing | menu', next: ['landlord_photos', 'choose_role'] },
  tenant_town: { on: 'town | any', next: ['tenant_budget', 'tenant_town'] },
  tenant_budget: { on: 'max rent | skip', next: ['tenant_rooms', 'tenant_budget'] },
  tenant_rooms: { on: 'rooms | skip', next: ['tenant_results'] },
  tenant_results: { on: 'alert | new search | menu', next: ['verify_phone', 'tenant_alert_set', 'tenant_town', 'choose_role'] },
  tenant_alert_set: { on: 'new search | menu', next: ['tenant_town', 'choose_role'] },
};

export function newBotSession(id: string, channel: BotSession['channel'], lang: Lang = 'ar', phone: string | null = null): BotSession {
  return {
    id,
    channel,
    lang,
    state: 'start',
    phone,
    pendingPhone: null,
    afterVerify: null,
    photoIds: [],
    rawText: '',
    draft: null,
    edits: {},
    editField: null,
    search: { town: null, maxPrice: null, rooms: null, type: 'rent' },
    listingId: null,
  };
}

// ───────────────────────── texts ─────────────────────────

const T = {
  greeting: {
    ar: 'أهلاً بك في داري 🏠\nبيوت موثّقة بالعربية، ومحامٍ وراء كل صفقة.\n\nكيف نساعدك؟',
    he: 'ברוכים הבאים לדארי 🏠\nבתים מאומתים, ועורך דין מאחורי כל עסקה.\n\nאיך אפשר לעזור?',
  },
  roleLandlord: { ar: 'أعرض بيتي', he: 'לפרסם דירה' },
  roleTenant: { ar: 'أبحث عن بيت', he: 'לחפש דירה' },
  roleUnclear: { ar: 'اختر: 1) أعرض بيتي  2) أبحث عن بيت', he: 'בחרו: 1) לפרסם דירה  2) לחפש דירה' },
  askPhotos: {
    ar: 'ممتاز! أرسل صور البيت (حتى 10 صور).\nعندما تنتهي اضغط «انتهيت» أو اكتب التفاصيل مباشرة.',
    he: 'מצוין! שלחו תמונות של הדירה (עד 10).\nכשסיימתם לחצו «סיימתי» או כתבו את הפרטים.',
  },
  photosDone: { ar: 'انتهيت', he: 'סיימתי' },
  skipPhotos: { ar: 'بدون صور الآن', he: 'בלי תמונות כרגע' },
  photoReceived: { ar: '📷 وصلت الصورة ({n}/10). أرسل المزيد أو اكتب تفاصيل البيت.', he: '📷 התמונה התקבלה ({n}/10). שלחו עוד או כתבו את פרטי הדירה.' },
  photoLimit: { ar: 'وصلنا للحد الأقصى (10 صور). اكتب الآن تفاصيل البيت.', he: 'הגענו למקסימום (10 תמונות). כתבו עכשיו את פרטי הדירה.' },
  askDetails: {
    ar: 'اكتب تفاصيل البيت بكلماتك — بالعربية أو بالعبرية:\nالبلد، عدد الغرف، المساحة، الطابق، السعر، إيجار أم بيع، ممد، موقف، مفروش، موعد الدخول…',
    he: 'כתבו את פרטי הדירה במילים שלכם — בעברית או בערבית:\nיישוב, חדרים, גודל, קומה, מחיר, השכרה או מכירה, ממ"ד, חניה, ריהוט, תאריך כניסה…',
  },
  audioUnsupported: {
    ar: '🎙️ الرسائل الصوتية ستُدعم قريباً. اكتب التفاصيل نصّاً من فضلك.',
    he: '🎙️ הודעות קוליות ייתמכו בקרוב. בינתיים כתבו את הפרטים בטקסט.',
  },
  drafting: { ar: '✍️ كتبتُ الإعلان بالعربية والعبرية:', he: '✍️ ניסחתי את המודעה בערבית ובעברית:' },
  missing: { ar: 'ينقصني: {fields}. اكتبها من فضلك.', he: 'חסר לי: {fields}. כתבו בבקשה.' },
  removed: {
    ar: '⚠️ حذفتُ من الإعلان عبارة تستثني الناس حسب الأصل أو الدين («{phrases}»). لا ننشر إعلانات كهذه، وسيراجع فريقنا الإعلان.',
    he: '⚠️ הסרתי מהמודעה ניסוח שמדיר אנשים לפי מוצא או דת («{phrases}»). איננו מפרסמים מודעות כאלה, והצוות יבדוק את המודעה.',
  },
  reviewAsk: { ar: 'هل كل شيء صحيح؟', he: 'הכול נכון?' },
  confirm: { ar: 'تأكيد ونشر ✅', he: 'אישור ופרסום ✅' },
  edit: { ar: 'تعديل ✏️', he: 'עריכה ✏️' },
  restart: { ar: 'من البداية', he: 'מהתחלה' },
  editPick: { ar: 'ما الذي تريد تعديله؟', he: 'מה לעדכן?' },
  editValue: { ar: 'اكتب القيمة الجديدة لـ«{field}»:', he: 'כתבו ערך חדש עבור «{field}»:' },
  editBad: { ar: 'لم أفهم القيمة. جرّب مرة أخرى (مثال: {example}).', he: 'לא הבנתי את הערך. נסו שוב (לדוגמה: {example}).' },
  edited: { ar: 'تم التعديل ✔️', he: 'עודכן ✔️' },
  askPhone: {
    ar: 'قبل النشر نتحقق من رقم هاتفك (لحمايتك من الإعلانات المزيفة).\nاكتب رقمك، مثال: 0521234567',
    he: 'לפני הפרסום נאמת את מספר הטלפון (להגנה מפני מודעות מזויפות).\nכתבו את המספר, לדוגמה: 0521234567',
  },
  askPhoneAlert: { ar: 'إلى أي رقم نرسل التنبيهات؟ اكتب رقم هاتفك، مثال: 0521234567', he: 'לאיזה מספר לשלוח התראות? כתבו את המספר, לדוגמה: 0521234567' },
  badPhone: { ar: 'الرقم غير صحيح. اكتب رقم خليوي إسرائيلي، مثال: 0521234567', he: 'המספר לא תקין. כתבו מספר נייד ישראלי, לדוגמה: 0521234567' },
  codeSent: { ar: 'أرسلنا رمزاً من 6 أرقام إلى {phone}. اكتبه هنا.', he: 'שלחנו קוד בן 6 ספרות ל-{phone}. כתבו אותו כאן.' },
  codeDemo: { ar: '(وضع تجريبي — الرمز: {code})', he: '(מצב הדגמה — הקוד: {code})' },
  codeWrong: { ar: 'الرمز غير صحيح أو انتهت صلاحيته. جرّب مرة أخرى.', he: 'הקוד שגוי או שפג תוקפו. נסו שוב.' },
  codeThrottled: { ar: 'طلبات كثيرة. انتظر دقيقة ثم جرّب ثانية.', he: 'יותר מדי בקשות. המתינו דקה ונסו שוב.' },
  codeFailed: { ar: 'تعذّر إرسال الرمز الآن. جرّب لاحقاً.', he: 'לא הצלחנו לשלוח קוד כרגע. נסו מאוחר יותר.' },
  resend: { ar: 'أرسل الرمز مجدداً', he: 'שלחו קוד שוב' },
  changePhone: { ar: 'تغيير الرقم', he: 'שינוי מספר' },
  published: {
    ar: '🎉 استلمنا إعلانك! سيظهر للجميع بعد مراجعة قصيرة من فريقنا.\nرابط الإعلان:',
    he: '🎉 המודעה התקבלה! היא תופיע לכולם אחרי בדיקה קצרה של הצוות.\nקישור למודעה:',
  },
  publishedLink: { ar: 'عرض الإعلان', he: 'צפייה במודעה' },
  offerBadge: {
    ar: 'تريد شارة «موثّق من محامٍ»؟ محامٍ يفحص الملكية والمستندات، والإعلان يحصل على ثقة أعلى.',
    he: 'רוצים תג «מאומת ע"י עו"ד»? עורך דין בודק בעלות ומסמכים, והמודעה זוכה ליותר אמון.',
  },
  wantBadge: { ar: 'أريد التوثيق', he: 'רוצה אימות' },
  badgeRequested: { ar: 'تمام — سيتواصل معك فريقنا بخصوص التوثيق.', he: 'מעולה — הצוות ייצור קשר לגבי האימות.' },
  newListing: { ar: 'إعلان جديد', he: 'מודעה חדשה' },
  menu: { ar: 'القائمة', he: 'תפריט' },
  askTown: { ar: 'في أي بلد تبحث؟ اكتب اسم البلد أو اختر:', he: 'באיזה יישוב מחפשים? כתבו שם או בחרו:' },
  anyTown: { ar: 'كل البلدات', he: 'כל היישובים' },
  townUnknown: { ar: 'لم أتعرّف على البلد. اختر من القائمة أو اكتب «الكل».', he: 'לא זיהיתי את היישוב. בחרו מהרשימה או כתבו «הכול».' },
  askBudget: { ar: 'ما أقصى إيجار شهري يناسبك؟ (بالشيكل، مثال: 3500)', he: 'מה שכר הדירה החודשי המרבי? (בש"ח, לדוגמה: 3500)' },
  budgetBad: { ar: 'اكتب مبلغاً بالأرقام (مثال: 3500) أو «تخطي».', he: 'כתבו סכום במספרים (לדוגמה: 3500) או «דלג».' },
  askRooms: { ar: 'كم غرفة على الأقل؟', he: 'כמה חדרים לפחות?' },
  skip: { ar: 'تخطي', he: 'דלג' },
  results: { ar: 'وجدتُ {n} إعلانات مناسبة:', he: 'מצאתי {n} מודעות מתאימות:' },
  noResults: {
    ar: 'لا توجد إعلانات مطابقة حالياً. فعّل تنبيهاً وسنرسل لك أول إعلان مناسب.',
    he: 'אין כרגע מודעות מתאימות. הפעילו התראה ונשלח לכם את המודעה המתאימה הראשונה.',
  },
  setAlert: { ar: 'نبّهني بالجديد 🔔', he: 'התראה על חדשות 🔔' },
  newSearch: { ar: 'بحث جديد', he: 'חיפוש חדש' },
  alertSet: {
    ar: '🔔 تم! سنرسل لك على واتساب كل إعلان جديد يطابق بحثك.',
    he: '🔔 בוצע! נשלח לכם בוואטסאפ כל מודעה חדשה שמתאימה לחיפוש.',
  },
  fallback: { ar: 'لم أفهم. اختر أحد الخيارات أو اكتب «القائمة».', he: 'לא הבנתי. בחרו אחת מהאפשרויות או כתבו «תפריט».' },
} satisfies Record<string, Bi>;

export const FIELD_LABELS: Record<EditableField | 'price_sale' | 'title' | 'desc', Bi> = {
  price: { ar: 'السعر', he: 'מחיר' },
  price_sale: { ar: 'السعر', he: 'מחיר' },
  rooms: { ar: 'الغرف', he: 'חדרים' },
  sqm: { ar: 'المساحة', he: 'גודל' },
  floor: { ar: 'الطابق', he: 'קומה' },
  town: { ar: 'البلد', he: 'יישוב' },
  type: { ar: 'إيجار/بيع', he: 'השכרה/מכירה' },
  entryDate: { ar: 'موعد الدخول', he: 'תאריך כניסה' },
  mamad: { ar: 'ممد', he: 'ממ"ד' },
  parking: { ar: 'موقف', he: 'חניה' },
  elevator: { ar: 'مصعد', he: 'מעלית' },
  furnished: { ar: 'مفروش', he: 'ריהוט' },
  balcony: { ar: 'شرفة', he: 'מרפסת' },
  title: { ar: 'العنوان', he: 'כותרת' },
  desc: { ar: 'الوصف', he: 'תיאור' },
};

const EDIT_EXAMPLES: Record<EditableField, string> = {
  price: '3200',
  rooms: '3.5',
  sqm: '85',
  floor: '2',
  town: 'حيفا / חיפה',
  type: 'إيجار / מכירה',
  entryDate: '1/3/2027',
  mamad: 'نعم / לא',
  parking: 'نعم / לא',
  elevator: 'نعم / לא',
  furnished: 'نعم / לא',
  balcony: 'نعم / לא',
};

const fill = (bi: Bi, lang: Lang, vars: Record<string, string | number> = {}) =>
  Object.entries(vars).reduce((text, [k, v]) => text.replaceAll(`{${k}}`, String(v)), bi[lang]);

const fmt = (n: number) => n.toLocaleString('en-US');

// ───────────────────────── intent helpers ─────────────────────────

const norm = (text: string) => toLatinDigits(text).trim().toLowerCase();

const isMenu = (t: string) => /^(0|menu|القائمة|قائمة|رجوع|תפריט|חזרה|start|ابدأ|התחל)$/u.test(t);
const isYes = (t: string) => /^(نعم|اه|آه|ايوا|أيوه|اي|يوجد|في|صح|כן|יש|yes|y|1)$/u.test(t);
const isNo = (t: string) => /^(لا|لأ|ما في|مفيش|بدون|لا يوجد|לא|אין|בלי|no|n|0)$/u.test(t);
const isSkip = (t: string) => /^(تخطي|تخطى|skip|لا يهم|مش مهم|الكل|كل|דלג|לא משנה|הכול|הכל|-)$/u.test(t);
const isDone = (t: string) => /^(انتهيت|خلصت|تم|done|סיימתי|זהו|بدون صور|בלי תמונות)$/u.test(t);
const isConfirm = (t: string) => /^(تأكيد|تاكيد|أكد|اكد|انشر|نشر|موافق|تمام|اوكي|ok|okay|אישור|אשר|פרסם|לפרסם|מאשר|מאשרת|כן|نعم)$/u.test(t);
const isEdit = (t: string) => /^(تعديل|عدل|عدّل|edit|עריכה|ערוך|לערוך|תיקון)$/u.test(t);

function parseRole(t: string): 'landlord' | 'tenant' | null {
  if (/^1$|مؤجر|مأجر|صاحب|مالك|أعرض|اعرض|انشر|أنشر|نشر|للايجار|للإيجار|للبيع|משכיר|בעל|לפרסם|פרסום|להשכיר|למכור/u.test(t)) return 'landlord';
  if (/^2$|مستأجر|مستاجر|أبحث|ابحث|بدور|بفتش|بدي بيت|بدي شقة|شاري|שוכר|מחפש|לחפש|חיפוש|קונה/u.test(t)) return 'tenant';
  return null;
}

function switchLang(t: string): Lang | null {
  if (/^(עברית|عبري|عبرية|hebrew|he)$/u.test(t)) return 'he';
  if (/^(عربي|عربية|العربية|ערבית|arabic|ar)$/u.test(t)) return 'ar';
  return null;
}

// ───────────────────────── rendering ─────────────────────────

export function draftSummary(d: ListingDraft, lang: Lang): string {
  const yes = lang === 'he' ? 'יש' : 'يوجد';
  const no = lang === 'he' ? 'אין' : 'لا يوجد';
  const dash = '—';
  const L = (k: keyof typeof FIELD_LABELS) => FIELD_LABELS[k][lang];
  const entry = d.entryDate === 'immediate' ? (lang === 'he' ? 'מיידי' : 'فوري') : d.entryDate ? d.entryDate.split('-').reverse().join('/') : dash;
  const type = d.type === 'sale' ? (lang === 'he' ? 'מכירה' : 'بيع') : lang === 'he' ? 'השכרה' : 'إيجار';
  return [
    `• ${d.titleAr}`,
    d.descAr,
    '',
    `• ${d.titleHe}`,
    d.descHe,
    '',
    `${L('type')}: ${type}`,
    `${L('town')}: ${d.town ? townName(d.town, lang) : dash}`,
    `${L('price')}: ${d.price ? fmt(d.price) + ' ₪' : dash}`,
    `${L('rooms')}: ${d.rooms ?? dash}`,
    `${L('sqm')}: ${d.sqm ? d.sqm + (lang === 'he' ? ' מ"ר' : ' م²') : dash}`,
    `${L('floor')}: ${d.floor ?? dash}`,
    `${L('mamad')}: ${d.mamad ? yes : no} · ${L('parking')}: ${d.parking ? yes : no} · ${L('elevator')}: ${d.elevator ? yes : no}`,
    `${L('furnished')}: ${d.furnished ? yes : no} · ${L('balcony')}: ${d.balcony ? yes : no}`,
    `${L('entryDate')}: ${entry}`,
  ].join('\n');
}

function reviewReplies(session: BotSession, intro?: string): BotReply[] {
  const { lang } = session;
  const draft = session.draft!;
  const replies: BotReply[] = [];
  if (draft.removedPhrases.length) {
    replies.push({ text: fill(T.removed, lang, { phrases: draft.removedPhrases.join('»، «') }) });
  }
  replies.push({ text: `${intro ?? T.drafting[lang]}\n\n${draftSummary(draft, lang)}`, draft });
  if (draft.missing.length) {
    const fields = draft.missing.map((f) => FIELD_LABELS[f][lang]).join(lang === 'he' ? ', ' : '، ');
    replies.push({ text: fill(T.missing, lang, { fields }) });
  } else {
    replies.push({
      text: T.reviewAsk[lang],
      buttons: [
        { id: 'confirm', label: T.confirm[lang] },
        { id: 'edit', label: T.edit[lang] },
        { id: 'restart', label: T.restart[lang] },
      ],
    });
  }
  return replies;
}

function roleReply(lang: Lang, withGreeting: boolean): BotReply {
  return {
    text: withGreeting ? T.greeting[lang] : T.roleUnclear[lang],
    buttons: [
      { id: 'landlord', label: T.roleLandlord[lang] },
      { id: 'tenant', label: T.roleTenant[lang] },
    ],
  };
}

function townOptions(lang: Lang) {
  return [{ id: 'any', label: T.anyTown[lang] }, ...TOWNS.map((t) => ({ id: t.id, label: lang === 'he' ? t.he : t.ar }))];
}

const TEXT_KEYS = ['titleAr', 'titleHe', 'descAr', 'descHe'] as const;
const DRAFT_KEYS = ['type', 'town', 'price', 'rooms', 'sqm', 'floor', 'mamad', 'parking', 'elevator', 'furnished', 'balcony', 'condition', 'entryDate', ...TEXT_KEYS] as const;

/**
 * Re-derives what depends on the structured fields: the list of missing fields and — for rule-based drafts —
 * the composed texts. Texts the user wrote by hand (`edits`) are kept, and empty texts are always filled.
 */
function refreshDraft(draft: ListingDraft, edits: Partial<ListingDraft> = {}): ListingDraft {
  const next = { ...draft, missing: missingFields(draft) };
  const composed = composeTexts(next);
  for (const key of TEXT_KEYS) {
    if (edits[key]) next[key] = edits[key]!;
    else if (next.engine === 'basic' || !next[key].trim()) next[key] = composed[key];
  }
  return next;
}

function applyEdit(draft: ListingDraft, field: EditableField, text: string): ListingDraft | null {
  const t = norm(text);
  const next = { ...draft };
  switch (field) {
    case 'price': {
      const v = parsePrice(t) ?? (/^\d[\d,]*$/.test(t) ? Number(t.replace(/,/g, '')) : null);
      if (!v || v <= 0) return null;
      next.price = v;
      break;
    }
    case 'rooms': {
      const v = parseRooms(t) ?? (/^\d(\.5)?$/.test(t) ? Number(t) : null);
      if (!v || v <= 0 || v > 12) return null;
      next.rooms = v;
      break;
    }
    case 'sqm': {
      const v = parseSqm(t) ?? (/^\d{2,4}$/.test(t) ? Number(t) : null);
      if (!v) return null;
      next.sqm = v;
      break;
    }
    case 'floor': {
      const v = parseFloor(t) ?? (/^-?\d{1,2}$/.test(t) ? Number(t) : /ارضي|أرضي|קרקע/u.test(t) ? 0 : null);
      if (v === null) return null;
      next.floor = v;
      break;
    }
    case 'town': {
      const v = TOWNS.find((town) => town.id === t)?.id ?? findTownInText(t);
      if (!v) return null;
      next.town = v;
      break;
    }
    case 'type': {
      if (/بيع|מכירה|sale/u.test(t)) next.type = 'sale';
      else if (/ايجار|إيجار|اجار|أجار|השכרה|שכירות|rent/u.test(t)) next.type = 'rent';
      else return null;
      break;
    }
    case 'entryDate': {
      const v = parseEntryDate(t);
      if (!v) return null;
      next.entryDate = v;
      break;
    }
    default: {
      if (isYes(t)) next[field] = true;
      else if (isNo(t)) next[field] = false;
      else return null;
    }
  }
  return next;
}

// ───────────────────────── the machine ─────────────────────────

export interface BotStepResult {
  session: BotSession;
  replies: BotReply[];
}

export async function botStep(prev: BotSession, event: BotEvent, services: BotServices): Promise<BotStepResult> {
  let s: BotSession = { ...prev, search: { ...prev.search }, photoIds: [...prev.photoIds], edits: { ...(prev.edits ?? {}) } };
  const text = event.type === 'text' ? norm(event.text) : '';
  const button = event.type === 'button' ? event.id : '';

  // Language follows the user: first message decides, explicit command switches.
  if (event.type === 'text') {
    const explicit = switchLang(text);
    if (explicit) {
      s.lang = explicit;
      if (s.state !== 'start') return { session: s, replies: [roleReplyFor(s)] };
    } else if (s.state === 'start' && /[֐-׿؀-ۿ]/.test(event.text)) {
      s.lang = detectLang(event.text);
    }
  }
  const lang = s.lang;
  const reply = (r: BotReply | BotReply[]): BotStepResult => ({ session: s, replies: Array.isArray(r) ? r : [r] });
  const go = (state: BotStateId) => {
    s.state = state;
  };

  // Global commands.
  if ((event.type === 'text' && isMenu(text)) || button === 'menu' || button === 'restart') {
    s = { ...newBotSession(s.id, s.channel, lang, s.phone), state: 'choose_role' };
    return { session: s, replies: [roleReply(lang, true)] };
  }

  switch (s.state) {
    case 'start': {
      go('choose_role');
      const role = event.type === 'text' ? parseRole(text) : null;
      if (role === 'landlord') return startLandlord();
      if (role === 'tenant') return startTenant();
      return reply(roleReply(lang, true));
    }

    case 'choose_role': {
      const role = button === 'landlord' || button === 'tenant' ? button : event.type === 'text' ? parseRole(text) : null;
      if (event.type === 'image') {
        // Someone who starts by sending photos is a landlord.
        go('landlord_photos');
        return addPhoto(event.photoId);
      }
      if (role === 'landlord') return startLandlord();
      if (role === 'tenant') return startTenant();
      return reply(roleReply(lang, false));
    }

    case 'landlord_photos': {
      if (event.type === 'image') return addPhoto(event.photoId);
      if (event.type === 'audio') return handleAudio();
      if (button === 'photos_done' || button === 'skip_photos' || (event.type === 'text' && isDone(text))) {
        go('landlord_details');
        return reply({ text: T.askDetails[lang] });
      }
      if (event.type === 'text') return handleDetails(event.text);
      return reply({ text: T.fallback[lang] });
    }

    case 'landlord_details': {
      if (event.type === 'image') return addPhoto(event.photoId);
      if (event.type === 'audio') return handleAudio();
      if (event.type === 'text') return handleDetails(event.text);
      if (event.type === 'draft' && s.draft) return acceptDraft(event.draft);
      return reply({ text: T.askDetails[lang] });
    }

    case 'landlord_review': {
      if (event.type === 'image') return addPhoto(event.photoId);
      if (event.type === 'draft') return acceptDraft(event.draft);
      if (!s.draft) {
        go('landlord_details');
        return reply({ text: T.askDetails[lang] });
      }
      if (button === 'edit' || (event.type === 'text' && isEdit(text))) {
        go('landlord_edit_pick');
        return reply({ text: T.editPick[lang], options: editOptions() });
      }
      if (button === 'confirm' || (event.type === 'text' && isConfirm(text))) {
        if (s.draft.missing.length) return reply(reviewReplies(s));
        if (!s.phone) {
          s.afterVerify = 'publish';
          go('verify_phone');
          return reply({ text: T.askPhone[lang] });
        }
        return publish();
      }
      // Any other text is treated as more details and merged into the draft.
      if (event.type === 'text') return handleDetails(event.text);
      return reply(reviewReplies(s));
    }

    case 'landlord_edit_pick': {
      const picked = (button || text) as EditableField;
      const field = (Object.keys(EDIT_EXAMPLES) as EditableField[]).find(
        (f) => f === picked || FIELD_LABELS[f].ar === text || FIELD_LABELS[f].he === text,
      );
      if (!field) {
        go('landlord_review');
        return event.type === 'text' ? handleDetails(event.text) : reply(reviewReplies(s));
      }
      s.editField = field;
      go('landlord_edit_value');
      return reply({ text: fill(T.editValue, lang, { field: FIELD_LABELS[field][lang] }) });
    }

    case 'landlord_edit_value': {
      const field = s.editField;
      if (!field || !s.draft || event.type !== 'text') {
        go('landlord_review');
        return reply(reviewReplies(s));
      }
      const next = applyEdit(s.draft, field, event.text);
      if (!next) return reply({ text: fill(T.editBad, lang, { example: EDIT_EXAMPLES[field] }) });
      s.edits = { ...s.edits, [field]: next[field] };
      s.draft = refreshDraft(next, s.edits);
      s.editField = null;
      go('landlord_review');
      return reply(reviewReplies(s, T.edited[lang]));
    }

    case 'verify_phone': {
      if (event.type !== 'text') return reply({ text: T.badPhone[lang] });
      const phone = normalizePhone(text);
      if (!phone) return reply({ text: T.badPhone[lang] });
      s.pendingPhone = phone;
      return sendCode();
    }

    case 'verify_code': {
      if (button === 'resend') return sendCode();
      if (button === 'change_phone') {
        s.pendingPhone = null;
        go('verify_phone');
        return reply({ text: s.afterVerify === 'alert' ? T.askPhoneAlert[lang] : T.askPhone[lang] });
      }
      const code = text.replace(/\D/g, '');
      const ok = event.type === 'text' && s.pendingPhone && code.length >= 4 ? await services.verifyOtp(s.pendingPhone, code) : false;
      if (!ok) {
        return reply({
          text: T.codeWrong[lang],
          buttons: [
            { id: 'resend', label: T.resend[lang] },
            { id: 'change_phone', label: T.changePhone[lang] },
          ],
        });
      }
      s.phone = s.pendingPhone;
      s.pendingPhone = null;
      return s.afterVerify === 'alert' ? setAlert() : publish();
    }

    case 'landlord_published': {
      if (button === 'want_badge') {
        if (s.listingId && s.phone) await services.requestBadge?.(s.listingId, s.phone, lang);
        return reply({
          text: T.badgeRequested[lang],
          buttons: [
            { id: 'new_listing', label: T.newListing[lang] },
            { id: 'menu', label: T.menu[lang] },
          ],
        });
      }
      if (button === 'new_listing' || event.type === 'image') {
        const phone = s.phone;
        s = { ...newBotSession(s.id, s.channel, lang, phone), state: 'landlord_photos' };
        if (event.type === 'image') return addPhoto(event.photoId);
        return reply({ text: T.askPhotos[lang], buttons: [{ id: 'skip_photos', label: T.skipPhotos[lang] }] });
      }
      return reply(roleReplyFor(s));
    }

    case 'tenant_town': {
      const raw = button || text;
      if (raw === 'any' || isSkip(raw)) s.search.town = null;
      else {
        const town = TOWNS.find((t) => t.id === raw)?.id ?? findTownInText(raw);
        if (!town) return reply({ text: T.townUnknown[lang], options: townOptions(lang) });
        s.search.town = town;
      }
      go('tenant_budget');
      return reply({ text: T.askBudget[lang], buttons: [{ id: 'skip', label: T.skip[lang] }] });
    }

    case 'tenant_budget': {
      if (button === 'skip' || isSkip(text)) s.search.maxPrice = null;
      else {
        const amount = parsePrice(text) ?? (/^\d[\d,]{2,}$/.test(text) ? Number(text.replace(/,/g, '')) : null);
        if (!amount) return reply({ text: T.budgetBad[lang], buttons: [{ id: 'skip', label: T.skip[lang] }] });
        s.search.maxPrice = amount;
      }
      go('tenant_rooms');
      return reply({
        text: T.askRooms[lang],
        options: [
          { id: 'rooms_2', label: '2+' },
          { id: 'rooms_3', label: '3+' },
          { id: 'rooms_4', label: '4+' },
          { id: 'skip', label: T.skip[lang] },
        ],
      });
    }

    case 'tenant_rooms': {
      const m = /^rooms_(\d)$/.exec(button);
      if (m) s.search.rooms = Number(m[1]);
      else if (button === 'skip' || isSkip(text)) s.search.rooms = null;
      else s.search.rooms = parseRooms(text) ?? (/^\d(\.5)?\+?$/.test(text) ? parseFloat(text) : null);
      return showResults();
    }

    case 'tenant_results':
    case 'tenant_alert_set': {
      if (button === 'new_search') return startTenant();
      if (button === 'set_alert' && s.state === 'tenant_results') {
        if (!s.phone) {
          s.afterVerify = 'alert';
          go('verify_phone');
          return reply({ text: T.askPhoneAlert[lang] });
        }
        return setAlert();
      }
      if (event.type === 'text') {
        const town = findTownInText(text);
        if (town) {
          s.search = { town, maxPrice: parsePrice(text), rooms: parseRooms(text), type: 'rent' };
          return showResults();
        }
      }
      return reply({ text: T.fallback[lang], buttons: resultButtons() });
    }
  }

  return reply({ text: T.fallback[lang] });

  // ── helpers that close over the working session ──

  function roleReplyFor(session: BotSession): BotReply {
    session.state = 'choose_role';
    return roleReply(session.lang, true);
  }

  function startLandlord(): BotStepResult {
    go('landlord_photos');
    return reply({ text: T.askPhotos[lang], buttons: [{ id: 'skip_photos', label: T.skipPhotos[lang] }] });
  }

  function startTenant(): BotStepResult {
    s.search = { town: null, maxPrice: null, rooms: null, type: 'rent' };
    go('tenant_town');
    return reply({ text: T.askTown[lang], options: townOptions(lang) });
  }

  function addPhoto(photoId: string): BotStepResult {
    if (s.photoIds.length >= MAX_PHOTOS) return reply({ text: T.photoLimit[lang] });
    s.photoIds.push(photoId);
    if (s.state === 'landlord_review') return reply({ text: fill(T.photoReceived, lang, { n: s.photoIds.length }).split('.')[0] + '.' });
    return reply({
      text: fill(T.photoReceived, lang, { n: s.photoIds.length }),
      buttons: [{ id: 'photos_done', label: T.photosDone[lang] }],
    });
  }

  /** The user edited the draft card directly (rich clients only). */
  function acceptDraft(draft: ListingDraft): BotStepResult {
    const edits: Record<string, unknown> = { ...s.edits };
    for (const key of DRAFT_KEYS) if (!s.draft || draft[key] !== s.draft[key]) edits[key] = draft[key];
    s.edits = edits as Partial<ListingDraft>;
    s.draft = refreshDraft(draft, s.edits);
    go(s.draft.missing.length ? 'landlord_details' : 'landlord_review');
    return reply(reviewReplies(s, T.edited[lang]));
  }

  async function handleAudio(): Promise<BotStepResult> {
    const transcript = services.transcribe ? await services.transcribe(event) : null;
    if (transcript) return handleDetails(transcript);
    return reply({ text: T.audioUnsupported[lang] });
  }

  async function handleDetails(newText: string): Promise<BotStepResult> {
    s.rawText = [s.rawText, newText.trim()].filter(Boolean).join('\n');
    const fresh = await services.draftListing(s.rawText, s.photoIds, lang);
    // New text never silently undoes something the user already corrected by hand.
    s.draft = refreshDraft({ ...fresh, ...s.edits, engine: fresh.engine, removedPhrases: fresh.removedPhrases }, s.edits);
    go(s.draft.missing.length ? 'landlord_details' : 'landlord_review');
    return reply(reviewReplies(s));
  }

  async function sendCode(): Promise<BotStepResult> {
    const result = await services.requestOtp(s.pendingPhone!, lang);
    if (!result.ok) {
      go(s.state === 'verify_code' ? 'verify_code' : 'verify_phone');
      return reply({ text: (result.error === 'throttled' ? T.codeThrottled : T.codeFailed)[lang] });
    }
    go('verify_code');
    const local = '0' + s.pendingPhone!.slice(3);
    const demo = result.devCode ? '\n' + fill(T.codeDemo, lang, { code: result.devCode }) : '';
    return reply({ text: fill(T.codeSent, lang, { phone: local }) + demo });
  }

  async function publish(): Promise<BotStepResult> {
    const created = await services.publishListing({
      draft: s.draft!,
      photoIds: s.photoIds,
      phone: s.phone!,
      rawText: s.rawText,
      channel: s.channel,
      lang,
    });
    s.listingId = created.id;
    s.afterVerify = null;
    go('landlord_published');
    return reply([
      { text: T.published[lang], link: { url: created.url, label: T.publishedLink[lang] } },
      {
        text: T.offerBadge[lang],
        buttons: [
          { id: 'want_badge', label: T.wantBadge[lang] },
          { id: 'new_listing', label: T.newListing[lang] },
          { id: 'menu', label: T.menu[lang] },
        ],
      },
    ]);
  }

  function resultButtons() {
    return [
      ...(s.state === 'tenant_results' ? [{ id: 'set_alert', label: T.setAlert[lang] }] : []),
      { id: 'new_search', label: T.newSearch[lang] },
      { id: 'menu', label: T.menu[lang] },
    ];
  }

  async function showResults(): Promise<BotStepResult> {
    const cards = await services.searchListings(s.search, lang);
    go('tenant_results');
    if (cards.length === 0) return reply({ text: T.noResults[lang], buttons: resultButtons() });
    return reply({ text: fill(T.results, lang, { n: cards.length }), cards, buttons: resultButtons() });
  }

  async function setAlert(): Promise<BotStepResult> {
    await services.saveAlert(s.phone!, s.search, lang);
    s.afterVerify = null;
    go('tenant_alert_set');
    return reply({ text: T.alertSet[lang], buttons: resultButtons() });
  }

  function editOptions() {
    return (Object.keys(EDIT_EXAMPLES) as EditableField[]).map((f) => ({ id: f, label: FIELD_LABELS[f][lang] }));
  }
}
