# Dari | داري

Bilingual (Arabic default, Hebrew toggle — both RTL) real-estate web app for Arab towns and mixed cities in Israel.
Mobile-first: listings, an AI ad writer, five tools for landlords and tenants, a "Buying in Turkey" lead page, an admin
dashboard, and a WhatsApp bot that already runs inside the in-app chat simulator.

The name is a setting, not a constant — see [Renaming](#renaming).

## Run it

Needs **Node.js 22.13 or newer** (`node -v` to check).

```bash
npm install
npm run dev          # web on http://localhost:5173, API on http://localhost:8787
npm run seed:demo    # optional: sample listings + leads, clearly labelled as examples
```

Admin dashboard: `/admin` — the development password is `dari-admin` (set `ADMIN_PASSWORD` to change it).

Production:

```bash
npm run build
ADMIN_PASSWORD=… PUBLIC_URL=https://… npm start     # one Node process serves the API and the built site
```

Everything is stored under `DATA_DIR` (default `./data`): one SQLite file plus uploads. Any host with a persistent disk
works. `.env.example` lists every setting.

```bash
npm test             # unit tests: estimator, calculators, contract rules, fair-housing filter, parser, bot
npm run typecheck
```

## What works today, and what waits for an integration

| Area | Today | To switch on |
| --- | --- | --- |
| AI ad writer | Rule-based writer: extracts fields from Arabic/Hebrew text and composes a plain ad in both languages | `ANTHROPIC_API_KEY` → Claude writes the ad from the text and photos. Falls back to the rule-based writer on any API error |
| Phone verification (OTP) | **Demo mode**: the code is shown on screen, so numbers are not really verified | `SMS_PROVIDER=twilio` + Twilio credentials |
| WhatsApp bot | Full flow in the chat simulator on `/add` | Meta Cloud API credentials — see [docs/whatsapp-bot.md](docs/whatsapp-bot.md) |
| Rent reminders | Monthly ledger; the landlord sends each reminder with one tap (opens WhatsApp with the text) or by e-mail | WhatsApp credentials → sent automatically 3 days before the due date; `SMTP_URL` → automatic e-mail fallback |
| Payments | Not wired. Paid services create a lead for the team | A payment provider of your choice |
| Floating WhatsApp button | Placeholder number `972XXXXXXXXX` | Admin → Prices & settings |
| Privacy policy / terms | Placeholder text, marked as such | Final legal text in `src/pages/Info.tsx` |

Every outbound message (SMS, e-mail, WhatsApp) is recorded in the `outbox` table with status `sent`, `logged`
(channel not configured) or `failed`, so nothing disappears silently.

## Before launch

1. Fill the **RentBaseline** table (Admin → Rent baselines). Only Haifa 3 rooms (3,019 ₪, CBS Q1 2025) and Nahariya
   3 rooms (2,930 ₪) are seeded; the other 46 cells are empty and show "not enough data yet" to users.
2. Set the real WhatsApp number, `ADMIN_PASSWORD`, `PUBLIC_URL`, and an SMS provider.
3. Replace the placeholder privacy policy and terms.
4. Do not run `seed:demo` on the production database (`npm run seed:demo:clear` removes it).

## How it is built

```
shared/   Pure logic used by both server and browser — no I/O, fully unit-tested
          estimator.ts · returnCalc.ts · contractCheck.ts · fairHousing.ts · parseListing.ts · bot.ts · towns.ts
server/   Express + SQLite (Node's built-in node:sqlite — nothing to compile)
          db.ts (schema + first-run seed) · auth.ts (OTP, sessions, rate limits) · ai.ts (Claude writer)
          listings.ts · photos.ts (perceptual hash) · reminders.ts · bot.ts (services + WhatsApp webhook)
          routes.ts (public + signed-in API) · admin.ts · messaging.ts (SMS / e-mail / WhatsApp)
src/      React + Vite + Tailwind. Every UI string is written as t('عربي', 'עברית') next to where it is used,
          so a missing translation is a type error rather than a blank label.
```

Entities (SQLite tables): `listings`, `owners`, `leads`, `tenant_profiles`, `rent_baselines`, `reminder_schedules`,
`payments`, `reports` — plus `photos`, `alerts`, `sessions`, `otps`, `bot_sessions`, `outbox`, `settings`.

### Rent estimator

`estimate = RentBaseline[town][rooms] × (1 + adjustments)`, shown as a ±7% range and always labelled "estimate".
Mamad +8%, parking +3%, furnished +7%, renovated +6%, needs work −8%, elevator +2% from floor 3, size ±0.5% per m²
against the typical size (55 / 75 / 95 / 120 m² for 2–5 rooms) capped at ±10%. With three or more active comparable
listings (same town and room count) the result is blended 50/50 with their median. All coefficients are constants at the
top of `shared/estimator.ts`. Two inputs from the brief have no coefficient there — **balcony** and **"new" condition** —
so both are set to 0% and can be changed in one line.

### Trust and safety

- **Phone OTP** before anything is published (form, chat, tenant passport, reminders).
- **Admin approval**: every listing is `pending` until approved.
- **Duplicate photos**: a 64-bit perceptual hash per photo; a listing whose photo matches another listing's is flagged.
- **Low price**: rentals more than 35% below the estimate are flagged for the admin, and visitors see a caution.
- **Fair housing**: wording such as "Arabs only", "Jews only", "religious only" (Arabic, Hebrew, English) is removed
  from the ad — by the AI prompt and again by a rule-based filter that also runs on text the user types directly —
  and the removed phrases are shown to the admin.
- **Tenant passport**: only the last 4 ID digits are ever collected. Documents live outside the web root and are
  streamed only to a signed-in admin; the public card shows neither documents nor referees' phone numbers.
- Uploaded photos are re-encoded server-side, which strips EXIF data including GPS location.
- Every tool carries the "general information, not legal advice" disclaimer.

## Renaming

The brand is the `brand` setting (`{ ar, he }`, defaults in `server/db.ts`). The logo mark is in
`src/components/Layout.tsx` and `public/favicon.svg`. A few fixed texts mention the name directly (bot greeting in
`shared/bot.ts`, receipt footer in `src/lib/receipt.ts`, the page `<title>` in `index.html`) — search for `داري` / `דארי`.

## Adding a town

Add a row to `shared/towns.ts` (id, Arabic and Hebrew names, spelling variants for the text parser). Its four
RentBaseline cells appear in the admin automatically on the next start.
