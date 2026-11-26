import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;

export const isProd = env.NODE_ENV === 'production';
/** Project root both when running from source (server/) and from the bundle (dist/server/). */
export const ROOT = path.resolve(here, here.endsWith(path.join('dist', 'server')) ? '../..' : '..');

export const config = {
  port: Number(env.PORT ?? 8787),
  dataDir: path.resolve(env.DATA_DIR ?? path.join(ROOT, 'data')),
  /** Public base URL, used in links sent by the bot and in share previews. */
  publicUrl: (env.PUBLIC_URL ?? '').replace(/\/$/, ''),

  /** Admin password. In production it must be set; in development it falls back to a well-known value. */
  adminPassword: env.ADMIN_PASSWORD ?? (isProd ? '' : 'dari-admin'),

  /** Claude API (ad writer). Without a key the built-in rule-based writer is used. */
  anthropicApiKey: env.ANTHROPIC_API_KEY ?? '',
  aiModel: env.AI_MODEL ?? 'claude-opus-5-5',

  /** OTP delivery: "twilio" sends SMS; anything else is demo mode (the code is shown on screen). */
  smsProvider: env.SMS_PROVIDER ?? '',
  twilioSid: env.TWILIO_ACCOUNT_SID ?? '',
  twilioToken: env.TWILIO_AUTH_TOKEN ?? '',
  twilioFrom: env.TWILIO_FROM ?? '',

  /** WhatsApp Business (Meta Cloud API). */
  waVerifyToken: env.WHATSAPP_VERIFY_TOKEN ?? '',
  waAccessToken: env.WHATSAPP_ACCESS_TOKEN ?? '',
  waPhoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID ?? '',
  waAppSecret: env.WHATSAPP_APP_SECRET ?? '',
  waGraphVersion: env.WHATSAPP_GRAPH_VERSION ?? 'v21.0',

  /** SMTP for the e-mail fallback of rent reminders. */
  smtpUrl: env.SMTP_URL ?? '',
  mailFrom: env.MAIL_FROM ?? 'Dari <no-reply@example.com>',
};

export const otpDemo = config.smsProvider !== 'twilio';
export const aiEngine: 'claude' | 'basic' = config.anthropicApiKey ? 'claude' : 'basic';
