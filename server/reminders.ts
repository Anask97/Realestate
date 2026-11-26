/**
 * Rent payment reminders: one Payment row per schedule per month, a paid/unpaid log, and a daily job that
 * sends the reminder — WhatsApp template first, e-mail as the fallback.
 */
import { db, newId, now } from './db';
import { emailConfigured, sendEmail, sendWhatsAppTemplate, whatsappConfigured } from './messaging';
import { dueDateFor, formatDate, periodLabel, periodOf, periodsBetween, reminderSubject, reminderText } from '../shared/reminderText';
import type { Lang, Payment, ReminderSchedule } from '../shared/types';

/** Days before the due date on which the automatic reminder goes out. */
export const REMIND_DAYS_BEFORE = 3;

interface ScheduleRow {
  id: string;
  ownerId: string;
  tenantName: string;
  tenantPhone: string;
  tenantEmail: string;
  propertyLabel: string;
  rentAmount: number;
  dueDay: number;
  lang: Lang;
  active: number;
  startPeriod: string;
}

interface PaymentRow extends Payment {
  autoReminderAt: string | null;
}

/** Creates the missing monthly rows from the schedule's first month up to the current month. */
export function ensurePayments(schedule: ScheduleRow, today = new Date()) {
  if (!schedule.active) return;
  const insert = db.prepare('INSERT OR IGNORE INTO payments (id, scheduleId, period, amount, dueDate) VALUES (?, ?, ?, ?, ?)');
  for (const period of periodsBetween(schedule.startPeriod, periodOf(today))) {
    insert.run(newId(), schedule.id, period, schedule.rentAmount, dueDateFor(period, schedule.dueDay));
  }
}

export function toSchedule(row: ScheduleRow): ReminderSchedule {
  ensurePayments(row);
  const payments = db
    .prepare('SELECT id, scheduleId, period, amount, dueDate, status, paidAt, method, receiptNo, reminderSentAt FROM payments WHERE scheduleId = ? ORDER BY period DESC')
    .all(row.id) as Payment[];
  return {
    id: row.id,
    tenantName: row.tenantName,
    tenantPhone: row.tenantPhone,
    tenantEmail: row.tenantEmail,
    propertyLabel: row.propertyLabel,
    rentAmount: row.rentAmount,
    dueDay: row.dueDay,
    lang: row.lang,
    active: !!row.active,
    startPeriod: row.startPeriod,
    payments,
  };
}

export function schedulesOf(ownerId: string): ReminderSchedule[] {
  const rows = db.prepare('SELECT * FROM reminder_schedules WHERE ownerId = ? ORDER BY createdAt DESC').all(ownerId) as ScheduleRow[];
  return rows.map(toSchedule);
}

export function nextReceiptNo(): string {
  const year = new Date().getFullYear();
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM payments WHERE receiptNo LIKE ?").get(`R-${year}-%`) as { n: number };
  return `R-${year}-${String(n + 1).padStart(5, '0')}`;
}

/** Sends one reminder by e-mail. Returns how it ended so the UI can tell the landlord the truth. */
export async function emailReminder(scheduleId: string, paymentId: string): Promise<'sent' | 'logged' | 'failed' | 'no_email'> {
  const schedule = db.prepare('SELECT * FROM reminder_schedules WHERE id = ?').get(scheduleId) as ScheduleRow | undefined;
  const payment = db.prepare('SELECT * FROM payments WHERE id = ? AND scheduleId = ?').get(paymentId, scheduleId) as PaymentRow | undefined;
  if (!schedule || !payment || !schedule.tenantEmail) return 'no_email';
  const vars = { tenantName: schedule.tenantName, propertyLabel: schedule.propertyLabel, amount: payment.amount, period: payment.period, dueDate: payment.dueDate };
  const status = await sendEmail(schedule.tenantEmail, reminderSubject(vars, schedule.lang), reminderText(vars, schedule.lang));
  if (status === 'sent') db.prepare('UPDATE payments SET reminderSentAt = ? WHERE id = ?').run(now(), paymentId);
  return status;
}

/**
 * Daily job. For every unpaid payment that is due within REMIND_DAYS_BEFORE days (or overdue) and has not had
 * its automatic reminder yet: WhatsApp template if the Cloud API is configured, otherwise e-mail if SMTP is
 * configured and the tenant has an address. With neither configured nothing is sent — the landlord sees the
 * payment as "reminder due" and sends it by hand from the app.
 */
export async function runReminderJob(today = new Date()): Promise<{ checked: number; sent: number }> {
  const schedules = db.prepare('SELECT * FROM reminder_schedules WHERE active = 1').all() as ScheduleRow[];
  const horizon = new Date(today.getTime() + REMIND_DAYS_BEFORE * 86_400_000).toISOString().slice(0, 10);
  let checked = 0;
  let sent = 0;
  for (const schedule of schedules) {
    ensurePayments(schedule, today);
    const due = db.prepare("SELECT * FROM payments WHERE scheduleId = ? AND status = 'unpaid' AND autoReminderAt IS NULL AND dueDate <= ?").all(schedule.id, horizon) as PaymentRow[];
    for (const payment of due) {
      checked++;
      const vars = { tenantName: schedule.tenantName, propertyLabel: schedule.propertyLabel, amount: payment.amount, period: payment.period, dueDate: payment.dueDate };
      const text = reminderText(vars, schedule.lang);
      let status: 'sent' | 'logged' | 'failed' = 'logged';
      if (whatsappConfigured && schedule.tenantPhone) {
        status = await sendWhatsAppTemplate(
          schedule.tenantPhone,
          'rent_reminder',
          schedule.lang,
          [schedule.tenantName, periodLabel(payment.period, schedule.lang), payment.amount.toLocaleString('en-US'), formatDate(payment.dueDate)],
          text,
        );
      }
      if (status !== 'sent' && emailConfigured && schedule.tenantEmail) {
        status = await sendEmail(schedule.tenantEmail, reminderSubject(vars, schedule.lang), text);
      }
      if (status === 'sent') {
        sent++;
        db.prepare('UPDATE payments SET autoReminderAt = ?, reminderSentAt = ? WHERE id = ?').run(now(), now(), payment.id);
      }
    }
  }
  return { checked, sent };
}

export function startReminderJob() {
  const run = () => runReminderJob().catch((err) => console.error('[reminders] job failed', err));
  setTimeout(run, 15_000).unref();
  setInterval(run, 6 * 3_600_000).unref();
}
