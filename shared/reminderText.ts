import type { Lang } from './types';

const MONTHS: Record<Lang, string[]> = {
  ar: ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'],
  he: ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'],
};

/** "2026-11" → "تشرين الثاني 2026" / "נובמבר 2026" */
export function periodLabel(period: string, lang: Lang): string {
  const [year, month] = period.split('-').map(Number);
  return `${MONTHS[lang][month - 1] ?? period} ${year}`;
}

/** "2026-11-05" → "05/11/2026" */
export const formatDate = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');

export interface ReminderVars {
  tenantName: string;
  propertyLabel: string;
  amount: number;
  period: string;
  dueDate: string;
}

/**
 * The reminder wording. It doubles as the body of the WhatsApp template "rent_reminder"
 * ({{1}} tenant, {{2}} month, {{3}} amount, {{4}} due date) and as the e-mail fallback text.
 */
export function reminderText(v: ReminderVars, lang: Lang): string {
  const amount = v.amount.toLocaleString('en-US');
  if (lang === 'he') {
    const property = v.propertyLabel ? ` (${v.propertyLabel})` : '';
    return `שלום ${v.tenantName}, תזכורת ידידותית: שכר הדירה${property} עבור ${periodLabel(v.period, 'he')} בסך ${amount} ₪ לתשלום עד ${formatDate(v.dueDate)}. תודה רבה!`;
  }
  const property = v.propertyLabel ? ` (${v.propertyLabel})` : '';
  return `مرحباً ${v.tenantName}، تذكير ودّي: إيجار${property} شهر ${periodLabel(v.period, 'ar')} بمبلغ ${amount} ₪ مستحق حتى ${formatDate(v.dueDate)}. شكراً لك!`;
}

export function reminderSubject(v: ReminderVars, lang: Lang): string {
  return lang === 'he' ? `תזכורת: שכר דירה ${periodLabel(v.period, 'he')}` : `تذكير: إيجار ${periodLabel(v.period, 'ar')}`;
}

/** Due date for a period, clamping the due day to the month's length (31 → 28/29/30). */
export function dueDateFor(period: string, dueDay: number): string {
  const [year, month] = period.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${period}-${String(Math.min(Math.max(1, dueDay), lastDay)).padStart(2, '0')}`;
}

export function periodOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function nextPeriod(period: string): string {
  const [year, month] = period.split('-').map(Number);
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
}

/** All periods from `start` to `end`, inclusive. Capped so a bad start date cannot create years of rows. */
export function periodsBetween(start: string, end: string, cap = 36): string[] {
  const out: string[] = [];
  for (let p = start; p <= end && out.length < cap; p = nextPeriod(p)) out.push(p);
  return out;
}
