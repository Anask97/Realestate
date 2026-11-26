/**
 * Demo data for trying the app locally:  npm run seed:demo   (remove with: npm run seed:demo:clear)
 *
 * Creates a handful of sample listings marked `demo` — they carry a visible "example" label, use drawn
 * illustrations instead of photos, and are excluded from rent-estimate comparables. Never run on production.
 */
import sharp from 'sharp';
import { ownerByPhone } from './auth';
import { db, json, now } from './db';
import { createListing, type ListingInputT, type ListingRow } from './listings';
import { deletePhotoFiles, savePhoto } from './photos';
import { composeTexts } from '../shared/parseListing';
import type { ListingFields } from '../shared/types';

function clear() {
  const rows = db.prepare('SELECT id, photoIds FROM listings WHERE demo = 1').all() as Array<{ id: string; photoIds: string }>;
  for (const row of rows) {
    deletePhotoFiles(json<string[]>(row.photoIds, []));
    db.prepare('DELETE FROM reports WHERE listingId = ?').run(row.id);
  }
  db.prepare('DELETE FROM listings WHERE demo = 1').run();
  db.prepare("DELETE FROM leads WHERE source LIKE 'demo%'").run();
  console.log(`Removed ${rows.length} demo listings.`);
}

/** Small deterministic PRNG so every run draws the same rooms. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const PALETTES = [
  { wall: '#e9e1cf', floor: '#b08a5b', accent: '#4c5a3d', soft: '#d9b382' },
  { wall: '#dfe5d3', floor: '#8c7a5e', accent: '#b4432b', soft: '#f1e7d0' },
  { wall: '#f2ead9', floor: '#a9947a', accent: '#2f5d62', soft: '#d5dcc6' },
  { wall: '#e6ddd0', floor: '#7d6a55', accent: '#d98808', soft: '#c9d2bb' },
  { wall: '#d8dfe3', floor: '#9b8468', accent: '#63734f', soft: '#efe4cf' },
];

/** Draws a simple interior: wall, floor, an arched window, furniture and a plant, laid out from the seed. */
async function drawRoom(seed: number): Promise<Buffer> {
  const r = rng(seed);
  const p = PALETTES[seed % PALETTES.length];
  const W = 1200;
  const H = 900;
  const horizon = 520 + Math.round(r() * 120);
  const winX = 120 + Math.round(r() * 700);
  const winW = 180 + Math.round(r() * 140);
  const winH = 260 + Math.round(r() * 120);
  const sofaX = 80 + Math.round(r() * 520);
  const sofaW = 380 + Math.round(r() * 220);
  const sofaY = horizon - 90 + Math.round(r() * 60);
  const rugX = 150 + Math.round(r() * 500);
  const plantX = r() > 0.5 ? 60 + Math.round(r() * 120) : 940 + Math.round(r() * 160);
  const frame = r() > 0.4;
  const frameX = winX > 600 ? 140 + Math.round(r() * 200) : 780 + Math.round(r() * 200);
  const lampX = 300 + Math.round(r() * 600);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <defs>
      <linearGradient id="wall" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.wall}"/><stop offset="1" stop-color="${p.soft}"/></linearGradient>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bcd6e6"/><stop offset="1" stop-color="#f4ead2"/></linearGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#wall)"/>
    <rect y="${horizon}" width="${W}" height="${H - horizon}" fill="${p.floor}"/>
    <rect y="${horizon}" width="${W}" height="10" fill="#00000022"/>
    <path d="M${winX} ${horizon - 120} v-${winH - winW / 2} a${winW / 2} ${winW / 2} 0 0 1 ${winW} 0 v${winH - winW / 2} z" fill="url(#sky)" stroke="#ffffff" stroke-width="14"/>
    <line x1="${winX + winW / 2}" y1="${horizon - 120 - winH}" x2="${winX + winW / 2}" y2="${horizon - 120}" stroke="#ffffff" stroke-width="8"/>
    ${frame ? `<rect x="${frameX}" y="${150 + Math.round(r() * 80)}" width="150" height="190" fill="${p.soft}" stroke="${p.accent}" stroke-width="10"/><circle cx="${frameX + 75}" cy="${260}" r="38" fill="${p.accent}" opacity=".7"/>` : ''}
    <line x1="${lampX}" y1="0" x2="${lampX}" y2="${90 + Math.round(r() * 60)}" stroke="#3a3a3a" stroke-width="4"/>
    <path d="M${lampX - 46} ${170} q46 -90 92 0 z" fill="${p.accent}"/>
    <ellipse cx="${rugX + 260}" cy="${horizon + 210}" rx="${300 + Math.round(r() * 80)}" ry="78" fill="${p.soft}" opacity=".85"/>
    <rect x="${sofaX}" y="${sofaY}" width="${sofaW}" height="150" rx="28" fill="${p.accent}"/>
    <rect x="${sofaX - 26}" y="${sofaY + 50}" width="${sofaW + 52}" height="130" rx="30" fill="${p.accent}"/>
    <rect x="${sofaX + 30}" y="${sofaY + 24}" width="${sofaW / 2 - 40}" height="80" rx="18" fill="#ffffff" opacity=".28"/>
    <rect x="${sofaX + sofaW / 2 + 10}" y="${sofaY + 24}" width="${sofaW / 2 - 40}" height="80" rx="18" fill="#ffffff" opacity=".18"/>
    <rect x="${plantX}" y="${horizon + 30}" width="80" height="90" rx="10" fill="#8a5a3c"/>
    <path d="M${plantX + 40} ${horizon + 40} q-90 -120 -30 -230 q40 110 30 230 q10 -150 80 -200 q10 120 -80 200" fill="#4c5a3d"/>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 86 }).toBuffer();
}

type Sample = Partial<ListingFields> & Pick<ListingFields, 'type' | 'town' | 'price' | 'rooms'> & { photos: number; status?: 'active' | 'pending'; verified?: boolean; mortgage?: 'eligible' | 'needs_regularization'; raw?: string; reusePhotosOf?: number };

const SAMPLES: Sample[] = [
  { type: 'rent', town: 'haifa', price: 3200, rooms: 3, sqm: 80, floor: 2, elevator: true, mamad: true, parking: true, condition: 'renovated', entryDate: 'immediate', photos: 3, verified: true },
  { type: 'rent', town: 'haifa', price: 2850, rooms: 3, sqm: 72, floor: 1, balcony: true, photos: 2 },
  { type: 'rent', town: 'nahariya', price: 3100, rooms: 3, sqm: 78, floor: 3, elevator: true, mamad: true, furnished: true, photos: 2 },
  { type: 'rent', town: 'nazareth', price: 2600, rooms: 4, sqm: 100, floor: 0, parking: true, balcony: true, photos: 2 },
  { type: 'sale', town: 'nof_hagalil', price: 1_250_000, rooms: 4, sqm: 110, floor: 3, elevator: true, parking: true, mamad: true, condition: 'new', photos: 3, verified: true, mortgage: 'eligible' },
  { type: 'sale', town: 'sakhnin', price: 980_000, rooms: 5, sqm: 140, floor: 1, parking: true, balcony: true, photos: 2, mortgage: 'needs_regularization' },
  { type: 'rent', town: 'akko', price: 2400, rooms: 2, sqm: 55, floor: 2, furnished: true, photos: 1 },
  { type: 'rent', town: 'shefa_amr', price: 2700, rooms: 3, sqm: 85, floor: 1, parking: true, mamad: true, photos: 2 },
  // Waiting in the admin queue, each showing one of the safety flags:
  { type: 'rent', town: 'haifa', price: 1500, rooms: 3, sqm: 78, floor: 2, mamad: true, parking: true, photos: 1, status: 'pending', raw: 'شقة 3 غرف بحيفا مع ممد وموقف، 1500 شيكل فقط، الدفع مقدماً قبل المعاينة' },
  { type: 'rent', town: 'nahariya', price: 3000, rooms: 3, sqm: 76, floor: 3, photos: 0, status: 'pending', reusePhotosOf: 2, raw: 'דירת 3 חדרים בנהריה, 3000 ש"ח' },
  { type: 'rent', town: 'tamra', price: 2300, rooms: 3, sqm: 82, floor: 1, photos: 1, status: 'pending', raw: 'شقة 3 غرف في طمرة للإيجار، 2300 شيكل، للمتدينين فقط' },
];

async function seed() {
  clear();
  const owner = ownerByPhone('972500000000');
  const created: Array<{ row: ListingRow; buffers: Buffer[] }> = [];
  let pictureSeed = 7;

  for (const sample of SAMPLES) {
    const fields: ListingFields = { sqm: null, floor: null, mamad: false, parking: false, elevator: false, furnished: false, balcony: false, condition: 'regular', entryDate: null, ...sample };
    const buffers: Buffer[] = [];
    const photoIds: string[] = [];
    if (sample.reusePhotosOf !== undefined) {
      // A copied photo, re-compressed and resized the way a scammer's screenshot would be.
      const original = created[sample.reusePhotosOf].buffers[0];
      const copy = await sharp(original).resize(900).jpeg({ quality: 55 }).toBuffer();
      photoIds.push((await savePhoto(copy)).id);
    }
    for (let i = 0; i < sample.photos; i++) {
      const buffer = await drawRoom(pictureSeed++ * 31);
      buffers.push(buffer);
      photoIds.push((await savePhoto(buffer)).id);
    }
    const input = { ...fields, ...composeTexts(fields) } as ListingInputT;
    const row = createListing({ ownerId: owner.id, input, photoIds, rawText: sample.raw ?? '', source: 'demo', demo: true, status: sample.status ?? 'active' });
    db.prepare('UPDATE listings SET verifiedByLawyer = ?, mortgageCheck = ?, createdAt = ? WHERE id = ?').run(+(sample.verified ?? false), sample.mortgage ?? 'not_checked', new Date(Date.now() - created.length * 5 * 3_600_000).toISOString(), row.id);
    created.push({ row, buffers });
  }

  const lead = db.prepare('INSERT INTO leads (id, name, phone, role, town, note, source, channel, status, extra, lang, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const leads: Array<[string, string, string, string, string, string, string, string]> = [
    ['سامر خوري', '972521110001', 'landlord', 'haifa', 'عندي شقتان للإيجار', 'demo:landing', 'whatsapp', 'new'],
    ['ליאת כהן', '972521110002', 'tenant', 'nahariya', '', 'demo:landing', 'facebook', 'contacted'],
    ['رنا زعبي', '972521110003', 'buyer', '', '', 'demo:turkey', 'facebook', 'new'],
    ['أحمد دياب', '972521110004', 'agent', 'sakhnin', 'مكتب وساطة، 12 إعلان', 'demo:service:agent_subscription', 'direct', 'won'],
    ['منى حداد', '972521110005', 'landlord', 'nazareth', '', 'demo:tool:contract_check', 'whatsapp', 'new'],
  ];
  leads.forEach(([name, phone, role, town, note, source, channel, status], i) => {
    const extra = source === 'demo:turkey' ? { budget: '100_200k_usd', city: 'antalya', purpose: 'investment', timeline: '3_6m' } : {};
    lead.run(`demo${i}`, name, phone, role, town, note, source, channel, status, JSON.stringify(extra), i === 1 ? 'he' : 'ar', now());
  });

  const flagged = created.filter(({ row }) => json<string[]>(row.flagDuplicateOf, []).length || json<string[]>(row.flagDiscrimination, []).length);
  console.log(`Seeded ${created.length} demo listings (${created.filter((c) => c.row.status === 'pending').length} pending) and ${leads.length} demo leads.`);
  console.log(`Flagged at creation: ${flagged.map(({ row }) => `${row.id} dup=${row.flagDuplicateOf} disc=${row.flagDiscrimination}`).join(' | ') || 'none'}`);
}

if (process.argv.includes('--clear')) clear();
else await seed();
