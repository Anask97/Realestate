import { checkFairHousing } from './fairHousing';
import { toLatinDigits } from './phone';
import { findTownInText, townName } from './towns';
import type { Condition, Lang, ListingDraft, ListingFields } from './types';

/**
 * Rule-based reader for free-text listings in Arabic (incl. dialect) and Hebrew.
 * It is the fallback writer when no Claude API key is configured, and the parser the bot uses
 * for single-field edits ("السعر 3200").
 */

const NEG = '(?:بدون|بلا|ما\\s*في|مفيش|ما\\s*فيه|لا\\s*يوجد|غير|ללא|בלי|אין|לא)';

const WORD_NUMBERS: Array<[RegExp, number]> = [
  [/غرفتين|غرفتان|שני\s+חדרים|שניים\s+חדרים/u, 2],
  [/(ثلاث|تلات|ثلاثة|تلاتة)\s*(غرف|اوض)|שלושה\s+חדרים|שלוש\s+חדרים/u, 3],
  [/(اربع|أربع|اربعة|أربعة)\s*(غرف|اوض)|ארבעה\s+חדרים|ארבע\s+חדרים/u, 4],
  [/(خمس|خمسة)\s*(غرف|اوض)|חמישה\s+חדרים|חמש\s+חדרים/u, 5],
  [/غرفة\s+واحدة|غرفه\s+وحده|חדר\s+אחד/u, 1],
];

const FLOOR_WORDS: Array<[RegExp, number]> = [
  [/(طابق|الطابق)\s*(ال)?(ارضي|أرضي)|קומת\s+קרקע|קרקע/u, 0],
  [/(طابق|الطابق)\s*(ال)?(اول|أول|اولى|أولى)|קומה\s+ראשונה/u, 1],
  [/(طابق|الطابق)\s*(ال)?(ثاني|تاني|ثانية)|קומה\s+שנייה|קומה\s+שניה/u, 2],
  [/(طابق|الطابق)\s*(ال)?(ثالث|تالت|ثالثة)|קומה\s+שלישית/u, 3],
  [/(طابق|الطابق)\s*(ال)?(رابع|رابعة)|קומה\s+רביעית/u, 4],
  [/(طابق|الطابق)\s*(ال)?(خامس|خامسة)|קומה\s+חמישית/u, 5],
];

function num(text: string): number {
  return Number(text.replace(/,/g, ''));
}

function has(text: string, words: string): boolean | null {
  const positive = new RegExp(`(?:${words})`, 'u');
  if (!positive.test(text)) return null;
  const negated = new RegExp(`${NEG}\\s*(?:يوجد\\s*)?(?:ال)?(?:${words})`, 'u');
  return !negated.test(text);
}

export function detectLang(text: string): Lang {
  const heb = (text.match(/[֐-׿]/g) ?? []).length;
  const arb = (text.match(/[؀-ۿ]/g) ?? []).length;
  return heb > arb ? 'he' : 'ar';
}

export function parsePrice(text: string): number | null {
  const t = toLatinDigits(text);
  const million = /(\d+(?:[.,]\d+)?)\s*(?:مليون|ملايين|מיליון|מליון|million)/u.exec(t);
  if (million) return Math.round(Number(million[1].replace(',', '.')) * 1_000_000);
  const thousand = /(\d+(?:[.,]\d+)?)\s*(?:الف|ألف|آلاف|الاف|אלף)/u.exec(t);
  if (thousand) return Math.round(Number(thousand[1].replace(',', '.')) * 1000);
  const currency = /(\d{1,3}(?:,\d{3})+|\d{3,9})\s*(?:₪|شيكل|شيقل|شاقل|ش\.?ج|ש"ח|ש״ח|שח|שקל|שקלים|nis|ils)/iu.exec(t);
  if (currency) return num(currency[1]);
  const labelled = /(?:السعر|سعر|بسعر|الايجار|الإيجار|الاجار|ايجار|اجار|المطلوب|מחיר|במחיר|שכירות|שכ"ד|שכ״ד|ב-)\s*:?\s*(\d{1,3}(?:,\d{3})+|\d{3,9})/u.exec(t);
  if (labelled) return num(labelled[1]);
  const prefixed = /₪\s*(\d{1,3}(?:,\d{3})+|\d{3,9})/u.exec(t);
  if (prefixed) return num(prefixed[1]);
  return null;
}

export function parseRooms(text: string): number | null {
  const t = toLatinDigits(text);
  const m = /(\d(?:[.,]5)?)\s*(?:غرف|غرفة|غرفه|اوض|أوض|חדרים|חד'|חד׳|חדר|rooms?)/iu.exec(t);
  if (m) return Number(m[1].replace(',', '.'));
  for (const [re, n] of WORD_NUMBERS) if (re.test(t)) return n;
  return null;
}

export function parseSqm(text: string): number | null {
  const t = toLatinDigits(text);
  const m = /(\d{2,4})\s*(?:متر|م2|م٢|م²|م\.م|מ"ר|מ״ר|מטר|מר|sqm|m2|m²)/iu.exec(t);
  return m ? Number(m[1]) : null;
}

export function parseFloor(text: string): number | null {
  const t = toLatinDigits(text);
  const m = /(?:طابق|الطابق|קומה|floor)\s*:?\s*(-?\d{1,2})/iu.exec(t);
  if (m) return Number(m[1]);
  for (const [re, n] of FLOOR_WORDS) if (re.test(t)) return n;
  return null;
}

export function parseEntryDate(text: string, today = new Date()): string | null {
  const t = toLatinDigits(text);
  if (/فوري|فورا|فوراً|حالا|مباشرة|מיידי|מיידית|מידי|מיידית|immediate/iu.test(t)) return 'immediate';
  const m = /(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?/u.exec(t);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  if (day < 1 || day > 31 || month < 1 || month > 12) return null;
  let year = m[3] ? Number(m[3]) : today.getFullYear();
  if (year < 100) year += 2000;
  if (!m[3]) {
    const candidate = new Date(Date.UTC(year, month - 1, day));
    if (candidate.getTime() < today.getTime() - 86_400_000) year += 1;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseCondition(text: string): Condition {
  if (/بحاجة\s*(ل|الى|إلى)?\s*ترميم|يحتاج\s*ترميم|محتاج\s*ترميم|بدها\s*ترميم|דורש(ת)?\s*שיפוץ|לשיפוץ|זקוק(ה)?\s*לשיפוץ/u.test(text)) return 'needs_work';
  if (/مرمم|مرممة|مرممه|مجدد|مجددة|بعد\s*ترميم|משופץ|משופצת|שופצה|אחרי\s*שיפוץ/u.test(text)) return 'renovated';
  if (/جديد|جديدة|جديده|חדש|חדשה|מקבלן/u.test(text)) return 'new';
  return 'regular';
}

export function parseFields(rawText: string): ListingFields {
  const text = toLatinDigits(rawText);
  const price = parsePrice(text);
  const explicitSale = /للبيع|لبيع|بيع|למכירה|מכירה|for sale/iu.test(text);
  const explicitRent = /للايجار|للإيجار|للاجار|للأجار|ايجار|إيجار|اجار|أجار|להשכרה|השכרה|שכירות|for rent/iu.test(text);
  const type = explicitSale && !explicitRent ? 'sale' : explicitRent ? 'rent' : price && price >= 150_000 ? 'sale' : 'rent';

  return {
    type,
    town: findTownInText(text),
    price,
    rooms: parseRooms(text),
    sqm: parseSqm(text),
    floor: parseFloor(text),
    mamad: has(text, 'ممد|مماد|ماماد|غرفة\\s*آمنة|غرفة\\s*امنة|غرفه\\s*امنه|ملجأ|ملجا|ממ"ד|ממ״ד|ממד|מרחב\\s*מוגן') ?? false,
    parking: has(text, 'موقف|كراج|جراج|باركينج|חניה|חנייה|parking') ?? false,
    elevator: has(text, 'مصعد|اسانسير|أسانسير|מעלית|elevator') ?? false,
    furnished: has(text, 'مفروش|مفروشة|مفروشه|عفش|اثاث|أثاث|מרוהט|מרוהטת|ריהוט|furnished') ?? false,
    balcony: has(text, 'بلكون|بلكونة|بلكونه|شرفة|شرفه|برندة|برنده|מרפסת|balcony') ?? false,
    condition: parseCondition(text),
    entryDate: parseEntryDate(text.replace(/(\d{1,3}(?:,\d{3})+)/g, ' ')),
  };
}

export function missingFields(f: ListingFields): ListingDraft['missing'] {
  const missing: ListingDraft['missing'] = [];
  if (!f.price) missing.push('price');
  if (!f.town) missing.push('town');
  if (!f.rooms) missing.push('rooms');
  return missing;
}

const fmt = (n: number) => n.toLocaleString('en-US');

/** Writes a plain, factual title + description in both languages from the structured fields. */
export function composeTexts(f: ListingFields): { titleAr: string; titleHe: string; descAr: string; descHe: string } {
  const roomsAr = f.rooms ? `${f.rooms} غرف ` : '';
  // Hebrew needs the construct form only when a room count follows: "דירת 3 חדרים" but "דירה להשכרה".
  const roomsHe = f.rooms ? `${f.rooms} חדרים ` : '';
  const flatHe = f.rooms ? 'דירת' : 'דירה';
  const townAr = f.town ? ` في ${townName(f.town, 'ar')}` : '';
  const townHe = f.town ? ` ב${townName(f.town, 'he')}` : '';
  const titleAr = `شقة ${roomsAr}${f.type === 'sale' ? 'للبيع' : 'للإيجار'}${townAr}`.replace(/\s+/g, ' ').trim();
  const titleHe = `${flatHe} ${roomsHe}${f.type === 'sale' ? 'למכירה' : 'להשכרה'}${townHe}`.replace(/\s+/g, ' ').trim();

  const ar: string[] = [];
  const he: string[] = [];
  const size = [f.rooms ? { ar: `${f.rooms} غرف`, he: `${f.rooms} חדרים` } : null, f.sqm ? { ar: `${f.sqm} م²`, he: `${f.sqm} מ"ר` } : null].filter(Boolean) as Array<{ ar: string; he: string }>;
  if (size.length) {
    ar.push(`شقة ${size.map((s) => s.ar).join('، ')}${townAr}.`);
    he.push(`דירה, ${size.map((s) => s.he).join(', ')}${townHe}.`);
  }
  if (f.floor !== null) {
    ar.push(f.floor === 0 ? 'طابق أرضي.' : `الطابق ${f.floor}${f.elevator ? ' مع مصعد' : ''}.`);
    he.push(f.floor === 0 ? 'קומת קרקע.' : `קומה ${f.floor}${f.elevator ? ' עם מעלית' : ''}.`);
  } else if (f.elevator) {
    ar.push('يوجد مصعد.');
    he.push('יש מעלית.');
  }
  const cond: Record<Condition, { ar: string; he: string } | null> = {
    new: { ar: 'شقة جديدة.', he: 'דירה חדשה.' },
    renovated: { ar: 'مرمّمة.', he: 'משופצת.' },
    needs_work: { ar: 'بحاجة إلى ترميم.', he: 'דורשת שיפוץ.' },
    regular: null,
  };
  if (cond[f.condition]) {
    ar.push(cond[f.condition]!.ar);
    he.push(cond[f.condition]!.he);
  }
  const extrasAr = [f.mamad && 'غرفة آمنة (ممد)', f.parking && 'موقف سيارة', f.balcony && 'شرفة', f.furnished && 'مفروشة'].filter(Boolean);
  const extrasHe = [f.mamad && 'ממ"ד', f.parking && 'חניה', f.balcony && 'מרפסת', f.furnished && 'מרוהטת'].filter(Boolean);
  if (extrasAr.length) {
    ar.push(`تشمل: ${extrasAr.join('، ')}.`);
    he.push(`כוללת: ${extrasHe.join(', ')}.`);
  }
  if (f.entryDate) {
    ar.push(f.entryDate === 'immediate' ? 'الدخول فوري.' : `موعد الدخول: ${f.entryDate.split('-').reverse().join('/')}.`);
    he.push(f.entryDate === 'immediate' ? 'כניסה מיידית.' : `תאריך כניסה: ${f.entryDate.split('-').reverse().join('/')}.`);
  }
  if (f.price) {
    ar.push(f.type === 'sale' ? `السعر المطلوب: ${fmt(f.price)} ₪.` : `الإيجار الشهري: ${fmt(f.price)} ₪.`);
    he.push(f.type === 'sale' ? `מחיר מבוקש: ${fmt(f.price)} ₪.` : `שכר דירה חודשי: ${fmt(f.price)} ₪.`);
  }
  return { titleAr, titleHe, descAr: ar.join(' '), descHe: he.join(' ') };
}

/** Full rule-based draft: structured fields + composed bilingual texts, with discriminatory wording removed. */
export function basicDraft(rawText: string): ListingDraft {
  const fair = checkFairHousing(rawText);
  const fields = parseFields(fair.clean);
  const texts = composeTexts(fields);
  return { ...fields, ...texts, engine: 'basic', removedPhrases: fair.phrases, missing: missingFields(fields) };
}
