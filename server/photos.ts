import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { PUBLIC_UPLOADS, db, newId, now } from './db';

/** Two photos whose 64-bit hashes differ in at most this many bits are treated as the same picture. */
export const DUPLICATE_DISTANCE = 6;

/**
 * Perceptual "difference hash": shrink to 9×8 greyscale and record whether each pixel is brighter than its
 * right-hand neighbour. Survives re-compression, resizing and small edits — which is what listing scammers do
 * when they reuse someone else's photos.
 */
export async function dHash(image: Buffer): Promise<string> {
  const pixels = await sharp(image).rotate().greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  let bits = '';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) bits += pixels[y * 9 + x] > pixels[y * 9 + x + 1] ? '1' : '0';
  }
  return BigInt('0b' + bits).toString(16).padStart(16, '0');
}

export function hamming(a: string, b: string): number {
  let x = BigInt('0x' + a) ^ BigInt('0x' + b);
  let count = 0;
  while (x) {
    count += Number(x & 1n);
    x >>= 1n;
  }
  return count;
}

/** Normalises an upload (auto-rotate, strip EXIF/GPS, max 1600px JPEG + thumbnail) and stores its hash. */
export async function savePhoto(input: Buffer): Promise<{ id: string; phash: string }> {
  const id = newId(10);
  const base = sharp(input, { failOn: 'error' }).rotate();
  await base.clone().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80, mozjpeg: true }).toFile(path.join(PUBLIC_UPLOADS, `${id}.jpg`));
  await base.clone().resize(640, 480, { fit: 'cover' }).jpeg({ quality: 72, mozjpeg: true }).toFile(path.join(PUBLIC_UPLOADS, `${id}_t.jpg`));
  const phash = await dHash(input);
  db.prepare('INSERT INTO photos (id, phash, listingId, createdAt) VALUES (?, ?, NULL, ?)').run(id, phash, now());
  return { id, phash };
}

export const photoUrl = (id: string) => ({ url: `/media/${id}.jpg`, thumb: `/media/${id}_t.jpg` });
export const photoPath = (id: string, thumb = false) => path.join(PUBLIC_UPLOADS, `${id}${thumb ? '_t' : ''}.jpg`);

export function knownPhotoIds(ids: string[]): string[] {
  const stmt = db.prepare('SELECT id FROM photos WHERE id = ?');
  return ids.filter((id) => typeof id === 'string' && stmt.get(id));
}

/** Listings (other than `listingId`) that already use a visually identical photo. */
export function findDuplicateListings(photoIds: string[], listingId: string): string[] {
  if (photoIds.length === 0) return [];
  const mine = photoIds.map((id) => (db.prepare('SELECT phash FROM photos WHERE id = ?').get(id) as { phash: string } | undefined)?.phash).filter(Boolean) as string[];
  const others = db.prepare("SELECT p.phash, p.listingId FROM photos p JOIN listings l ON l.id = p.listingId WHERE p.listingId != ? AND l.status != 'rejected'").all(listingId) as Array<{ phash: string; listingId: string }>;
  const matches = new Set<string>();
  for (const other of others) {
    if (mine.some((hash) => hamming(hash, other.phash) <= DUPLICATE_DISTANCE)) matches.add(other.listingId);
  }
  return [...matches];
}

export function attachPhotos(photoIds: string[], listingId: string) {
  const stmt = db.prepare('UPDATE photos SET listingId = ? WHERE id = ?');
  for (const id of photoIds) stmt.run(listingId, id);
}

export function deletePhotoFiles(photoIds: string[]) {
  for (const id of photoIds) {
    for (const file of [photoPath(id), photoPath(id, true)]) fs.rmSync(file, { force: true });
    db.prepare('DELETE FROM photos WHERE id = ?').run(id);
  }
}

/** Removes uploads that were never attached to a listing (abandoned chats/forms). */
export function sweepOrphanPhotos(maxAgeMs = 48 * 3_600_000) {
  const cutoff = new Date(Date.now() - maxAgeMs).toISOString();
  const rows = db.prepare('SELECT id FROM photos WHERE listingId IS NULL AND createdAt < ?').all(cutoff) as Array<{ id: string }>;
  deletePhotoFiles(rows.map((r) => r.id));
}
