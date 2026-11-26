/**
 * AI ad writer. Turns a landlord's free text (Arabic incl. dialect, Hebrew, or both) and photos into a
 * bilingual listing with structured fields.
 *
 * With ANTHROPIC_API_KEY set it uses Claude; without it — or if the call fails — it falls back to the
 * rule-based writer in shared/parseListing.ts, so publishing never depends on the API being reachable.
 * Whatever wrote the draft, the fair-housing filter always runs over the result.
 */
import fs from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { config } from './config';
import { photoPath } from './photos';
import { checkFairHousing, checkFairHousingAll } from '../shared/fairHousing';
import { basicDraft, missingFields } from '../shared/parseListing';
import { TOWNS } from '../shared/towns';
import type { ListingDraft } from '../shared/types';

const client = config.anthropicApiKey ? new Anthropic({ apiKey: config.anthropicApiKey, timeout: 60_000, maxRetries: 1 }) : null;

const DraftSchema = z.object({
  type: z.enum(['rent', 'sale']),
  town: z.enum(TOWNS.map((t) => t.id) as [string, ...string[]]).nullable(),
  price: z.number().nullable(),
  rooms: z.number().nullable(),
  sqm: z.number().nullable(),
  floor: z.number().nullable(),
  mamad: z.boolean(),
  parking: z.boolean(),
  elevator: z.boolean(),
  furnished: z.boolean(),
  balcony: z.boolean(),
  condition: z.enum(['new', 'renovated', 'regular', 'needs_work']),
  entryDate: z.string().nullable(),
  titleAr: z.string(),
  titleHe: z.string(),
  descAr: z.string(),
  descHe: z.string(),
  discriminatoryPhrases: z.array(z.string()),
});

const SYSTEM = `You write property listings for Dari (داري), a real-estate marketplace for Arab towns and mixed cities in Israel.

A landlord sends a short free-text note — Arabic (often Palestinian dialect), Hebrew, or a mix — and sometimes photos. Turn it into one listing.

Texts
- titleAr / descAr: clear, warm Modern Standard Arabic that a dialect speaker reads comfortably.
- titleHe / descHe: natural Hebrew. Both languages carry the same facts; neither is a word-for-word translation of the other.
- Title: what it is, how many rooms, rent or sale, where. Under 60 characters.
- Description: 2–4 plain sentences. No emojis, no hype ("فرصة العمر", "מציאה"), no phone numbers, no street addresses.
- State only what the landlord wrote or what is plainly visible in the photos. Never invent a feature, a view, a renovation or a distance.

Fields
- price is in shekels: the monthly rent for rentals, the asking price for sales ("3.5 ألف" = 3500, "1.2 مليون" = 1200000).
- rooms follows Israeli counting (living room included; halves allowed). sqm is built area. floor 0 is ground floor.
- mamad is a reinforced safe room (ממ"ד / ممد / غرفة آمنة). A feature that is not mentioned is false.
- town is one of the listed ids, or null if the town is missing or not on the list: ${TOWNS.map((t) => `${t.id} (${t.ar} / ${t.he})`).join(', ')}.
- entryDate is YYYY-MM-DD, the word "immediate", or null. Resolve partial dates against today's date given in the message.
- Use null for any number the landlord did not give. Do not guess.

Fair housing
Dari does not publish listings that restrict or exclude people by nationality, ethnicity, religion or religiosity — for example "للعرب فقط", "ליהודים בלבד", "לדתיים בלבד", "بدون عرب". Leave such wording out of every text you write, and copy each offending phrase exactly as the landlord wrote it into discriminatoryPhrases. Neutral facts about the home or building stay.`;

async function claudeDraft(rawText: string, photoIds: string[]): Promise<ListingDraft> {
  const images: Anthropic.Beta.BetaImageBlockParam[] = [];
  for (const id of photoIds.slice(0, 4)) {
    const file = photoPath(id, true);
    if (fs.existsSync(file)) {
      images.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: fs.readFileSync(file).toString('base64') } });
    }
  }

  const response = await client!.beta.messages.parse({
    model: config.aiModel,
    max_tokens: 16000,
    system: SYSTEM,
    // If a safety classifier declines the request, the API re-runs it on a fallback model in the same call.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: betaZodOutputFormat(DraftSchema) },
    messages: [
      {
        role: 'user',
        content: [...images, { type: 'text', text: `Today's date: ${new Date().toISOString().slice(0, 10)}\n\nLandlord's note:\n${rawText}` }],
      },
    ],
  });

  if (response.stop_reason === 'refusal' || !response.parsed_output) {
    throw new Error(`no draft (stop_reason: ${response.stop_reason})`);
  }
  const out = response.parsed_output;
  const int = (n: number | null) => (n === null || !Number.isFinite(n) ? null : Math.round(n));
  const fields = {
    type: out.type,
    town: out.town,
    price: int(out.price),
    rooms: out.rooms === null ? null : Math.round(out.rooms * 2) / 2,
    sqm: int(out.sqm),
    floor: int(out.floor),
    mamad: out.mamad,
    parking: out.parking,
    elevator: out.elevator,
    furnished: out.furnished,
    balcony: out.balcony,
    condition: out.condition,
    entryDate: out.entryDate && (out.entryDate === 'immediate' || /^\d{4}-\d{2}-\d{2}$/.test(out.entryDate)) ? out.entryDate : null,
  } as const;

  return {
    ...fields,
    titleAr: out.titleAr,
    titleHe: out.titleHe,
    descAr: out.descAr,
    descHe: out.descHe,
    engine: 'claude',
    removedPhrases: out.discriminatoryPhrases,
    missing: missingFields(fields),
  };
}

/** Removes discriminatory wording from the four texts of a draft and records what was removed. */
export function enforceFairHousing(draft: ListingDraft, rawText: string): ListingDraft {
  const fromRaw = checkFairHousing(rawText).phrases;
  const texts = checkFairHousingAll([draft.titleAr, draft.titleHe, draft.descAr, draft.descHe]);
  const [titleAr, titleHe, descAr, descHe] = texts.clean;
  const removedPhrases = [...new Set([...draft.removedPhrases, ...fromRaw, ...texts.phrases].map((p) => p.trim()).filter(Boolean))];
  return { ...draft, titleAr, titleHe, descAr, descHe, removedPhrases };
}

export async function draftListing(rawText: string, photoIds: string[] = []): Promise<ListingDraft> {
  const text = rawText.slice(0, 4000);
  let draft: ListingDraft;
  if (client) {
    try {
      draft = await claudeDraft(text, photoIds);
    } catch (err) {
      if (err instanceof Anthropic.RateLimitError) console.error('[ai] rate limited — using the basic writer');
      else if (err instanceof Anthropic.APIError) console.error(`[ai] API error ${err.status} — using the basic writer:`, err.message);
      else console.error('[ai] failed — using the basic writer:', err);
      draft = basicDraft(text);
    }
  } else {
    draft = basicDraft(text);
  }
  return enforceFairHousing(draft, text);
}
