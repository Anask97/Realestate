import { z } from 'zod';
import { config } from './config';
import { db, json, newId, now } from './db';
import { enforceFairHousing } from './ai';
import { attachPhotos, findDuplicateListings, knownPhotoIds, photoUrl } from './photos';
import { sendWhatsAppTemplate } from './messaging';
import { baselineRooms, estimateRent, isSuspiciouslyLow } from '../shared/estimator';
import { TOWN_IDS, townName } from '../shared/towns';
import type { AdminListing, EstimateResult, Lang, Listing, ListingDraft, ListingFields } from '../shared/types';
import type { EstimateInput } from '../shared/estimator';

export interface ListingRow {
  id: string;
  ownerId: string | null;
  status: Listing['status'];
  type: Listing['type'];
  town: string | null;
  price: number | null;
  rooms: number | null;
  sqm: number | null;
  floor: number | null;
  mamad: number;
  parking: number;
  elevator: number;
  furnished: number;
  balcony: number;
  condition: Listing['condition'];
  entryDate: string | null;
  titleAr: string;
  titleHe: string;
  descAr: string;
  descHe: string;
  rawText: string;
  photoIds: string;
  verifiedByLawyer: number;
  mortgageCheck: Listing['mortgageCheck'];
  flagDiscrimination: string;
  flagDuplicateOf: string;
  rejectReason: string;
  source: string;
  previewToken: string;
  demo: number;
  createdAt: string;
  updatedAt: string;
}

export const ListingInput = z.object({
  type: z.enum(['rent', 'sale']),
  town: z.enum(TOWN_IDS as [string, ...string[]]),
  price: z.number().int().positive().max(100_000_000),
  rooms: z.number().positive().max(12),
  sqm: z.number().int().positive().max(2000).nullable(),
  floor: z.number().int().min(-2).max(60).nullable(),
  mamad: z.boolean(),
  parking: z.boolean(),
  elevator: z.boolean(),
  furnished: z.boolean(),
  balcony: z.boolean(),
  condition: z.enum(['new', 'renovated', 'regular', 'needs_work']),
  entryDate: z.union([z.literal('immediate'), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).nullable(),
  titleAr: z.string().trim().max(120),
  titleHe: z.string().trim().max(120),
  descAr: z.string().trim().max(2000),
  descHe: z.string().trim().max(2000),
});
export type ListingInputT = z.infer<typeof ListingInput>;

/** A draft still being edited: the three required fields may be empty until the user fills them. */
export const DraftInput = ListingInput.extend({
  town: ListingInput.shape.town.nullable(),
  price: ListingInput.shape.price.nullable(),
  rooms: ListingInput.shape.rooms.nullable(),
});

// ───────────── estimate ─────────────

export function baselineFor(town: string, rooms: number) {
  const r = baselineRooms(rooms);
  if (r === null) return null;
  return (db.prepare('SELECT monthlyRent, source, updatedAt FROM rent_baselines WHERE town = ? AND rooms = ?').get(town, r) as { monthlyRent: number | null; source: string; updatedAt: string | null } | undefined) ?? null;
}

/** Asking rents of active, real (non-demo) rentals with the same town and room count. */
export function comparablePrices(town: string, rooms: number, excludeId = ''): number[] {
  const r = baselineRooms(rooms);
  if (r === null) return [];
  const rows = db
    .prepare("SELECT price FROM listings WHERE status = 'active' AND type = 'rent' AND demo = 0 AND town = ? AND rooms >= ? AND rooms < ? AND price > 0 AND id != ?")
    .all(town, r, r + 1, excludeId) as Array<{ price: number }>;
  return rows.map((row) => row.price);
}

export function estimate(input: EstimateInput, excludeId = ''): EstimateResult {
  return estimateRent(input, baselineFor(input.town, input.rooms), comparablePrices(input.town, input.rooms, excludeId));
}

function estimateForRow(row: ListingRow): EstimateResult | null {
  if (row.type !== 'rent' || !row.town || !row.rooms) return null;
  return estimate(
    {
      town: row.town,
      rooms: row.rooms,
      sqm: row.sqm,
      condition: row.condition,
      floor: row.floor,
      elevator: !!row.elevator,
      mamad: !!row.mamad,
      parking: !!row.parking,
      furnished: !!row.furnished,
      balcony: !!row.balcony,
    },
    row.id,
  );
}

// ───────────── serialisation ─────────────

export function toListing(row: ListingRow, opts: { withEstimate?: boolean; viewerOwnerId?: string } = {}): Listing {
  const ownerPhone = row.ownerId && !row.demo ? ((db.prepare('SELECT phone FROM owners WHERE id = ?').get(row.ownerId) as { phone: string } | undefined)?.phone ?? null) : null;
  return {
    id: row.id,
    status: row.status,
    type: row.type,
    town: row.town,
    price: row.price,
    rooms: row.rooms,
    sqm: row.sqm,
    floor: row.floor,
    mamad: !!row.mamad,
    parking: !!row.parking,
    elevator: !!row.elevator,
    furnished: !!row.furnished,
    balcony: !!row.balcony,
    condition: row.condition,
    entryDate: row.entryDate,
    titleAr: row.titleAr,
    titleHe: row.titleHe,
    descAr: row.descAr,
    descHe: row.descHe,
    photos: json<string[]>(row.photoIds, []).map(photoUrl),
    verifiedByLawyer: !!row.verifiedByLawyer,
    mortgageCheck: row.mortgageCheck,
    demo: !!row.demo,
    createdAt: row.createdAt,
    contactWhatsapp: ownerPhone,
    ...(opts.withEstimate ? { estimate: estimateForRow(row) } : {}),
    ...(opts.viewerOwnerId ? { isOwner: opts.viewerOwnerId === row.ownerId } : {}),
  };
}

export function toAdminListing(row: ListingRow): AdminListing {
  const listing = toListing(row, { withEstimate: true });
  const ownerPhone = row.ownerId ? ((db.prepare('SELECT phone FROM owners WHERE id = ?').get(row.ownerId) as { phone: string } | undefined)?.phone ?? null) : null;
  return {
    ...listing,
    ownerPhone,
    rawText: row.rawText,
    source: row.source,
    rejectReason: row.rejectReason,
    flags: {
      discrimination: json<string[]>(row.flagDiscrimination, []),
      duplicateOf: json<string[]>(row.flagDuplicateOf, []),
      lowPrice: isSuspiciouslyLow(row.price, listing.estimate),
    },
  };
}

export const getRow = (id: string) => db.prepare('SELECT * FROM listings WHERE id = ?').get(id) as ListingRow | undefined;

// ───────────── create ─────────────

export function createListing(args: {
  ownerId: string;
  input: ListingInputT;
  photoIds: string[];
  rawText: string;
  source: string;
  /** Phrases already removed while drafting; stored for the admin. */
  removedPhrases?: string[];
  demo?: boolean;
  status?: Listing['status'];
}): ListingRow {
  const id = newId(6);
  const photoIds = knownPhotoIds(args.photoIds).slice(0, 10);

  // Last line of defence: the user may have typed discriminatory wording straight into the confirmed fields.
  const checked = enforceFairHousing(
    { ...(args.input as ListingFields), titleAr: args.input.titleAr, titleHe: args.input.titleHe, descAr: args.input.descAr, descHe: args.input.descHe, engine: 'basic', removedPhrases: args.removedPhrases ?? [], missing: [] } satisfies ListingDraft,
    args.rawText,
  );
  const duplicateOf = findDuplicateListings(photoIds, id);

  db.prepare(
    `INSERT INTO listings (id, ownerId, status, type, town, price, rooms, sqm, floor, mamad, parking, elevator, furnished, balcony, condition, entryDate,
      titleAr, titleHe, descAr, descHe, rawText, photoIds, flagDiscrimination, flagDuplicateOf, source, previewToken, demo, createdAt, updatedAt)
     VALUES (@id, @ownerId, @status, @type, @town, @price, @rooms, @sqm, @floor, @mamad, @parking, @elevator, @furnished, @balcony, @condition, @entryDate,
      @titleAr, @titleHe, @descAr, @descHe, @rawText, @photoIds, @flagDiscrimination, @flagDuplicateOf, @source, @previewToken, @demo, @createdAt, @updatedAt)`,
  ).run({
    id,
    ownerId: args.ownerId,
    status: args.status ?? 'pending',
    type: args.input.type,
    town: args.input.town,
    price: args.input.price,
    rooms: args.input.rooms,
    sqm: args.input.sqm,
    floor: args.input.floor,
    mamad: +args.input.mamad,
    parking: +args.input.parking,
    elevator: +args.input.elevator,
    furnished: +args.input.furnished,
    balcony: +args.input.balcony,
    condition: args.input.condition,
    entryDate: args.input.entryDate,
    titleAr: checked.titleAr,
    titleHe: checked.titleHe,
    descAr: checked.descAr,
    descHe: checked.descHe,
    rawText: args.rawText.slice(0, 4000),
    photoIds: JSON.stringify(photoIds),
    flagDiscrimination: JSON.stringify(checked.removedPhrases),
    flagDuplicateOf: JSON.stringify(duplicateOf),
    source: args.source,
    previewToken: newId(8),
    demo: +(args.demo ?? false),
    createdAt: now(),
    updatedAt: now(),
  });
  attachPhotos(photoIds, id);
  return getRow(id)!;
}

// ───────────── search ─────────────

export interface SearchQuery {
  town?: string;
  type?: string;
  minPrice?: number;
  maxPrice?: number;
  minRooms?: number;
  minSqm?: number;
  mamad?: boolean;
  parking?: boolean;
  elevator?: boolean;
  furnished?: boolean;
  verified?: boolean;
  mortgage?: string;
  limit?: number;
}

export function searchListings(q: SearchQuery): ListingRow[] {
  const where = ["status = 'active'"];
  const params: Record<string, unknown> = {};
  const add = (clause: string, key: string, value: unknown) => {
    where.push(clause);
    params[key] = value;
  };
  if (q.town) add('town = @town', 'town', q.town);
  if (q.type === 'rent' || q.type === 'sale') add('type = @type', 'type', q.type);
  if (q.minPrice) add('price >= @minPrice', 'minPrice', q.minPrice);
  if (q.maxPrice) add('price <= @maxPrice', 'maxPrice', q.maxPrice);
  if (q.minRooms) add('rooms >= @minRooms', 'minRooms', q.minRooms);
  if (q.minSqm) add('sqm >= @minSqm', 'minSqm', q.minSqm);
  for (const flag of ['mamad', 'parking', 'elevator', 'furnished'] as const) if (q[flag]) where.push(`${flag} = 1`);
  if (q.verified) where.push('verifiedByLawyer = 1');
  if (q.mortgage && ['not_checked', 'eligible', 'needs_regularization'].includes(q.mortgage)) add('mortgageCheck = @mortgage', 'mortgage', q.mortgage);
  params.limit = Math.min(q.limit ?? 60, 100);
  return db.prepare(`SELECT * FROM listings WHERE ${where.join(' AND ')} ORDER BY verifiedByLawyer DESC, createdAt DESC LIMIT @limit`).all(params) as ListingRow[];
}

export function listingUrl(row: Pick<ListingRow, 'id' | 'previewToken' | 'status'>, base = config.publicUrl): string {
  return `${base}/listings/${row.id}${row.status === 'active' ? '' : `?k=${row.previewToken}`}`;
}

// ───────────── alerts ─────────────

/** When a listing goes live, tell tenants whose saved search matches it. */
export async function notifyAlerts(row: ListingRow): Promise<number> {
  const alerts = db
    .prepare('SELECT * FROM alerts WHERE active = 1 AND type = ? AND (town IS NULL OR town = ?) AND (maxPrice IS NULL OR maxPrice >= ?) AND (rooms IS NULL OR rooms <= ?)')
    .all(row.type, row.town, row.price ?? 0, row.rooms ?? 0) as Array<{ phone: string; lang: Lang }>;
  for (const alert of alerts) {
    const title = alert.lang === 'he' ? row.titleHe : row.titleAr;
    const url = listingUrl(row);
    const preview = `${title} — ${townName(row.town, alert.lang)} — ${row.price?.toLocaleString('en-US')} ₪ — ${url}`;
    await sendWhatsAppTemplate(alert.phone, 'new_listing_alert', alert.lang, [title, String(row.price ?? ''), url], preview);
  }
  return alerts.length;
}
