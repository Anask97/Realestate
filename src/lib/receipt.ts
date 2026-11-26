import { formatPhone } from '../../shared/phone';
import { formatDate, periodLabel } from '../../shared/reminderText';
import type { Payment, ReminderSchedule } from '../../shared/types';

/**
 * Rent receipt as a PDF, generated in the browser.
 *
 * The page is drawn on a <canvas> — the browser shapes Arabic and Hebrew and handles mixed right-to-left /
 * number text correctly, which PDF text libraries do not — and the resulting JPEG is wrapped in a minimal
 * one-page PDF (a JPEG can be embedded as-is with the DCTDecode filter, so no PDF library is needed).
 */

const A4 = { w: 595.28, h: 841.89 }; // points
const SCALE = 2.5; // ≈180 dpi
const W = Math.round(A4.w * SCALE);
const H = Math.round(A4.h * SCALE);
const AR = '"Noto Kufi Arabic Variable", "Heebo Variable", sans-serif';
const HE = '"Heebo Variable", "Noto Kufi Arabic Variable", sans-serif';

/** Wraps JPEG bytes in a single-page A4 PDF. */
export function jpegToPdf(jpeg: Uint8Array, width: number, height: number): Blob {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (chunk: string | Uint8Array) => {
    const bytes = typeof chunk === 'string' ? enc.encode(chunk) : chunk;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, body: string, stream?: Uint8Array) => {
    offsets[id] = length;
    push(`${id} 0 obj\n${body}\n`);
    if (stream) {
      push('stream\n');
      push(stream);
      push('\nendstream\n');
    }
    push('endobj\n');
  };

  push('%PDF-1.4\n%âãÏÓ\n');
  const content = enc.encode(`q ${A4.w} 0 0 ${A4.h} 0 0 cm /Im0 Do Q`);
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4.w} ${A4.h}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  object(4, `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
  object(5, `<< /Length ${content.length} >>`, content);

  const xref = length;
  push(`xref\n0 6\n0000000000 65535 f \n`);
  for (let id = 1; id <= 5; id++) push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}

export interface ReceiptData {
  schedule: Pick<ReminderSchedule, 'tenantName' | 'propertyLabel'>;
  payment: Payment;
  landlordName: string;
  landlordPhone: string;
  brand: { ar: string; he: string };
}

async function drawReceipt(data: ReceiptData): Promise<HTMLCanvasElement> {
  // Make sure both typefaces are ready before measuring or drawing.
  await Promise.all([document.fonts.load(`700 40px ${AR}`, 'إيصال'), document.fonts.load(`400 40px ${AR}`, 'إيصال'), document.fonts.load(`700 40px ${HE}`, 'קבלה'), document.fonts.load(`400 40px ${HE}`, 'קבלה')]).catch(() => {});

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const u = SCALE; // 1pt
  const margin = 48 * u;
  const right = W - margin;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.direction = 'rtl';
  ctx.textBaseline = 'alphabetic';

  // Header band
  ctx.fillStyle = '#2b3420';
  ctx.fillRect(0, 0, W, 118 * u);
  ctx.fillStyle = '#f5a31a';
  ctx.fillRect(0, 118 * u, W, 4 * u);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fbf9f4';
  ctx.font = `700 ${26 * u}px ${AR}`;
  ctx.fillText('إيصال دفع إيجار', right, 56 * u);
  ctx.font = `700 ${22 * u}px ${HE}`;
  ctx.fillText('קבלה על תשלום שכר דירה', right, 92 * u);
  ctx.textAlign = 'left';
  ctx.font = `700 ${20 * u}px ${AR}`;
  ctx.fillStyle = '#f5a31a';
  ctx.fillText(`${data.brand.ar} | ${data.brand.he}`, margin, 56 * u);
  ctx.direction = 'ltr';
  ctx.font = `400 ${12 * u}px ${HE}`;
  ctx.fillStyle = '#d5dcc6';
  ctx.fillText(data.payment.receiptNo ?? '', margin, 88 * u);
  ctx.direction = 'rtl';

  // Amount
  let y = 190 * u;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#6e6757';
  ctx.font = `400 ${13 * u}px ${AR}`;
  ctx.fillText('المبلغ المدفوع  ·  הסכום ששולם', right, y);
  y += 46 * u;
  ctx.fillStyle = '#1d2218';
  ctx.font = `700 ${40 * u}px ${HE}`;
  ctx.direction = 'ltr';
  ctx.fillText(`₪${data.payment.amount.toLocaleString('en-US')}`, right, y);
  ctx.direction = 'rtl';

  // Rows: Arabic label / Hebrew label on the right, value on the left
  const rows: Array<[string, string, string, boolean?]> = [
    ['عن شهر', 'עבור חודש', `${periodLabel(data.payment.period, 'ar')}  ·  ${periodLabel(data.payment.period, 'he')}`],
    ['تاريخ الدفع', 'תאריך התשלום', formatDate(data.payment.paidAt), true],
    ['تاريخ الاستحقاق', 'מועד התשלום', formatDate(data.payment.dueDate), true],
    ['المستأجر', 'השוכר', data.schedule.tenantName],
    ['العقار', 'הנכס', data.schedule.propertyLabel || '—'],
    ['طريقة الدفع', 'אמצעי תשלום', data.payment.method || '—'],
    ['المؤجّر', 'המשכיר', data.landlordName || '—'],
    ['هاتف المؤجّر', 'טלפון המשכיר', formatPhone(data.landlordPhone), true],
  ];
  y += 44 * u;
  for (const [ar, he, value, ltr] of rows) {
    ctx.strokeStyle = '#ebe5d6';
    ctx.lineWidth = u;
    ctx.beginPath();
    ctx.moveTo(margin, y);
    ctx.lineTo(right, y);
    ctx.stroke();
    y += 30 * u;
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';
    ctx.fillStyle = '#1d2218';
    ctx.font = `700 ${13 * u}px ${AR}`;
    ctx.fillText(ar, right, y);
    const arWidth = ctx.measureText(ar).width;
    ctx.fillStyle = '#8f8672';
    ctx.font = `400 ${12 * u}px ${HE}`;
    ctx.fillText(he, right - arWidth - 10 * u, y);
    ctx.textAlign = 'left';
    ctx.direction = ltr ? 'ltr' : 'rtl';
    ctx.fillStyle = '#1d2218';
    ctx.font = `400 ${14 * u}px ${AR}`;
    ctx.fillText(value, margin, y, W * 0.5);
    y += 18 * u;
  }

  // Signature + footer
  y += 60 * u;
  ctx.direction = 'rtl';
  ctx.strokeStyle = '#b8ae97';
  ctx.beginPath();
  ctx.moveTo(right - 190 * u, y);
  ctx.lineTo(right, y);
  ctx.stroke();
  ctx.textAlign = 'right';
  ctx.fillStyle = '#6e6757';
  ctx.font = `400 ${11 * u}px ${AR}`;
  ctx.fillText('توقيع المؤجّر  ·  חתימת המשכיר', right, y + 20 * u);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#8f8672';
  ctx.font = `400 ${10 * u}px ${AR}`;
  ctx.fillText('هذا الإيصال صادر عن المؤجّر بواسطة داري، وهو تأكيد استلام دفعة وليس فاتورة ضريبية.', W / 2, H - 62 * u);
  ctx.font = `400 ${10 * u}px ${HE}`;
  ctx.fillText('קבלה זו הופקה על ידי המשכיר באמצעות דארי. היא אישור על קבלת תשלום ואינה חשבונית מס.', W / 2, H - 44 * u);
  return canvas;
}

export async function receiptPdf(data: ReceiptData): Promise<Blob> {
  const canvas = await drawReceipt(data);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', 0.92));
  return jpegToPdf(new Uint8Array(await blob.arrayBuffer()), canvas.width, canvas.height);
}

export async function downloadReceipt(data: ReceiptData): Promise<void> {
  const pdf = await receiptPdf(data);
  const url = URL.createObjectURL(pdf);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${data.payment.receiptNo ?? 'receipt'}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
