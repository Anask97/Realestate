/** Israeli mobile numbers. Stored as E.164 digits without "+", e.g. 972521234567. */

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function toLatinDigits(text: string): string {
  return text.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
}

export function normalizePhone(input: string): string | null {
  let digits = toLatinDigits(String(input ?? '')).replace(/\D/g, '');
  if (digits.startsWith('00972')) digits = digits.slice(2);
  if (digits.startsWith('972')) digits = '0' + digits.slice(3);
  if (digits.length === 9 && digits.startsWith('5')) digits = '0' + digits;
  if (!/^05\d{8}$/.test(digits)) return null;
  return '972' + digits.slice(1);
}

/** 972521234567 → 052-123-4567 */
export function formatPhone(e164: string): string {
  const m = /^972(\d{2})(\d{3})(\d{4})$/.exec(e164 ?? '');
  return m ? `0${m[1]}-${m[2]}-${m[3]}` : e164;
}

export function maskPhone(e164: string): string {
  const m = /^972(\d{2})(\d{3})(\d{4})$/.exec(e164 ?? '');
  return m ? `0${m[1]}-•••-${m[3]}` : '•••';
}
