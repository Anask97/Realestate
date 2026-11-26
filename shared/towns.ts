import type { Lang } from './types';

export interface Town {
  id: string;
  ar: string;
  he: string;
  en: string;
  /** Extra spellings used to recognise the town in free text (dialect, typos, old names). */
  aliases: string[];
}

/** Launch towns. To add a town: add a row here, then fill its RentBaseline rows in the admin. */
export const TOWNS: Town[] = [
  { id: 'haifa', ar: 'حيفا', he: 'חיפה', en: 'Haifa', aliases: ['حيفا', 'חיפה', 'haifa'] },
  { id: 'nahariya', ar: 'نهاريا', he: 'נהריה', en: 'Nahariya', aliases: ['نهاريا', 'نهريا', 'נהריה', 'נהרייה', 'nahariya'] },
  { id: 'majd_al_krum', ar: 'مجد الكروم', he: "מג'ד אל-כרום", en: 'Majd al-Krum', aliases: ['مجد الكروم', 'مجدالكروم', 'المجد', "מג'ד אל-כרום", "מג'ד אל כרום", 'מגד אל כרום', 'מג׳ד אל-כרום', 'majd'] },
  { id: 'karmiel', ar: 'كرميئيل', he: 'כרמיאל', en: 'Karmiel', aliases: ['كرميئيل', 'كرمئيل', 'كرميل', 'كرمييل', 'כרמיאל', 'karmiel'] },
  { id: 'sakhnin', ar: 'سخنين', he: "סח'נין", en: 'Sakhnin', aliases: ['سخنين', "סח'נין", 'סחנין', 'סכנין', 'סח׳נין', 'sakhnin'] },
  { id: 'nazareth', ar: 'الناصرة', he: 'נצרת', en: 'Nazareth', aliases: ['الناصرة', 'الناصره', 'ناصرة', 'נצרת', 'nazareth'] },
  { id: 'shefa_amr', ar: 'شفاعمرو', he: 'שפרעם', en: 'Shefa-Amr', aliases: ['شفاعمرو', 'شفا عمرو', 'شفا-عمرو', 'שפרעם', 'שפרעאם', 'shefa'] },
  { id: 'tamra', ar: 'طمرة', he: 'טמרה', en: 'Tamra', aliases: ['طمرة', 'طمره', 'טמרה', 'tamra'] },
  { id: 'akko', ar: 'عكا', he: 'עכו', en: 'Akko', aliases: ['عكا', 'عكّا', 'עכו', 'akko', 'acre'] },
  { id: 'nof_hagalil', ar: 'نوف هجليل', he: 'נוף הגליל', en: 'Nof HaGalil', aliases: ['نوف هجليل', 'نوف هچليل', 'نوف هغليل', 'نتسيرت عيليت', 'الناصرة العليا', 'נוף הגליל', 'נצרת עילית', 'nof hagalil'] },
  { id: 'arraba', ar: 'عرابة', he: 'עראבה', en: 'Arraba', aliases: ['عرابة', 'عرابه', 'عرّابة', 'עראבה', 'עראבה', 'arraba'] },
  { id: 'deir_al_asad', ar: 'دير الأسد', he: 'דיר אל-אסד', en: 'Deir al-Asad', aliases: ['دير الأسد', 'دير الاسد', 'ديرالاسد', 'דיר אל-אסד', 'דיר אל אסד', 'deir al-asad'] },
];

export const TOWN_IDS = TOWNS.map((t) => t.id);

export function townById(id: string | null | undefined): Town | undefined {
  return TOWNS.find((t) => t.id === id);
}

export function townName(id: string | null | undefined, lang: Lang): string {
  const t = townById(id);
  if (!t) return id ?? '';
  return lang === 'he' ? t.he : t.ar;
}

/** Finds the first known town mentioned in free text (Arabic, Hebrew or Latin). */
export function findTownInText(text: string): string | null {
  const hay = normalizeForMatch(text);
  let best: { id: string; index: number; len: number } | null = null;
  for (const town of TOWNS) {
    for (const alias of town.aliases) {
      const needle = normalizeForMatch(alias);
      const index = hay.indexOf(needle);
      if (index === -1) continue;
      // Prefer the longest alias so "الناصرة العليا" wins over "الناصرة".
      if (!best || needle.length > best.len || (needle.length === best.len && index < best.index)) {
        best = { id: town.id, index, len: needle.length };
      }
    }
  }
  return best?.id ?? null;
}

/** Lower-cases, strips Arabic diacritics/tatweel and unifies letter variants and Hebrew quote marks. */
export function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[ً-ْٰـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[׳’`´]/g, "'")
    .replace(/[״“”]/g, '"')
    .replace(/\s+/g, ' ');
}
