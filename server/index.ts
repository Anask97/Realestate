import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { admin } from './admin';
import { attachAuth } from './auth';
import { whatsappWebhook } from './bot';
import { ROOT, aiEngine, config, isProd, otpDemo } from './config';
import { PUBLIC_UPLOADS, getSetting } from './db';
import { getRow } from './listings';
import { whatsappConfigured } from './messaging';
import { photoUrl, sweepOrphanPhotos } from './photos';
import { startReminderJob } from './reminders';
import { api, baseUrl } from './routes';
import { json } from './db';
import { townName } from '../shared/towns';
import type { Bi } from '../shared/types';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

// The WhatsApp webhook needs the raw body for signature verification, so it is mounted before the JSON parser.
app.use('/api/whatsapp/webhook', whatsappWebhook);

app.use(express.json({ limit: '200kb' }));
app.use(attachAuth);
app.use('/api/admin', admin);
app.use('/api', api);
app.use('/api', (_req, res) => void res.status(404).json({ error: 'not_found' }));

app.use('/media', express.static(PUBLIC_UPLOADS, { maxAge: '365d', immutable: true, index: false }));

// ───────────── web app (production build) ─────────────

const clientDir = path.join(ROOT, 'dist', 'client');
const indexFile = path.join(clientDir, 'index.html');
const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Listing links are mostly shared on WhatsApp/Facebook, so their preview (title, price, photo) is rendered server-side. */
function pageMeta(req: Request): { title: string; description: string; image?: string } {
  const brand = getSetting<Bi>('brand');
  const fallback = {
    title: `${brand.ar} | Dari — بيوت موثّقة بالعربية`,
    description: 'بيوت موثّقة بالعربية، ومحامٍ وراء كل صفقة. انشر بيتك مجاناً عبر واتساب.',
  };
  const match = /^\/listings\/([a-f0-9]{6,})$/.exec(req.path);
  const row = match ? getRow(match[1]) : undefined;
  if (!row || row.status !== 'active') return fallback;
  const photos = json<string[]>(row.photoIds, []);
  const facts = [townName(row.town, 'ar'), row.rooms ? `${row.rooms} غرف` : '', row.price ? `${row.price.toLocaleString('en-US')} ₪` : ''].filter(Boolean).join(' · ');
  return {
    title: `${row.titleAr} | ${brand.ar}`,
    description: `${facts}${row.verifiedByLawyer ? ' · موثّق من محامٍ' : ''}`,
    image: photos[0] ? baseUrl(req) + photoUrl(photos[0]).url : undefined,
  };
}

if (fs.existsSync(indexFile)) {
  const template = fs.readFileSync(indexFile, 'utf8');
  app.use(express.static(clientDir, { index: false, maxAge: '1h' }));
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    const meta = pageMeta(req);
    const tags = [
      `<title>${escapeHtml(meta.title)}</title>`,
      `<meta name="description" content="${escapeHtml(meta.description)}">`,
      `<meta property="og:title" content="${escapeHtml(meta.title)}">`,
      `<meta property="og:description" content="${escapeHtml(meta.description)}">`,
      `<meta property="og:type" content="website">`,
      meta.image ? `<meta property="og:image" content="${escapeHtml(meta.image)}">` : '',
    ].join('\n    ');
    res.setHeader('Cache-Control', 'no-cache');
    res.type('html').send(template.replace(/<title>[\s\S]*?<\/title>/, tags));
  });
} else if (isProd) {
  console.warn('[web] dist/client not found — run "npm run build" first.');
}

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const status = (err as { status?: number; code?: string })?.code === 'LIMIT_FILE_SIZE' ? 413 : ((err as { status?: number })?.status ?? 500);
  if (status >= 500) console.error('[api] error', err);
  res.status(status).json({ error: status === 413 ? 'file_too_large' : status >= 500 ? 'server_error' : 'bad_request' });
});

app.listen(config.port, () => {
  console.log(`Dari API on http://localhost:${config.port}`);
  console.log(`  AI writer:  ${aiEngine === 'claude' ? `Claude (${config.aiModel})` : 'basic rule-based writer (set ANTHROPIC_API_KEY to use Claude)'}`);
  console.log(`  OTP:        ${otpDemo ? 'DEMO MODE — codes are shown on screen (set SMS_PROVIDER=twilio for real SMS)' : 'Twilio SMS'}`);
  console.log(`  WhatsApp:   ${whatsappConfigured ? 'Cloud API configured' : 'not configured — bot runs in the in-app simulator only'}`);
  if (!config.adminPassword) console.warn('  Admin:      ADMIN_PASSWORD is not set — the admin dashboard is locked.');
  else if (!isProd && !process.env.ADMIN_PASSWORD) console.log('  Admin:      development password is "dari-admin" (set ADMIN_PASSWORD)');
  if (isProd && otpDemo) console.warn('  WARNING: OTP demo mode is on in production — phone numbers are NOT really verified.');
});

startReminderJob();
setInterval(() => sweepOrphanPhotos(), 6 * 3_600_000).unref();
