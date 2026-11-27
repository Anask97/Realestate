import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config';
import { TOWNS } from '../shared/towns';
import type { PriceItem } from '../shared/types';

fs.mkdirSync(config.dataDir, { recursive: true });
export const PUBLIC_UPLOADS = path.join(config.dataDir, 'uploads', 'public');
export const PRIVATE_UPLOADS = path.join(config.dataDir, 'uploads', 'private');
fs.mkdirSync(PUBLIC_UPLOADS, { recursive: true });
fs.mkdirSync(PRIVATE_UPLOADS, { recursive: true });

// Node's built-in SQLite: no native module to download or compile, so `npm install` works on any platform.
const sqlite = new DatabaseSync(path.join(config.dataDir, 'dari.sqlite'));
sqlite.exec('PRAGMA journal_mode = WAL');
sqlite.exec('PRAGMA foreign_keys = ON');

type Param = string | number | bigint | boolean | null | undefined | Uint8Array;
type Params = Array<Param | Record<string, unknown>>;

/** SQLite stores neither booleans nor undefined, so they are bound as 0/1 and NULL. */
function bind(value: unknown): unknown {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value && typeof value === 'object' && !(value instanceof Uint8Array)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, bind(v)]));
  }
  return value;
}

/**
 * A small typed front for the driver: positional (`?`) or named (`@name`) parameters, and rows returned as
 * `unknown` so each call site states the shape it expects.
 */
export const db = {
  exec: (sql: string) => sqlite.exec(sql),
  prepare(sql: string) {
    const stmt = sqlite.prepare(sql);
    const args = (params: Params) => params.map(bind) as never[];
    return {
      get: (...params: Params): unknown => stmt.get(...args(params)),
      all: (...params: Params): unknown[] => stmt.all(...args(params)),
      run: (...params: Params) => stmt.run(...args(params)),
    };
  },
};

/** Runs `fn` inside a transaction: all of its writes are kept, or none if it throws. */
export function transaction(fn: () => void): void {
  db.exec('BEGIN');
  try {
    fn();
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export const newId = (bytes = 8) => crypto.randomBytes(bytes).toString('hex');
export const now = () => new Date().toISOString();

db.exec(`
CREATE TABLE IF NOT EXISTS owners (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  createdAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  kind TEXT NOT NULL,            -- 'owner' | 'admin'
  ownerId TEXT,
  expiresAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS otps (
  phone TEXT PRIMARY KEY,
  codeHash TEXT NOT NULL,
  expiresAt TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sentAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS listings (
  id TEXT PRIMARY KEY,
  ownerId TEXT REFERENCES owners(id),
  status TEXT NOT NULL DEFAULT 'pending',
  type TEXT NOT NULL,
  town TEXT,
  price INTEGER,
  rooms REAL,
  sqm INTEGER,
  floor INTEGER,
  mamad INTEGER NOT NULL DEFAULT 0,
  parking INTEGER NOT NULL DEFAULT 0,
  elevator INTEGER NOT NULL DEFAULT 0,
  furnished INTEGER NOT NULL DEFAULT 0,
  balcony INTEGER NOT NULL DEFAULT 0,
  condition TEXT NOT NULL DEFAULT 'regular',
  entryDate TEXT,
  titleAr TEXT NOT NULL DEFAULT '',
  titleHe TEXT NOT NULL DEFAULT '',
  descAr TEXT NOT NULL DEFAULT '',
  descHe TEXT NOT NULL DEFAULT '',
  rawText TEXT NOT NULL DEFAULT '',
  photoIds TEXT NOT NULL DEFAULT '[]',
  verifiedByLawyer INTEGER NOT NULL DEFAULT 0,
  mortgageCheck TEXT NOT NULL DEFAULT 'not_checked',
  flagDiscrimination TEXT NOT NULL DEFAULT '[]',
  flagDuplicateOf TEXT NOT NULL DEFAULT '[]',
  rejectReason TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'form',
  previewToken TEXT NOT NULL,
  demo INTEGER NOT NULL DEFAULT 0,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS listings_status ON listings(status, town, type);
CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY,
  phash TEXT NOT NULL,
  listingId TEXT,
  createdAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT '',
  town TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'landing',
  channel TEXT NOT NULL DEFAULT 'direct',
  status TEXT NOT NULL DEFAULT 'new',
  extra TEXT NOT NULL DEFAULT '{}',
  lang TEXT NOT NULL DEFAULT 'ar',
  createdAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tenant_profiles (
  id TEXT PRIMARY KEY,
  ownerId TEXT NOT NULL UNIQUE REFERENCES owners(id),
  name TEXT NOT NULL DEFAULT '',
  idLast4 TEXT NOT NULL DEFAULT '',
  job TEXT NOT NULL DEFAULT '',
  incomeRange TEXT NOT NULL DEFAULT '',
  familySize INTEGER,
  refs TEXT NOT NULL DEFAULT '[]',
  documents TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'draft',
  shareToken TEXT,
  reviewNote TEXT NOT NULL DEFAULT '',
  reviewedAt TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS rent_baselines (
  town TEXT NOT NULL,
  rooms INTEGER NOT NULL,
  monthlyRent INTEGER,
  source TEXT NOT NULL DEFAULT '',
  updatedAt TEXT,
  PRIMARY KEY (town, rooms)
);
CREATE TABLE IF NOT EXISTS reminder_schedules (
  id TEXT PRIMARY KEY,
  ownerId TEXT NOT NULL REFERENCES owners(id),
  tenantName TEXT NOT NULL,
  tenantPhone TEXT NOT NULL DEFAULT '',
  tenantEmail TEXT NOT NULL DEFAULT '',
  propertyLabel TEXT NOT NULL DEFAULT '',
  rentAmount INTEGER NOT NULL,
  dueDay INTEGER NOT NULL,
  lang TEXT NOT NULL DEFAULT 'ar',
  active INTEGER NOT NULL DEFAULT 1,
  startPeriod TEXT NOT NULL,
  createdAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  scheduleId TEXT NOT NULL REFERENCES reminder_schedules(id) ON DELETE CASCADE,
  period TEXT NOT NULL,
  amount INTEGER NOT NULL,
  dueDate TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'unpaid',
  paidAt TEXT,
  method TEXT NOT NULL DEFAULT '',
  receiptNo TEXT,
  reminderSentAt TEXT,
  autoReminderAt TEXT,
  UNIQUE (scheduleId, period)
);
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  listingId TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  reporterPhone TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  createdAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL,
  town TEXT,
  maxPrice INTEGER,
  rooms REAL,
  type TEXT NOT NULL DEFAULT 'rent',
  lang TEXT NOT NULL DEFAULT 'ar',
  active INTEGER NOT NULL DEFAULT 1,
  createdAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS bot_sessions (
  id TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
-- Every outbound message (WhatsApp / e-mail / SMS). When the channel is not configured yet the row stays
-- "logged", so nothing is silently dropped and the integration can be verified later.
CREATE TABLE IF NOT EXISTS outbox (
  id TEXT PRIMARY KEY,
  channel TEXT NOT NULL,
  recipient TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL,
  error TEXT NOT NULL DEFAULT '',
  createdAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`);

// ───────────── settings ─────────────

export const DEFAULT_PRICES: PriceItem[] = [
  {
    id: 'free_listing',
    name: { ar: 'إعلان مجاني', he: 'מודעה חינם' },
    note: { ar: 'انشر بيتك عبر واتساب أو من الموقع. الذكاء الاصطناعي يكتب الإعلان بالعربية والعبرية.', he: 'פרסמו את הדירה בוואטסאפ או באתר. הבינה המלאכותית כותבת את המודעה בערבית ובעברית.' },
    price: 0,
    per: 'once',
  },
  {
    id: 'verified_listing',
    name: { ar: 'إعلان موثّق', he: 'מודעה מאומתת' },
    note: { ar: 'محامٍ يفحص الملكية والمستندات، والإعلان يحصل على شارة «موثّق من محامٍ».', he: 'עורך דין בודק בעלות ומסמכים, והמודעה מקבלת תג «מאומת ע"י עו"ד».' },
    price: 249,
    per: 'once',
  },
  {
    id: 'contract_review',
    name: { ar: 'عقد بلغتين + مراجعة محامٍ', he: 'חוזה דו-לשוני + בדיקת עו"ד' },
    note: { ar: 'عقد إيجار بالعربية والعبرية، يراجعه محامٍ قبل التوقيع.', he: 'חוזה שכירות בערבית ובעברית, נבדק ע"י עורך דין לפני החתימה.' },
    price: 249,
    per: 'once',
  },
  {
    id: 'tenant_passport',
    name: { ar: 'جواز المستأجر', he: 'דרכון שוכר' },
    note: { ar: 'ملف موثّق تشاركه مع المؤجّرين برابط واحد، دون كشف مستنداتك.', he: 'פרופיל מאומת שמשתפים עם משכירים בקישור אחד, בלי לחשוף מסמכים.' },
    price: 49,
    per: 'once',
  },
  {
    id: 'agent_subscription',
    name: { ar: 'اشتراك الوسطاء', he: 'מנוי למתווכים' },
    note: { ar: 'إعلانات بلا حدّ، صفحة مكتب، وأولوية في نتائج البحث.', he: 'מודעות ללא הגבלה, עמוד משרד ועדיפות בתוצאות החיפוש.' },
    price: 149,
    per: 'month',
  },
  {
    id: 'developer_page',
    name: { ar: 'صفحة مشروع للمقاولين', he: 'עמוד פרויקט ליזמים' },
    note: { ar: 'صفحة خاصة بالمشروع مع استقبال المهتمين مباشرة.', he: 'עמוד ייעודי לפרויקט עם קבלת פניות ישירה.' },
    price: null,
    per: 'once',
  },
];

const DEFAULT_SETTINGS: Record<string, unknown> = {
  brand: { ar: 'داري', he: 'דארי' },
  whatsappNumber: '972XXXXXXXXX',
  prices: DEFAULT_PRICES,
};

export function getSetting<T>(key: string): T {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return (row ? JSON.parse(row.value) : DEFAULT_SETTINGS[key]) as T;
}

export function setSetting(key: string, value: unknown): void {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
}

// ───────────── first-run seed ─────────────

/**
 * RentBaseline: only two real figures are seeded. Every other town/room row is created empty
 * (monthlyRent = NULL) for the admin to fill before launch.
 */
const SEEDED_BASELINES = [
  { town: 'haifa', rooms: 3, monthlyRent: 3019, source: 'CBS Q1 2025' },
  { town: 'nahariya', rooms: 3, monthlyRent: 2930, source: '' },
];

const insertBaseline = db.prepare('INSERT OR IGNORE INTO rent_baselines (town, rooms, monthlyRent, source, updatedAt) VALUES (?, ?, ?, ?, ?)');
transaction(() => {
  for (const town of TOWNS) {
    for (const rooms of [2, 3, 4, 5]) {
      const seed = SEEDED_BASELINES.find((b) => b.town === town.id && b.rooms === rooms);
      insertBaseline.run(town.id, rooms, seed?.monthlyRent ?? null, seed?.source ?? '', seed ? now() : null);
    }
  }
});

export const json = <T>(text: string | null | undefined, fallback: T): T => {
  try {
    return text ? (JSON.parse(text) as T) : fallback;
  } catch {
    return fallback;
  }
};
