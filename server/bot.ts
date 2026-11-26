/**
 * Server side of the bot: persistence for sessions, the BotServices implementation, and the WhatsApp Business
 * (Meta Cloud API) webhook. The in-app chat simulator and the webhook both call `handleBotEvent`.
 */
import crypto from 'node:crypto';
import express, { Router } from 'express';
import { draftListing } from './ai';
import { ownerByPhone, requestOtp, verifyOtp } from './auth';
import { config } from './config';
import { db, json, newId, now } from './db';
import { ListingInput, createListing, getRow, listingUrl, searchListings } from './listings';
import { downloadWhatsAppMedia, sendWhatsAppReplies } from './messaging';
import { photoUrl, savePhoto } from './photos';
import { botStep, newBotSession, type BotEvent, type BotReply, type BotServices, type BotSession } from '../shared/bot';
import { normalizePhone } from '../shared/phone';
import type { Lang } from '../shared/types';

export function loadSession(id: string, channel: BotSession['channel'], lang: Lang, phone: string | null): BotSession {
  const row = db.prepare('SELECT state FROM bot_sessions WHERE id = ?').get(id) as { state: string } | undefined;
  const saved = row ? json<BotSession | null>(row.state, null) : null;
  return saved ?? newBotSession(id, channel, lang, phone);
}

function saveSession(session: BotSession) {
  db.prepare('INSERT INTO bot_sessions (id, state, updatedAt) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET state = excluded.state, updatedAt = excluded.updatedAt').run(session.id, JSON.stringify(session), now());
}

export function resetSession(id: string) {
  db.prepare('DELETE FROM bot_sessions WHERE id = ?').run(id);
}

function services(baseUrl: string): BotServices {
  return {
    draftListing: (text, photoIds) => draftListing(text, photoIds),

    async publishListing({ draft, photoIds, phone, rawText, channel }) {
      const input = ListingInput.parse({ ...draft, price: draft.price, town: draft.town, rooms: draft.rooms });
      const owner = ownerByPhone(phone);
      const row = createListing({ ownerId: owner.id, input, photoIds, rawText, source: channel === 'whatsapp' ? 'whatsapp' : 'chat', removedPhrases: draft.removedPhrases });
      return { id: row.id, url: listingUrl(row, baseUrl) };
    },

    async searchListings(query, lang) {
      const rows = searchListings({ town: query.town ?? undefined, type: query.type, maxPrice: query.maxPrice ?? undefined, minRooms: query.rooms ?? undefined, limit: 5 });
      return rows.map((row) => {
        const photos = json<string[]>(row.photoIds, []);
        return {
          id: row.id,
          title: lang === 'he' ? row.titleHe : row.titleAr,
          price: row.price,
          rooms: row.rooms,
          sqm: row.sqm,
          town: row.town,
          url: listingUrl(row, baseUrl),
          thumb: photos[0] ? photoUrl(photos[0]).thumb : null,
          verified: !!row.verifiedByLawyer,
        };
      });
    },

    async saveAlert(phone, query, lang) {
      db.prepare('INSERT INTO alerts (id, phone, town, maxPrice, rooms, type, lang, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(newId(), phone, query.town, query.maxPrice, query.rooms, query.type, lang, now());
      db.prepare("INSERT INTO leads (id, name, phone, role, town, note, source, channel, lang, createdAt) VALUES (?, '', ?, 'tenant', ?, ?, 'bot_alert', 'whatsapp', ?, ?)").run(
        newId(),
        phone,
        query.town ?? '',
        `alert: max ${query.maxPrice ?? '-'} ₪, rooms ${query.rooms ?? '-'}`,
        lang,
        now(),
      );
    },

    async requestBadge(listingId, phone, lang) {
      db.prepare("INSERT INTO leads (id, name, phone, role, town, note, source, channel, lang, createdAt) VALUES (?, '', ?, 'landlord', ?, ?, 'service:verified_listing', 'whatsapp', ?, ?)").run(
        newId(),
        phone,
        getRow(listingId)?.town ?? '',
        `listing ${listingId}`,
        lang,
        now(),
      );
    },

    requestOtp: (phone, lang) => requestOtp(phone, lang),
    verifyOtp: async (phone, code) => verifyOtp(phone, code),
  };
}

export async function handleBotEvent(session: BotSession, event: BotEvent, baseUrl: string): Promise<{ session: BotSession; replies: BotReply[] }> {
  const result = await botStep(session, event, services(baseUrl));
  saveSession(result.session);
  return result;
}

// ───────────── WhatsApp Business (Meta Cloud API) webhook ─────────────

interface WaMessage {
  id: string;
  from: string;
  type: string;
  text?: { body: string };
  image?: { id: string };
  interactive?: { button_reply?: { id: string }; list_reply?: { id: string } };
  button?: { payload?: string; text?: string };
}

const seenMessages = new Set<string>();

async function toBotEvent(message: WaMessage): Promise<BotEvent | null> {
  switch (message.type) {
    case 'text':
      return message.text?.body ? { type: 'text', text: message.text.body } : null;
    case 'interactive': {
      const id = message.interactive?.button_reply?.id ?? message.interactive?.list_reply?.id;
      return id ? { type: 'button', id } : null;
    }
    case 'button':
      return { type: 'button', id: message.button?.payload ?? message.button?.text ?? '' };
    case 'audio':
      return { type: 'audio' };
    case 'image': {
      const buffer = message.image?.id ? await downloadWhatsAppMedia(message.image.id) : null;
      if (!buffer) return null;
      const photo = await savePhoto(buffer);
      return { type: 'image', photoId: photo.id };
    }
    default:
      return null;
  }
}

async function processWebhook(body: unknown) {
  const entries = (body as { entry?: Array<{ changes?: Array<{ value?: { messages?: WaMessage[] } }> }> })?.entry ?? [];
  for (const entry of entries) {
    for (const change of entry.changes ?? []) {
      for (const message of change.value?.messages ?? []) {
        if (seenMessages.has(message.id)) continue; // Meta retries deliveries
        seenMessages.add(message.id);
        if (seenMessages.size > 5000) seenMessages.clear();

        const phone = normalizePhone(message.from) ?? message.from.replace(/\D/g, '');
        const event = await toBotEvent(message);
        if (!event) continue;
        // On WhatsApp the sender's number is verified by the channel, so no OTP step is needed.
        const session = loadSession(`wa:${phone}`, 'whatsapp', 'ar', phone);
        const { replies } = await handleBotEvent({ ...session, phone }, event, config.publicUrl);
        await sendWhatsAppReplies(phone, replies);
      }
    }
  }
}

export const whatsappWebhook = Router();

/** Verification handshake: Meta calls this once when the webhook URL is registered. */
whatsappWebhook.get('/', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  if (mode === 'subscribe' && config.waVerifyToken && token === config.waVerifyToken) {
    return void res.status(200).type('text/plain').send(String(req.query['hub.challenge'] ?? ''));
  }
  res.sendStatus(403);
});

/** Incoming messages. Acknowledged immediately; processed in the background. */
whatsappWebhook.post('/', express.json({ limit: '1mb', verify: (req, _res, buf) => void ((req as express.Request).rawBody = buf) }), (req, res) => {
  // The bot trusts the sender's number as a verified phone, so unsigned payloads are never processed:
  // without the app secret anyone could post a fake message "from" any number.
  if (!config.waVerifyToken || !config.waAppSecret) return void res.sendStatus(503); // integration not switched on yet
  const expected = 'sha256=' + crypto.createHmac('sha256', config.waAppSecret).update(req.rawBody ?? Buffer.alloc(0)).digest('hex');
  const given = String(req.headers['x-hub-signature-256'] ?? '');
  if (expected.length !== given.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(given))) return void res.sendStatus(401);
  res.sendStatus(200);
  processWebhook(req.body).catch((err) => console.error('[whatsapp] webhook failed', err));
});
