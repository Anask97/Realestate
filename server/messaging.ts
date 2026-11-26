/**
 * Outbound messages: SMS (OTP), e-mail (reminder fallback) and WhatsApp (Meta Cloud API).
 * Every message is written to the `outbox` table. Channels that are not configured yet keep the row with
 * status "logged" instead of failing, so the app is fully usable before the integrations are switched on.
 */
import nodemailer from 'nodemailer';
import { config } from './config';
import { db, newId, now } from './db';
import type { BotReply } from '../shared/bot';

type OutboxStatus = 'sent' | 'logged' | 'failed';

function record(channel: string, recipient: string, body: string, status: OutboxStatus, error = '') {
  db.prepare('INSERT INTO outbox (id, channel, recipient, body, status, error, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)').run(newId(), channel, recipient, body, status, error.slice(0, 500), now());
}

// ───────────── SMS ─────────────

export async function sendSms(phone: string, body: string): Promise<boolean> {
  if (config.smsProvider !== 'twilio') {
    // Never store the OTP itself in the outbox.
    record('sms', phone, '[demo mode — code shown on screen]', 'logged');
    return true;
  }
  try {
    const auth = Buffer.from(`${config.twilioSid}:${config.twilioToken}`).toString('base64');
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${config.twilioSid}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: `+${phone}`, From: config.twilioFrom, Body: body }),
    });
    if (!res.ok) throw new Error(`Twilio ${res.status}: ${await res.text()}`);
    record('sms', phone, '[verification code]', 'sent');
    return true;
  } catch (err) {
    record('sms', phone, '[verification code]', 'failed', String(err));
    console.error('[sms] failed', err);
    return false;
  }
}

// ───────────── e-mail ─────────────

const transport = config.smtpUrl ? nodemailer.createTransport(config.smtpUrl) : null;
export const emailConfigured = Boolean(transport);

export async function sendEmail(to: string, subject: string, text: string): Promise<OutboxStatus> {
  if (!transport) {
    record('email', to, `${subject}\n\n${text}`, 'logged');
    return 'logged';
  }
  try {
    await transport.sendMail({ from: config.mailFrom, to, subject, text });
    record('email', to, `${subject}\n\n${text}`, 'sent');
    return 'sent';
  } catch (err) {
    record('email', to, `${subject}\n\n${text}`, 'failed', String(err));
    console.error('[email] failed', err);
    return 'failed';
  }
}

// ───────────── WhatsApp (Meta Cloud API) ─────────────

export const whatsappConfigured = Boolean(config.waAccessToken && config.waPhoneNumberId);

async function graphSend(payload: Record<string, unknown>): Promise<void> {
  const res = await fetch(`https://graph.facebook.com/${config.waGraphVersion}/${config.waPhoneNumberId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.waAccessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', ...payload }),
  });
  if (!res.ok) throw new Error(`Graph ${res.status}: ${await res.text()}`);
}

/** Maps one bot reply to WhatsApp message payloads (text, reply buttons, list, or text + links). */
export function replyToWhatsApp(to: string, reply: BotReply): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  let text = reply.text;
  if (reply.link) text += `\n${reply.link.url}`;
  if (reply.cards?.length) {
    text += '\n\n' + reply.cards.map((c, i) => `${i + 1}. ${c.title}${c.price ? ` — ${c.price.toLocaleString('en-US')} ₪` : ''}\n${c.url}`).join('\n\n');
  }
  if (reply.buttons?.length) {
    out.push({
      to,
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: text.slice(0, 1024) },
        action: { buttons: reply.buttons.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: b.id, title: b.label.slice(0, 20) } })) },
      },
    });
  } else if (reply.options?.length) {
    out.push({
      to,
      type: 'interactive',
      interactive: {
        type: 'list',
        body: { text: text.slice(0, 1024) },
        action: { button: '☰', sections: [{ rows: reply.options.slice(0, 10).map((o) => ({ id: o.id, title: o.label.slice(0, 24) })) }] },
      },
    });
  } else {
    out.push({ to, type: 'text', text: { body: text.slice(0, 4096), preview_url: Boolean(reply.link) } });
  }
  return out;
}

export async function sendWhatsAppReplies(to: string, replies: BotReply[]): Promise<void> {
  for (const reply of replies) {
    for (const payload of replyToWhatsApp(to, reply)) {
      const body = JSON.stringify(payload);
      if (!whatsappConfigured) {
        record('whatsapp', to, body, 'logged');
        continue;
      }
      try {
        await graphSend(payload);
        record('whatsapp', to, body, 'sent');
      } catch (err) {
        record('whatsapp', to, body, 'failed', String(err));
        console.error('[whatsapp] send failed', err);
      }
    }
  }
}

/**
 * Business-initiated messages (rent reminders, listing alerts) must use a template approved in Meta Business
 * Manager. `template` is the approved template name; `params` fill its {{1}}, {{2}}… body variables.
 */
export async function sendWhatsAppTemplate(to: string, template: string, lang: string, params: string[], preview: string): Promise<OutboxStatus> {
  if (!whatsappConfigured) {
    record('whatsapp', to, `[template:${template}] ${preview}`, 'logged');
    return 'logged';
  }
  try {
    await graphSend({
      to,
      type: 'template',
      template: { name: template, language: { code: lang }, components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }] },
    });
    record('whatsapp', to, `[template:${template}] ${preview}`, 'sent');
    return 'sent';
  } catch (err) {
    record('whatsapp', to, `[template:${template}] ${preview}`, 'failed', String(err));
    console.error('[whatsapp] template failed', err);
    return 'failed';
  }
}

/** Downloads a media file the user sent on WhatsApp (two-step: resolve URL, then fetch with the token). */
export async function downloadWhatsAppMedia(mediaId: string): Promise<Buffer | null> {
  if (!whatsappConfigured) return null;
  try {
    const meta = await fetch(`https://graph.facebook.com/${config.waGraphVersion}/${mediaId}`, { headers: { Authorization: `Bearer ${config.waAccessToken}` } });
    if (!meta.ok) throw new Error(`media meta ${meta.status}`);
    const { url } = (await meta.json()) as { url: string };
    const file = await fetch(url, { headers: { Authorization: `Bearer ${config.waAccessToken}` } });
    if (!file.ok) throw new Error(`media download ${file.status}`);
    return Buffer.from(await file.arrayBuffer());
  } catch (err) {
    console.error('[whatsapp] media download failed', err);
    return null;
  }
}
