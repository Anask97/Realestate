import fs from 'node:fs';
import path from 'node:path';
import { Router, type Request } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { z } from 'zod';
import { draftListing } from './ai';
import { loginOwner, logoutOwner, rateLimit, requestOtp, requireOwner, verifyOtp } from './auth';
import { handleBotEvent, loadSession, resetSession } from './bot';
import { aiEngine, config, otpDemo } from './config';
import { PRIVATE_UPLOADS, db, getSetting, json, newId, now } from './db';
import { DraftInput, ListingInput, createListing, estimate, getRow, listingUrl, searchListings, toListing, type ListingRow } from './listings';
import { emailConfigured } from './messaging';
import { photoUrl, savePhoto } from './photos';
import { emailReminder, nextReceiptNo, schedulesOf, toSchedule } from './reminders';
import { normalizePhone } from '../shared/phone';
import { periodOf } from '../shared/reminderText';
import { TOWN_IDS } from '../shared/towns';
import { INCOME_RANGES, type Bi, type Lang, type PriceItem, type PublicConfig, type PublicPassport, type TenantProfile } from '../shared/types';
import type { BotEvent } from '../shared/bot';

export const api = Router();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024, files: 1 } });
const langOf = (value: unknown): Lang => (value === 'he' ? 'he' : 'ar');
export const baseUrl = (req: Request) => config.publicUrl || `${req.protocol}://${req.get('host')}`;
const HOUR = 3_600_000;

// ───────────── config & auth ─────────────

api.get('/config', (_req, res) => {
  const body: PublicConfig = {
    brand: getSetting<Bi>('brand'),
    whatsappNumber: getSetting<string>('whatsappNumber'),
    prices: getSetting<PriceItem[]>('prices'),
    otpDemo,
    aiEngine,
  };
  res.json(body);
});

api.get('/me', (req, res) => {
  res.json({ owner: req.owner ? { phone: req.owner.phone, name: req.owner.name } : null, isAdmin: !!req.isAdmin });
});

api.post('/auth/otp/request', rateLimit('otp-request', 10, HOUR), async (req, res) => {
  const phone = normalizePhone(req.body?.phone);
  if (!phone) return void res.status(400).json({ error: 'bad_phone' });
  const result = await requestOtp(phone, langOf(req.body?.lang));
  if (!result.ok) return void res.status(result.error === 'throttled' ? 429 : 502).json({ error: result.error });
  res.json({ ok: true, devCode: result.devCode });
});

api.post('/auth/otp/verify', rateLimit('otp-verify', 30, HOUR), (req, res) => {
  const phone = normalizePhone(req.body?.phone);
  const code = String(req.body?.code ?? '').replace(/\D/g, '');
  if (!phone || !verifyOtp(phone, code)) return void res.status(400).json({ error: 'bad_code' });
  const owner = loginOwner(res, phone);
  res.json({ owner: { phone: owner.phone, name: owner.name } });
});

api.post('/auth/logout', (req, res) => {
  logoutOwner(req, res);
  res.json({ ok: true });
});

// ───────────── listings ─────────────

const bool = (v: unknown) => v === '1' || v === 'true';
const numberOf = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

api.get('/listings', (req, res) => {
  const q = req.query;
  const rows = searchListings({
    town: TOWN_IDS.includes(String(q.town)) ? String(q.town) : undefined,
    type: String(q.type ?? ''),
    minPrice: numberOf(q.minPrice),
    maxPrice: numberOf(q.maxPrice),
    minRooms: numberOf(q.minRooms),
    minSqm: numberOf(q.minSqm),
    mamad: bool(q.mamad),
    parking: bool(q.parking),
    elevator: bool(q.elevator),
    furnished: bool(q.furnished),
    verified: bool(q.verified),
    mortgage: String(q.mortgage ?? ''),
  });
  res.json({ listings: rows.map((row) => toListing(row)) });
});

api.get('/my/listings', requireOwner, (req, res) => {
  const rows = db.prepare('SELECT * FROM listings WHERE ownerId = ? ORDER BY createdAt DESC').all(req.owner!.id) as ListingRow[];
  res.json({ listings: rows.map((row) => ({ ...toListing(row), previewUrl: listingUrl(row, '') })) });
});

api.get('/listings/:id', (req, res) => {
  const row = getRow(req.params.id);
  const isOwner = !!row && !!req.owner && row.ownerId === req.owner.id;
  const hasToken = !!row && req.query.k === row.previewToken;
  // Listings that are not live are visible only to their owner, the admin, or via the private preview link.
  if (!row || (row.status !== 'active' && !isOwner && !hasToken && !req.isAdmin)) return void res.status(404).json({ error: 'not_found' });
  res.json({ listing: { ...toListing(row, { withEstimate: true }), isOwner } });
});

api.post('/listings', requireOwner, rateLimit('listing-create', 10, HOUR), (req, res) => {
  const parsed = ListingInput.safeParse(req.body?.listing);
  if (!parsed.success) return void res.status(400).json({ error: 'invalid', fields: parsed.error.issues.map((i) => i.path.join('.')) });
  const row = createListing({
    ownerId: req.owner!.id,
    input: parsed.data,
    photoIds: Array.isArray(req.body?.photoIds) ? req.body.photoIds.map(String) : [],
    rawText: String(req.body?.rawText ?? ''),
    removedPhrases: Array.isArray(req.body?.removedPhrases) ? req.body.removedPhrases.map(String).slice(0, 10) : [],
    source: 'form',
  });
  res.json({ id: row.id, url: listingUrl(row, ''), flagged: json<string[]>(row.flagDiscrimination, []).length > 0 });
});

api.post('/listings/:id/report', rateLimit('report', 10, HOUR), (req, res) => {
  const row = getRow(String(req.params.id));
  const reason = String(req.body?.reason ?? '').slice(0, 40);
  if (!row || !reason) return void res.status(400).json({ error: 'invalid' });
  db.prepare('INSERT INTO reports (id, listingId, reason, details, reporterPhone, createdAt) VALUES (?, ?, ?, ?, ?, ?)').run(
    newId(),
    row.id,
    reason,
    String(req.body?.details ?? '').slice(0, 1000),
    normalizePhone(req.body?.phone) ?? '',
    now(),
  );
  res.json({ ok: true });
});

// ───────────── uploads & AI ─────────────

api.post('/uploads/photo', rateLimit('photo-upload', 60, HOUR), upload.single('file'), async (req, res) => {
  if (!req.file) return void res.status(400).json({ error: 'no_file' });
  try {
    const photo = await savePhoto(req.file.buffer);
    res.json({ id: photo.id, ...photoUrl(photo.id) });
  } catch {
    res.status(400).json({ error: 'not_an_image' });
  }
});

api.post('/ai/draft', rateLimit('ai-draft', 30, HOUR), async (req, res) => {
  const text = String(req.body?.text ?? '').trim();
  if (text.length < 3) return void res.status(400).json({ error: 'empty' });
  const photoIds = Array.isArray(req.body?.photoIds) ? req.body.photoIds.map(String).slice(0, 10) : [];
  res.json({ draft: await draftListing(text, photoIds) });
});

// ───────────── leads ─────────────

const LeadInput = z.object({
  name: z.string().trim().min(2).max(80),
  role: z.enum(['landlord', 'tenant', 'buyer', 'agent', 'developer', '']).default(''),
  town: z.string().trim().max(60).default(''),
  note: z.string().trim().max(1000).default(''),
  source: z.string().trim().max(60).default('landing'),
  channel: z.string().trim().max(40).default('direct'),
  extra: z.record(z.string().max(40), z.string().max(200)).default({}),
});

api.post('/leads', rateLimit('lead', 12, HOUR), (req, res) => {
  const phone = normalizePhone(req.body?.phone);
  const parsed = LeadInput.safeParse(req.body);
  if (!phone || !parsed.success) return void res.status(400).json({ error: !phone ? 'bad_phone' : 'invalid' });
  const lead = parsed.data;
  db.prepare('INSERT INTO leads (id, name, phone, role, town, note, source, channel, extra, lang, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
    newId(),
    lead.name,
    phone,
    lead.role,
    lead.town,
    lead.note,
    lead.source,
    lead.channel || 'direct',
    JSON.stringify(lead.extra),
    langOf(req.body?.lang),
    now(),
  );
  res.json({ ok: true });
});

// ───────────── tools ─────────────

const EstimateInput = z.object({
  town: z.enum(TOWN_IDS as [string, ...string[]]),
  rooms: z.number().min(1).max(12),
  sqm: z.number().positive().max(2000).nullable(),
  condition: z.enum(['new', 'renovated', 'regular', 'needs_work']),
  floor: z.number().int().min(-2).max(60).nullable(),
  elevator: z.boolean(),
  mamad: z.boolean(),
  parking: z.boolean(),
  furnished: z.boolean(),
  balcony: z.boolean(),
});

api.post('/tools/estimate', (req, res) => {
  const parsed = EstimateInput.safeParse(req.body);
  if (!parsed.success) return void res.json({ result: { ok: false, reason: 'bad_input' } });
  res.json({ result: estimate(parsed.data) });
});

// ───────────── bot (in-app chat simulator) ─────────────

const BotEventInput = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string().min(1).max(2000) }),
  z.object({ type: z.literal('image'), photoId: z.string().max(40) }),
  z.object({ type: z.literal('audio') }),
  z.object({ type: z.literal('button'), id: z.string().max(40) }),
  z.object({ type: z.literal('draft'), draft: z.any() }),
]);

api.post('/bot/message', rateLimit('bot', 240, HOUR), async (req, res) => {
  const sessionId = String(req.body?.sessionId ?? '');
  const parsed = BotEventInput.safeParse(req.body?.event);
  if (!/^[a-f0-9]{16,40}$/.test(sessionId) || !parsed.success) return void res.status(400).json({ error: 'invalid' });
  const id = `web:${sessionId}`;
  if (req.body?.reset) resetSession(id);

  let event = parsed.data as BotEvent;
  if (event.type === 'draft') {
    // A draft edited in the browser is validated like any other listing input before the bot accepts it.
    const fields = DraftInput.safeParse(event.draft);
    if (!fields.success) return void res.status(400).json({ error: 'invalid_draft' });
    event = { type: 'draft', draft: { ...fields.data, removedPhrases: [], engine: event.draft?.engine === 'claude' ? 'claude' : 'basic', missing: [] } };
  }

  const session = loadSession(id, 'web', langOf(req.body?.lang), null);
  // The chat inherits a phone that was already verified on this device, and never trusts one from the client.
  const before = { ...session, phone: req.owner?.phone ?? null };
  if (event.type === 'draft' && session.draft) event.draft.removedPhrases = session.draft.removedPhrases;
  const result = await handleBotEvent(before, event, baseUrl(req));
  // Verifying the phone inside the chat also signs the device in.
  if (result.session.phone && result.session.phone !== before.phone) loginOwner(res, result.session.phone);
  res.json({ replies: result.replies, state: result.session.state, lang: result.session.lang });
});

// ───────────── tenant passport ─────────────

interface ProfileRow {
  id: string;
  ownerId: string;
  name: string;
  idLast4: string;
  job: string;
  incomeRange: string;
  familySize: number | null;
  refs: string;
  documents: string;
  status: TenantProfile['status'];
  shareToken: string | null;
  reviewNote: string;
  reviewedAt: string | null;
}
export interface StoredDoc {
  id: string;
  name: string;
  size: number;
  mime: string;
  file: string;
}

export function toProfile(row: ProfileRow): TenantProfile {
  return {
    id: row.id,
    name: row.name,
    idLast4: row.idLast4,
    job: row.job,
    incomeRange: row.incomeRange as TenantProfile['incomeRange'],
    familySize: row.familySize,
    references: json(row.refs, []),
    documents: json<StoredDoc[]>(row.documents, []).map(({ id, name, size }) => ({ id, name, size })),
    status: row.status,
    shareToken: row.status === 'verified' ? row.shareToken : null,
    reviewNote: row.reviewNote,
    reviewedAt: row.reviewedAt,
  };
}

function profileOf(ownerId: string): ProfileRow {
  const existing = db.prepare('SELECT * FROM tenant_profiles WHERE ownerId = ?').get(ownerId) as ProfileRow | undefined;
  if (existing) return existing;
  db.prepare('INSERT INTO tenant_profiles (id, ownerId, createdAt, updatedAt) VALUES (?, ?, ?, ?)').run(newId(), ownerId, now(), now());
  return db.prepare('SELECT * FROM tenant_profiles WHERE ownerId = ?').get(ownerId) as ProfileRow;
}

const ProfileInput = z.object({
  name: z.string().trim().min(2).max(80),
  // Only the last four digits are ever collected — the full ID number is never stored.
  idLast4: z.string().regex(/^\d{4}$/),
  job: z.string().trim().max(120),
  incomeRange: z.enum(INCOME_RANGES),
  familySize: z.number().int().min(1).max(20),
  references: z.array(z.object({ name: z.string().trim().max(80), phone: z.string().trim().max(20), relation: z.string().trim().max(80) })).max(3),
});

api.get('/my/passport', requireOwner, (req, res) => res.json({ profile: toProfile(profileOf(req.owner!.id)) }));

api.put('/my/passport', requireOwner, (req, res) => {
  const row = profileOf(req.owner!.id);
  if (row.status === 'submitted' || row.status === 'verified') return void res.status(409).json({ error: 'locked' });
  const parsed = ProfileInput.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'invalid', fields: parsed.error.issues.map((i) => String(i.path[0])) });
  const p = parsed.data;
  db.prepare("UPDATE tenant_profiles SET name = ?, idLast4 = ?, job = ?, incomeRange = ?, familySize = ?, refs = ?, status = ?, updatedAt = ? WHERE id = ?").run(
    p.name,
    p.idLast4,
    p.job,
    p.incomeRange,
    p.familySize,
    JSON.stringify(p.references.filter((r) => r.name)),
    req.body?.submit ? 'submitted' : 'draft',
    now(),
    row.id,
  );
  res.json({ profile: toProfile(profileOf(req.owner!.id)) });
});

const DOC_TYPES: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

api.post('/my/passport/documents', requireOwner, rateLimit('doc-upload', 30, HOUR), upload.single('file'), async (req, res) => {
  const row = profileOf(req.owner!.id);
  if (row.status === 'submitted' || row.status === 'verified') return void res.status(409).json({ error: 'locked' });
  const file = req.file;
  const ext = file ? DOC_TYPES[file.mimetype] : undefined;
  if (!file || !ext) return void res.status(400).json({ error: 'bad_type' });
  // Check the content really is what the browser claims.
  const isPdf = ext === 'pdf' && file.buffer.subarray(0, 5).toString('latin1') === '%PDF-';
  const isImage = ext !== 'pdf' && (await sharp(file.buffer).metadata().then(() => true, () => false));
  if (!isPdf && !isImage) return void res.status(400).json({ error: 'bad_type' });

  const docs = json<StoredDoc[]>(row.documents, []);
  if (docs.length >= 6) return void res.status(400).json({ error: 'too_many' });
  const id = newId(12);
  const stored = `${id}.${ext}`;
  fs.writeFileSync(path.join(PRIVATE_UPLOADS, stored), file.buffer, { mode: 0o600 });
  docs.push({ id, name: Buffer.from(file.originalname, 'latin1').toString('utf8').slice(0, 120), size: file.size, mime: file.mimetype, file: stored });
  db.prepare('UPDATE tenant_profiles SET documents = ?, updatedAt = ? WHERE id = ?').run(JSON.stringify(docs), now(), row.id);
  res.json({ profile: toProfile(profileOf(req.owner!.id)) });
});

api.delete('/my/passport/documents/:docId', requireOwner, (req, res) => {
  const row = profileOf(req.owner!.id);
  if (row.status === 'submitted' || row.status === 'verified') return void res.status(409).json({ error: 'locked' });
  const docs = json<StoredDoc[]>(row.documents, []);
  const doc = docs.find((d) => d.id === req.params.docId);
  if (doc) fs.rmSync(path.join(PRIVATE_UPLOADS, doc.file), { force: true });
  db.prepare('UPDATE tenant_profiles SET documents = ?, updatedAt = ? WHERE id = ?').run(JSON.stringify(docs.filter((d) => d.id !== req.params.docId)), now(), row.id);
  res.json({ profile: toProfile(profileOf(req.owner!.id)) });
});

/** Re-opens a submitted/verified passport for editing. The share link stops working until it is verified again. */
api.post('/my/passport/reopen', requireOwner, (req, res) => {
  const row = profileOf(req.owner!.id);
  db.prepare("UPDATE tenant_profiles SET status = 'draft', shareToken = NULL, updatedAt = ? WHERE id = ?").run(now(), row.id);
  res.json({ profile: toProfile(profileOf(req.owner!.id)) });
});

api.get('/passport/:token', (req, res) => {
  const row = db.prepare("SELECT * FROM tenant_profiles WHERE shareToken = ? AND status = 'verified'").get(req.params.token) as ProfileRow | undefined;
  if (!row) return void res.status(404).json({ error: 'not_found' });
  const card: PublicPassport = {
    name: row.name,
    idLast4: row.idLast4,
    job: row.job,
    incomeRange: row.incomeRange as PublicPassport['incomeRange'],
    familySize: row.familySize,
    referencesCount: json<unknown[]>(row.refs, []).length,
    verifiedAt: row.reviewedAt ?? '',
  };
  res.json({ passport: card });
});

// ───────────── rent reminders ─────────────

const ScheduleInput = z.object({
  tenantName: z.string().trim().min(2).max(80),
  tenantPhone: z.string().trim().max(20).default(''),
  tenantEmail: z.union([z.literal(''), z.string().trim().email().max(120)]).default(''),
  propertyLabel: z.string().trim().max(120).default(''),
  rentAmount: z.number().int().positive().max(1_000_000),
  dueDay: z.number().int().min(1).max(31),
  lang: z.enum(['ar', 'he']).default('ar'),
});

const ownSchedule = (req: Request) => db.prepare('SELECT * FROM reminder_schedules WHERE id = ? AND ownerId = ?').get(String(req.params.id), req.owner!.id) as Parameters<typeof toSchedule>[0] | undefined;

api.get('/my/schedules', requireOwner, (req, res) => res.json({ schedules: schedulesOf(req.owner!.id), emailConfigured }));

api.post('/my/schedules', requireOwner, (req, res) => {
  const parsed = ScheduleInput.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'invalid', fields: parsed.error.issues.map((i) => String(i.path[0])) });
  const s = parsed.data;
  const tenantPhone = s.tenantPhone ? normalizePhone(s.tenantPhone) : '';
  if (tenantPhone === null) return void res.status(400).json({ error: 'invalid', fields: ['tenantPhone'] });
  if ((db.prepare('SELECT COUNT(*) AS n FROM reminder_schedules WHERE ownerId = ?').get(req.owner!.id) as { n: number }).n >= 50) return void res.status(400).json({ error: 'too_many' });
  db.prepare('INSERT INTO reminder_schedules (id, ownerId, tenantName, tenantPhone, tenantEmail, propertyLabel, rentAmount, dueDay, lang, startPeriod, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
    newId(),
    req.owner!.id,
    s.tenantName,
    tenantPhone,
    s.tenantEmail,
    s.propertyLabel,
    s.rentAmount,
    s.dueDay,
    s.lang,
    periodOf(new Date()),
    now(),
  );
  res.json({ schedules: schedulesOf(req.owner!.id) });
});

api.delete('/my/schedules/:id', requireOwner, (req, res) => {
  if (!ownSchedule(req)) return void res.status(404).json({ error: 'not_found' });
  db.prepare('DELETE FROM reminder_schedules WHERE id = ?').run(String(req.params.id));
  res.json({ schedules: schedulesOf(req.owner!.id) });
});

api.post('/my/schedules/:id/payments/:paymentId', requireOwner, async (req, res) => {
  const schedule = ownSchedule(req);
  const payment = schedule && (db.prepare('SELECT id, status, receiptNo FROM payments WHERE id = ? AND scheduleId = ?').get(String(req.params.paymentId), schedule.id) as { id: string; status: string; receiptNo: string | null } | undefined);
  if (!schedule || !payment) return void res.status(404).json({ error: 'not_found' });

  const action = String(req.body?.action ?? '');
  let emailStatus: string | undefined;
  if (action === 'paid') {
    db.prepare("UPDATE payments SET status = 'paid', paidAt = ?, method = ?, receiptNo = COALESCE(receiptNo, ?) WHERE id = ?").run(now(), String(req.body?.method ?? '').slice(0, 40), nextReceiptNo(), payment.id);
  } else if (action === 'unpaid') {
    db.prepare("UPDATE payments SET status = 'unpaid', paidAt = NULL, method = '' WHERE id = ?").run(payment.id);
  } else if (action === 'reminded') {
    // The landlord sent the reminder themselves through the WhatsApp link.
    db.prepare('UPDATE payments SET reminderSentAt = ? WHERE id = ?').run(now(), payment.id);
  } else if (action === 'email') {
    emailStatus = await emailReminder(schedule.id, payment.id);
  } else {
    return void res.status(400).json({ error: 'invalid' });
  }
  res.json({ schedules: schedulesOf(req.owner!.id), emailStatus });
});
