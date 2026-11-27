import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { loginAdmin, logoutAdmin, rateLimit, requireAdmin } from './auth';
import { PRIVATE_UPLOADS, db, getSetting, json, now, setSetting, transaction } from './db';
import { getRow, notifyAlerts, toAdminListing, type ListingRow } from './listings';
import { deletePhotoFiles } from './photos';
import { toProfile, type StoredDoc } from './routes';
import { TOWN_IDS } from '../shared/towns';
import type { Lead, PriceItem, RentBaselineRow, Report } from '../shared/types';

export const admin = Router();

admin.post('/login', rateLimit('admin-login', 10, 15 * 60_000), (req, res) => {
  if (!loginAdmin(res, String(req.body?.password ?? ''))) return void res.status(401).json({ error: 'bad_password' });
  res.json({ ok: true });
});

admin.post('/logout', (req, res) => {
  logoutAdmin(req, res);
  res.json({ ok: true });
});

admin.use(requireAdmin);

const countBy = (sql: string) => Object.fromEntries((db.prepare(sql).all() as Array<{ k: string; n: number }>).map((r) => [r.k || '—', r.n]));

admin.get('/overview', (_req, res) => {
  const listings = (db.prepare('SELECT * FROM listings').all() as ListingRow[]).map(toAdminListing);
  res.json({
    listings: {
      total: listings.length,
      byStatus: countBy('SELECT status AS k, COUNT(*) AS n FROM listings GROUP BY status'),
      byTown: countBy("SELECT town AS k, COUNT(*) AS n FROM listings WHERE status IN ('active', 'pending') GROUP BY town ORDER BY n DESC"),
      flagged: listings.filter((l) => l.status !== 'rejected' && (l.flags.lowPrice || l.flags.discrimination.length || l.flags.duplicateOf.length)).length,
    },
    leads: {
      total: (db.prepare('SELECT COUNT(*) AS n FROM leads').get() as { n: number }).n,
      byStatus: countBy('SELECT status AS k, COUNT(*) AS n FROM leads GROUP BY status'),
      bySource: countBy('SELECT source AS k, COUNT(*) AS n FROM leads GROUP BY source ORDER BY n DESC'),
      byChannel: countBy('SELECT channel AS k, COUNT(*) AS n FROM leads GROUP BY channel ORDER BY n DESC'),
      byTown: countBy('SELECT town AS k, COUNT(*) AS n FROM leads GROUP BY town ORDER BY n DESC'),
    },
    openReports: (db.prepare("SELECT COUNT(*) AS n FROM reports WHERE status = 'open'").get() as { n: number }).n,
    pendingPassports: (db.prepare("SELECT COUNT(*) AS n FROM tenant_profiles WHERE status = 'submitted'").get() as { n: number }).n,
    emptyBaselines: (db.prepare('SELECT COUNT(*) AS n FROM rent_baselines WHERE monthlyRent IS NULL').get() as { n: number }).n,
  });
});

// ───────────── listings ─────────────

admin.get('/listings', (req, res) => {
  const status = String(req.query.status ?? '');
  const rows = (status ? db.prepare('SELECT * FROM listings WHERE status = ? ORDER BY createdAt DESC').all(status) : db.prepare('SELECT * FROM listings ORDER BY createdAt DESC').all()) as ListingRow[];
  res.json({ listings: rows.map(toAdminListing) });
});

const ListingPatch = z.object({
  status: z.enum(['pending', 'active', 'rejected', 'archived']).optional(),
  verifiedByLawyer: z.boolean().optional(),
  mortgageCheck: z.enum(['not_checked', 'eligible', 'needs_regularization']).optional(),
  rejectReason: z.string().max(300).optional(),
});

admin.patch('/listings/:id', async (req, res) => {
  const row = getRow(req.params.id);
  const parsed = ListingPatch.safeParse(req.body);
  if (!row || !parsed.success) return void res.status(400).json({ error: 'invalid' });
  const patch = parsed.data;
  db.prepare('UPDATE listings SET status = ?, verifiedByLawyer = ?, mortgageCheck = ?, rejectReason = ?, updatedAt = ? WHERE id = ?').run(
    patch.status ?? row.status,
    +(patch.verifiedByLawyer ?? !!row.verifiedByLawyer),
    patch.mortgageCheck ?? row.mortgageCheck,
    patch.rejectReason ?? row.rejectReason,
    now(),
    row.id,
  );
  const updated = getRow(row.id)!;
  if (row.status !== 'active' && updated.status === 'active') await notifyAlerts(updated);
  res.json({ listing: toAdminListing(updated) });
});

admin.delete('/listings/:id', (req, res) => {
  const row = getRow(req.params.id);
  if (!row) return void res.status(404).json({ error: 'not_found' });
  deletePhotoFiles(json<string[]>(row.photoIds, []));
  db.prepare('DELETE FROM listings WHERE id = ?').run(row.id);
  res.json({ ok: true });
});

// ───────────── leads ─────────────

admin.get('/leads', (_req, res) => {
  const rows = db.prepare('SELECT * FROM leads ORDER BY createdAt DESC LIMIT 1000').all() as Array<Omit<Lead, 'extra'> & { extra: string }>;
  res.json({ leads: rows.map((r) => ({ ...r, extra: json<Record<string, string>>(r.extra, {}) })) });
});

admin.patch('/leads/:id', (req, res) => {
  const status = z.enum(['new', 'contacted', 'won', 'lost']).safeParse(req.body?.status);
  if (!status.success) return void res.status(400).json({ error: 'invalid' });
  db.prepare('UPDATE leads SET status = ? WHERE id = ?').run(status.data, req.params.id);
  res.json({ ok: true });
});

// ───────────── RentBaseline ─────────────

admin.get('/baselines', (_req, res) => {
  res.json({ baselines: db.prepare('SELECT town, rooms, monthlyRent, source, updatedAt FROM rent_baselines').all() as RentBaselineRow[] });
});

const BaselineInput = z.array(
  z.object({
    town: z.enum(TOWN_IDS as [string, ...string[]]),
    rooms: z.number().int().min(2).max(5),
    monthlyRent: z.number().int().positive().max(100_000).nullable(),
    source: z.string().trim().max(120),
  }),
);

admin.put('/baselines', (req, res) => {
  const parsed = BaselineInput.safeParse(req.body?.baselines);
  if (!parsed.success) return void res.status(400).json({ error: 'invalid' });
  const current = db.prepare('SELECT monthlyRent, source FROM rent_baselines WHERE town = ? AND rooms = ?');
  const upsert = db.prepare(
    'INSERT INTO rent_baselines (town, rooms, monthlyRent, source, updatedAt) VALUES (?, ?, ?, ?, ?) ON CONFLICT(town, rooms) DO UPDATE SET monthlyRent = excluded.monthlyRent, source = excluded.source, updatedAt = excluded.updatedAt',
  );
  transaction(() => {
    for (const row of parsed.data) {
      const before = current.get(row.town, row.rooms) as { monthlyRent: number | null; source: string } | undefined;
      if (before && before.monthlyRent === row.monthlyRent && before.source === row.source) continue;
      upsert.run(row.town, row.rooms, row.monthlyRent, row.source, row.monthlyRent === null ? null : now());
    }
  });
  res.json({ baselines: db.prepare('SELECT town, rooms, monthlyRent, source, updatedAt FROM rent_baselines').all() });
});

// ───────────── prices & settings ─────────────

const bi = z.object({ ar: z.string().trim().max(300), he: z.string().trim().max(300) });
const SettingsInput = z.object({
  // Digits only (international format, no "+"). The placeholder with X's is accepted until a real number is set.
  whatsappNumber: z.string().regex(/^(\d{9,15}|972X{9})$/),
  prices: z.array(z.object({ id: z.string().max(40), name: bi, note: bi, price: z.number().min(0).max(1_000_000).nullable(), per: z.enum(['once', 'month']) })).max(20),
});

admin.get('/settings', (_req, res) => {
  res.json({ whatsappNumber: getSetting<string>('whatsappNumber'), prices: getSetting<PriceItem[]>('prices') });
});

admin.put('/settings', (req, res) => {
  const parsed = SettingsInput.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'invalid', fields: parsed.error.issues.map((i) => i.path.join('.')) });
  setSetting('whatsappNumber', parsed.data.whatsappNumber);
  setSetting('prices', parsed.data.prices);
  res.json({ ok: true });
});

// ───────────── reports ─────────────

admin.get('/reports', (_req, res) => {
  const rows = db
    .prepare("SELECT r.*, COALESCE(l.titleAr, '') AS listingTitle FROM reports r LEFT JOIN listings l ON l.id = r.listingId ORDER BY (r.status = 'open') DESC, r.createdAt DESC LIMIT 500")
    .all() as Report[];
  res.json({ reports: rows });
});

admin.patch('/reports/:id', (req, res) => {
  const status = z.enum(['open', 'resolved', 'dismissed']).safeParse(req.body?.status);
  if (!status.success) return void res.status(400).json({ error: 'invalid' });
  db.prepare('UPDATE reports SET status = ? WHERE id = ?').run(status.data, req.params.id);
  res.json({ ok: true });
});

// ───────────── tenant passports ─────────────

type ProfileRow = Parameters<typeof toProfile>[0];

admin.get('/passports', (_req, res) => {
  const rows = db
    .prepare("SELECT p.*, o.phone AS ownerPhone FROM tenant_profiles p JOIN owners o ON o.id = p.ownerId WHERE p.status != 'draft' ORDER BY (p.status = 'submitted') DESC, p.updatedAt DESC")
    .all() as Array<ProfileRow & { ownerPhone: string }>;
  res.json({ passports: rows.map((row) => ({ ...toProfile(row), shareToken: row.shareToken, ownerPhone: row.ownerPhone })) });
});

/** Documents are private: they are streamed only to a signed-in admin and never get a public URL. */
admin.get('/passports/:id/documents/:docId', (req, res) => {
  const row = db.prepare('SELECT documents FROM tenant_profiles WHERE id = ?').get(req.params.id) as { documents: string } | undefined;
  const doc = json<StoredDoc[]>(row?.documents, []).find((d) => d.id === req.params.docId);
  const file = doc && path.join(PRIVATE_UPLOADS, path.basename(doc.file));
  if (!doc || !file || !fs.existsSync(file)) return void res.status(404).json({ error: 'not_found' });
  res.setHeader('Content-Type', doc.mime);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Disposition', 'inline');
  fs.createReadStream(file).pipe(res);
});

admin.patch('/passports/:id', (req, res) => {
  const status = z.enum(['verified', 'rejected']).safeParse(req.body?.status);
  const row = db.prepare('SELECT * FROM tenant_profiles WHERE id = ?').get(req.params.id) as ProfileRow | undefined;
  if (!row || !status.success) return void res.status(400).json({ error: 'invalid' });
  const token = status.data === 'verified' ? (row.shareToken ?? crypto.randomUUID().replace(/-/g, '')) : null;
  db.prepare('UPDATE tenant_profiles SET status = ?, shareToken = ?, reviewNote = ?, reviewedAt = ?, updatedAt = ? WHERE id = ?').run(status.data, token, String(req.body?.reviewNote ?? '').slice(0, 300), now(), now(), row.id);
  res.json({ ok: true });
});
