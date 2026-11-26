/**
 * Fair-housing filter.
 *
 * Finds wording that restricts a home to — or excludes — people by nationality, ethnicity or religion
 * ("Arabs only", "Jews only", "religious only"...) in Arabic, Hebrew and English. The phrase is removed
 * from the ad and reported to the admin. This runs on the user's text and again on whatever the AI wrote.
 */

// Group words. Arabic entries are written without the definite article; the patterns allow ال / لل / ل prefixes.
const AR_GROUPS = [
  'عرب', 'عربي', 'عربية', 'يهود', 'يهودي', 'يهودية', 'مسلمين', 'مسلمون', 'مسلم', 'مسيحيين', 'مسيحيون', 'مسيحي',
  'دروز', 'درزي', 'بدو', 'بدوي', 'متدينين', 'متدينون', 'متدين', 'علمانيين', 'علماني', 'حريديم', 'روس', 'اثيوبيين',
  'شركس', 'اجانب', 'سودانيين', 'ارتريين',
];
const HE_GROUPS = [
  'ערבים', 'ערבי', 'ערביות', 'יהודים', 'יהודי', 'יהודיות', 'מוסלמים', 'מוסלמי', 'נוצרים', 'נוצרי', 'דרוזים', 'דרוזי',
  'בדואים', 'בדואי', 'דתיים', 'דתי', 'חרדים', 'חרדי', 'חילונים', 'חילוני', 'רוסים', 'אתיופים', "צ'רקסים", 'זרים',
  'סודנים', 'אריתראים', 'שומרי שבת', 'שומרי מסורת', 'בני המגזר', 'מגזר ערבי', 'מגזר יהודי',
];
const EN_GROUPS = ['arabs?', 'jews?', 'jewish', 'muslims?', 'christians?', 'druze', 'bedouins?', 'religious', 'secular', 'haredi'];

const ar = `(?:${AR_GROUPS.join('|')})`;
const arGroup = `(?:لل|ال|ل)?${ar}(?:\\s+(?:و|أو|او)\\s*(?:لل|ال|ل)?${ar})?`;
const he = `(?:${HE_GROUPS.join('|')})`;
const heGroup = `(?:ל|ה|ול|לה)?${he}(?:\\s+(?:ו|או\\s+)(?:ל|ה)?${he})?`;
const en = `(?:${EN_GROUPS.join('|')})`;

// (?<![\p{L}]) / (?![\p{L}]) stand in for \b, which does not work for Arabic or Hebrew letters.
const B = '(?<![\\p{L}])';
const E = '(?![\\p{L}])';

const PATTERNS: RegExp[] = [
  // Arabic: "للعرب فقط", "فقط لليهود", "حصرياً للمتدينين"
  new RegExp(`${B}${arGroup}\\s+(?:فقط|بس|حصرا|حصريا|حصراً|حصرياً)${E}`, 'gu'),
  new RegExp(`${B}(?:فقط|بس|حصرا|حصريا|حصراً|حصرياً)\\s+${arGroup}${E}`, 'gu'),
  // Arabic exclusions: "بدون عرب", "ممنوع لليهود", "لا نؤجر للعرب", "مش للمتدينين"
  new RegExp(`${B}(?:بدون|بلا|ممنوع|يمنع|لا\\s+نؤجر|لا\\s+نأجر|ما\\s+بنأجر|مش|ليس|غير\\s+مناسب|لا\\s+يناسب)\\s+${arGroup}${E}`, 'gu'),
  // Hebrew: "לערבים בלבד", "רק ליהודים", "מתאים לדתיים בלבד"
  new RegExp(`${B}${heGroup}\\s+(?:בלבד|רק)${E}`, 'gu'),
  new RegExp(`${B}(?:רק|אך\\s+ורק|בלעדית)\\s+${heGroup}${E}`, 'gu'),
  // Hebrew exclusions: "לא לערבים", "ללא יהודים", "לא משכירים לערבים"
  new RegExp(`${B}(?:לא|ללא|בלי|אין\\s+כניסה|לא\\s+משכירים|לא\\s+מתאים)\\s+${heGroup}${E}`, 'gu'),
  // English
  new RegExp(`\\b${en}\\s+only\\b`, 'giu'),
  new RegExp(`\\bonly\\s+(?:for\\s+)?${en}\\b`, 'giu'),
  new RegExp(`\\bno\\s+${en}\\b`, 'giu'),
];

function normalize(text: string): string {
  return text
    .replace(/[ً-ْٰـ]/g, '') // Arabic diacritics + tatweel
    .replace(/[أإآ]/g, 'ا')
    .replace(/[׳’`´]/g, "'");
}

export interface FairHousingResult {
  clean: string;
  phrases: string[];
  flagged: boolean;
}

export function checkFairHousing(text: string): FairHousingResult {
  if (!text) return { clean: text ?? '', phrases: [], flagged: false };
  const normalized = normalize(text);
  const phrases: string[] = [];
  let clean = normalized;
  for (const pattern of PATTERNS) {
    clean = clean.replace(pattern, (match) => {
      phrases.push(match.trim());
      return ' ';
    });
  }
  if (phrases.length === 0) return { clean: text, phrases, flagged: false };
  clean = clean
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([،,.!؟?])/g, '$1')
    .replace(/([،,])\s*([،,.])/g, '$2')
    .replace(/^[\s،,.\-–]+/gm, '')
    .trim();
  return { clean, phrases: [...new Set(phrases)], flagged: true };
}

/** Runs the filter over several texts and merges what was found. */
export function checkFairHousingAll(texts: string[]): { clean: string[]; phrases: string[]; flagged: boolean } {
  const results = texts.map(checkFairHousing);
  const phrases = [...new Set(results.flatMap((r) => r.phrases))];
  return { clean: results.map((r) => r.clean), phrases, flagged: phrases.length > 0 };
}
