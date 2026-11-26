import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config, isProd, otpDemo } from './config';
import { db, newId, now } from './db';
import { sendSms } from './messaging';
import type { Lang } from '../shared/types';

export interface Owner {
  id: string;
  phone: string;
  name: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    owner?: Owner;
    isAdmin?: boolean;
    rawBody?: Buffer;
  }
}

const OWNER_COOKIE = 'dari_sid';
const ADMIN_COOKIE = 'dari_admin';
const DAY = 86_400_000;

function readCookies(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function setCookie(res: Response, name: string, value: string, maxAgeMs: number) {
  res.cookie(name, value, { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: maxAgeMs, path: '/' });
}

function createSession(kind: 'owner' | 'admin', ownerId: string | null, ttlMs: number): string {
  const token = newId(24);
  db.prepare('INSERT INTO sessions (token, kind, ownerId, expiresAt) VALUES (?, ?, ?, ?)').run(token, kind, ownerId, new Date(Date.now() + ttlMs).toISOString());
  return token;
}

function validSession(token: string | undefined, kind: 'owner' | 'admin') {
  if (!token) return undefined;
  return db.prepare('SELECT ownerId FROM sessions WHERE token = ? AND kind = ? AND expiresAt > ?').get(token, kind, now()) as { ownerId: string | null } | undefined;
}

export function attachAuth(req: Request, _res: Response, next: NextFunction) {
  const cookies = readCookies(req);
  const ownerSession = validSession(cookies[OWNER_COOKIE], 'owner');
  if (ownerSession?.ownerId) {
    req.owner = db.prepare('SELECT id, phone, name FROM owners WHERE id = ?').get(ownerSession.ownerId) as Owner | undefined;
  }
  req.isAdmin = Boolean(validSession(cookies[ADMIN_COOKIE], 'admin'));
  next();
}

export function requireOwner(req: Request, res: Response, next: NextFunction) {
  if (!req.owner) return void res.status(401).json({ error: 'auth_required' });
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.isAdmin) return void res.status(401).json({ error: 'admin_required' });
  next();
}

export function ownerByPhone(phone: string): Owner {
  const existing = db.prepare('SELECT id, phone, name FROM owners WHERE phone = ?').get(phone) as Owner | undefined;
  if (existing) return existing;
  const owner: Owner = { id: newId(), phone, name: '' };
  db.prepare('INSERT INTO owners (id, phone, name, createdAt) VALUES (?, ?, ?, ?)').run(owner.id, phone, '', now());
  return owner;
}

export function loginOwner(res: Response, phone: string): Owner {
  const owner = ownerByPhone(phone);
  setCookie(res, OWNER_COOKIE, createSession('owner', owner.id, 30 * DAY), 30 * DAY);
  return owner;
}

export function logoutOwner(req: Request, res: Response) {
  const token = readCookies(req)[OWNER_COOKIE];
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  res.clearCookie(OWNER_COOKIE, { path: '/' });
}

export function loginAdmin(res: Response, password: string): boolean {
  if (!config.adminPassword) return false;
  const a = crypto.createHash('sha256').update(password).digest();
  const b = crypto.createHash('sha256').update(config.adminPassword).digest();
  if (!crypto.timingSafeEqual(a, b)) return false;
  setCookie(res, ADMIN_COOKIE, createSession('admin', null, DAY / 2), DAY / 2);
  return true;
}

export function logoutAdmin(req: Request, res: Response) {
  const token = readCookies(req)[ADMIN_COOKIE];
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  res.clearCookie(ADMIN_COOKIE, { path: '/' });
}

// ───────────── rate limiting (in-memory, per process) ─────────────

const hits = new Map<string, number[]>();

/** Returns true when the caller is still within `max` actions per `windowMs`. */
export function allow(key: string, max: number, windowMs: number): boolean {
  const cutoff = Date.now() - windowMs;
  const recent = (hits.get(key) ?? []).filter((t) => t > cutoff);
  if (recent.length >= max) {
    hits.set(key, recent);
    return false;
  }
  recent.push(Date.now());
  hits.set(key, recent);
  return true;
}

setInterval(() => {
  const cutoff = Date.now() - 3_600_000;
  for (const [key, times] of hits) if (times.every((t) => t < cutoff)) hits.delete(key);
}, 600_000).unref();

export function rateLimit(name: string, max: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!allow(`${name}:${req.ip}`, max, windowMs)) return void res.status(429).json({ error: 'rate_limited' });
    next();
  };
}

// ───────────── phone OTP ─────────────

const OTP_TTL = 5 * 60_000;
const OTP_RESEND = 60_000;
const OTP_MAX_ATTEMPTS = 5;

const hashCode = (phone: string, code: string) => crypto.createHash('sha256').update(`${phone}:${code}`).digest('hex');

export async function requestOtp(phone: string, lang: Lang): Promise<{ ok: boolean; devCode?: string; error?: 'throttled' | 'failed' }> {
  const existing = db.prepare('SELECT sentAt FROM otps WHERE phone = ?').get(phone) as { sentAt: string } | undefined;
  if (existing && Date.now() - Date.parse(existing.sentAt) < OTP_RESEND && !otpDemo) return { ok: false, error: 'throttled' };
  if (!allow(`otp:${phone}`, 6, 3_600_000)) return { ok: false, error: 'throttled' };

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  db.prepare(
    'INSERT INTO otps (phone, codeHash, expiresAt, attempts, sentAt) VALUES (?, ?, ?, 0, ?) ON CONFLICT(phone) DO UPDATE SET codeHash = excluded.codeHash, expiresAt = excluded.expiresAt, attempts = 0, sentAt = excluded.sentAt',
  ).run(phone, hashCode(phone, code), new Date(Date.now() + OTP_TTL).toISOString(), now());

  const body = lang === 'he' ? `קוד האימות שלך בדארי: ${code}` : `رمز التحقق في داري: ${code}`;
  const sent = await sendSms(phone, body);
  if (!sent) return { ok: false, error: 'failed' };
  // Demo mode: no SMS provider is configured, so the code is handed back to be shown on screen.
  return otpDemo ? { ok: true, devCode: code } : { ok: true };
}

export function verifyOtp(phone: string, code: string): boolean {
  const row = db.prepare('SELECT codeHash, expiresAt, attempts FROM otps WHERE phone = ?').get(phone) as { codeHash: string; expiresAt: string; attempts: number } | undefined;
  if (!row || Date.parse(row.expiresAt) < Date.now() || row.attempts >= OTP_MAX_ATTEMPTS) return false;
  const expected = Buffer.from(row.codeHash, 'hex');
  const given = Buffer.from(hashCode(phone, code.trim()), 'hex');
  if (!crypto.timingSafeEqual(expected, given)) {
    db.prepare('UPDATE otps SET attempts = attempts + 1 WHERE phone = ?').run(phone);
    return false;
  }
  db.prepare('DELETE FROM otps WHERE phone = ?').run(phone);
  return true;
}
