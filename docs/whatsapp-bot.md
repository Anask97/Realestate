# WhatsApp bot

The bot is one state machine, `botStep(session, event, services)` in [`shared/bot.ts`](../shared/bot.ts).
It has no I/O of its own: drafting an ad, publishing, searching, alerts and OTP all go through the `BotServices`
interface. That is why the same code runs in the in-app chat simulator today and behind the WhatsApp webhook later.

## Flow

```mermaid
stateDiagram-v2
    [*] --> choose_role: any message → greeting
    choose_role --> landlord_photos: landlord
    choose_role --> tenant_town: tenant

    landlord_photos --> landlord_photos: photo (up to 10)
    landlord_photos --> landlord_details: "done" / skip
    landlord_photos --> landlord_review: text with all details
    landlord_details --> landlord_details: price, town or rooms still missing
    landlord_details --> landlord_review: AI draft ready
    landlord_review --> landlord_edit_pick: edit
    landlord_edit_pick --> landlord_edit_value: field
    landlord_edit_value --> landlord_review: new value
    landlord_review --> verify_phone: confirm (web only)
    landlord_review --> landlord_published: confirm (WhatsApp)
    verify_phone --> verify_code: code sent
    verify_code --> landlord_published: code ok
    landlord_published --> landlord_photos: new listing

    tenant_town --> tenant_budget
    tenant_budget --> tenant_rooms
    tenant_rooms --> tenant_results: matching listings
    tenant_results --> tenant_alert_set: alert (WhatsApp)
    tenant_results --> verify_phone: alert (web only)
    verify_code --> tenant_alert_set: code ok
    tenant_results --> tenant_town: new search
```

`BOT_FLOW` in `shared/bot.ts` holds the same table as data; `tests/bot.test.ts` walks every path.

Rules worth knowing:

- **Language** follows the user's first message (Arabic or Hebrew); typing `عربي` / `עברית` switches. `القائمة` /
  `תפריט` / `0` returns to the start from anywhere.
- **Required fields**: price, town, rooms. The bot keeps asking until it has them; everything else is optional.
- **Edits win**: a value the landlord corrected by hand is never overwritten when later text triggers a new draft.
- **Phone**: on WhatsApp the sender's number is the verified phone, so there is no OTP step. In the web simulator
  the bot asks for a number and a code before publishing or saving an alert.
- **Discriminatory wording** is removed from the draft, the landlord is told why, and the listing is flagged for the admin.
- **Published link**: the listing is `pending`, so the bot sends a private preview link (`/listings/<id>?k=<token>`)
  that works before approval.
- **Voice notes**: the event type exists (`audio`), but there is no speech-to-text yet. Provide
  `BotServices.transcribe` and the note is treated as typed details; until then the bot asks the user to type.

## Messages

A `BotReply` is channel-neutral: `text`, up to three `buttons`, a longer `options` list, listing `cards`, a `link`,
and the current `draft`. `replyToWhatsApp()` in `server/messaging.ts` maps it to Cloud API payloads: reply buttons
(max 3, 20 characters), a list message (max 10 rows — the user can always type instead), or plain text with links.

## Connecting WhatsApp Business (Meta Cloud API)

The endpoint is already there:

| | |
| --- | --- |
| `GET /api/whatsapp/webhook` | Verification handshake — echoes `hub.challenge` when `hub.verify_token` matches |
| `POST /api/whatsapp/webhook` | Incoming messages — checks `X-Hub-Signature-256`, answers 200 at once, runs the bot in the background |

1. In Meta for Developers create an app with the WhatsApp product and note the **phone number ID**, a permanent
   **access token** and the **app secret**.
2. Set `WHATSAPP_VERIFY_TOKEN` (any string you choose), `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`,
   `WHATSAPP_PHONE_NUMBER_ID` and `PUBLIC_URL`, then restart.
3. Register `https://<your-domain>/api/whatsapp/webhook` as the callback URL with the same verify token, and subscribe
   to the `messages` field.
4. Create and get approval for two message templates — business-initiated messages outside the 24-hour window must
   use templates:
   - `rent_reminder` — body variables: tenant name, month, amount, due date
   - `new_listing_alert` — body variables: listing title, price, link

Until both the verify token and the app secret are set, `POST` returns 503 and nothing is processed. Unsigned
requests are always rejected: the bot trusts the sender's number as a verified phone, so accepting unsigned payloads
would let anyone publish "from" any number.

**Not yet exercised against Meta's servers.** The handshake, signature check, payload parsing and reply mapping are
written to the Cloud API documentation and tested locally with signed sample payloads, but a first live run should be
watched: check the `outbox` table for `failed` rows.
