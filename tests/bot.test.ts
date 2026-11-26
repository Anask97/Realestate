import { describe, expect, it } from 'vitest';
import { BOT_FLOW, botStep, newBotSession, type BotEvent, type BotServices, type BotSession, type BotStateId } from '../shared/bot';
import { basicDraft } from '../shared/parseListing';

function fakeServices(overrides: Partial<BotServices> = {}) {
  const calls = { published: [] as unknown[], alerts: [] as unknown[], otp: [] as string[] };
  const services: BotServices = {
    draftListing: async (text) => basicDraft(text),
    publishListing: async (input) => {
      calls.published.push(input);
      return { id: 'abc123', url: 'https://dari.example/listings/abc123?k=t' };
    },
    searchListings: async () => [{ id: 'l1', title: 'شقة 3 غرف', price: 3000, rooms: 3, sqm: 80, town: 'haifa', url: 'https://dari.example/listings/l1', thumb: null, verified: true }],
    saveAlert: async (phone, query) => void calls.alerts.push({ phone, query }),
    requestOtp: async (phone) => {
      calls.otp.push(phone);
      return { ok: true, devCode: '123456' };
    },
    verifyOtp: async (_phone, code) => code === '123456',
    ...overrides,
  };
  return { services, calls };
}

async function run(session: BotSession, events: BotEvent[], services: BotServices) {
  const visited: BotStateId[] = [];
  let last = { session, replies: [] as Awaited<ReturnType<typeof botStep>>['replies'] };
  for (const event of events) {
    last = await botStep(last.session, event, services);
    visited.push(last.session.state);
  }
  return { ...last, visited };
}

const text = (t: string): BotEvent => ({ type: 'text', text: t });
const button = (id: string): BotEvent => ({ type: 'button', id });

describe('bot state machine', () => {
  it('every state in the flow table only points at states that exist', () => {
    const states = Object.keys(BOT_FLOW);
    for (const { next } of Object.values(BOT_FLOW)) for (const n of next) expect(states).toContain(n);
  });

  it('greets and asks landlord or tenant', async () => {
    const { services } = fakeServices();
    const r = await botStep(newBotSession('s', 'web'), text('مرحبا'), services);
    expect(r.session.state).toBe('choose_role');
    expect(r.replies[0].buttons?.map((b) => b.id)).toEqual(['landlord', 'tenant']);
  });

  it('answers in Hebrew when the user writes Hebrew', async () => {
    const { services } = fakeServices();
    const r = await botStep(newBotSession('s', 'web'), text('שלום'), services);
    expect(r.session.lang).toBe('he');
    expect(r.replies[0].text).toContain('ברוכים');
  });

  it('landlord on the web: photos → details → draft → confirm → OTP → published link', async () => {
    const { services, calls } = fakeServices();
    const r = await run(
      newBotSession('s', 'web'),
      [
        text('مرحبا'),
        button('landlord'),
        { type: 'image', photoId: 'p1' },
        { type: 'image', photoId: 'p2' },
        text('شقة للايجار بحيفا 3 غرف 80 متر طابق 2 السعر 3200 شيكل'),
        button('confirm'),
        text('0521234567'),
        text('000000'),
        text('123456'),
      ],
      services,
    );
    expect(r.visited).toEqual(['choose_role', 'landlord_photos', 'landlord_photos', 'landlord_photos', 'landlord_review', 'verify_phone', 'verify_code', 'verify_code', 'landlord_published']);
    expect(calls.otp).toEqual(['972521234567']);
    expect(calls.published).toHaveLength(1);
    expect(calls.published[0]).toMatchObject({ phone: '972521234567', photoIds: ['p1', 'p2'], channel: 'web' });
    expect(r.replies[0].link?.url).toContain('/listings/abc123');
  });

  it('landlord on WhatsApp skips the OTP because the channel verifies the number', async () => {
    const { services, calls } = fakeServices();
    const r = await run(newBotSession('wa:972521234567', 'whatsapp', 'ar', '972521234567'), [text('بدي انشر شقة'), button('skip_photos'), text('شقة للبيع في الناصرة 4 غرف السعر 1.2 مليون'), text('تأكيد')], services);
    expect(r.session.state).toBe('landlord_published');
    expect(calls.otp).toEqual([]);
    expect(calls.published[0]).toMatchObject({ phone: '972521234567' });
  });

  it('keeps asking until price, town and rooms are known', async () => {
    const { services } = fakeServices();
    const r = await run(newBotSession('s', 'web'), [text('hi'), button('landlord'), button('skip_photos'), text('شقة حلوة للايجار')], services);
    expect(r.session.state).toBe('landlord_details');
    expect(r.session.draft?.missing).toEqual(['price', 'town', 'rooms']);
    const done = await run(r.session, [text('في طمرة 3 غرف 2500 شيكل')], services);
    expect(done.session.state).toBe('landlord_review');
    expect(done.session.draft).toMatchObject({ town: 'tamra', rooms: 3, price: 2500 });
  });

  it('tells the landlord when discriminatory wording was removed', async () => {
    const { services } = fakeServices();
    const r = await run(newBotSession('s', 'web'), [text('hi'), button('landlord'), button('skip_photos'), text('شقة للايجار بحيفا 3 غرف 3000 شيكل للعرب فقط')], services);
    expect(r.session.draft?.removedPhrases).toEqual(['للعرب فقط']);
    expect(r.replies[0].text).toContain('للعرب فقط');
    expect(r.session.draft?.descAr).not.toContain('للعرب');
  });

  it('edits a single field', async () => {
    const { services } = fakeServices();
    const base = await run(newBotSession('s', 'web'), [text('hi'), button('landlord'), button('skip_photos'), text('شقة للايجار بحيفا 3 غرف 3000 شيكل')], services);
    const r = await run(base.session, [button('edit'), button('price'), text('abc'), text('3400')], services);
    expect(r.visited).toEqual(['landlord_edit_pick', 'landlord_edit_value', 'landlord_edit_value', 'landlord_review']);
    expect(r.session.draft?.price).toBe(3400);
    expect(r.session.draft?.descAr).toContain('3,400');
  });

  it('keeps hand edits when more text arrives and the draft is rewritten', async () => {
    const { services } = fakeServices();
    const base = await run(newBotSession('s', 'web'), [text('hi'), button('landlord'), button('skip_photos'), text('شقة للايجار 3 غرف 3000 شيكل')], services);
    expect(base.session.state).toBe('landlord_details'); // town still missing
    const card = { ...base.session.draft!, price: 2900, titleAr: 'شقة مشمسة قرب البحر' };
    const r = await run(base.session, [{ type: 'draft', draft: card }, text('في عكا مع موقف')], services);
    expect(r.session.state).toBe('landlord_review');
    expect(r.session.draft).toMatchObject({ town: 'akko', parking: true, price: 2900, titleAr: 'شقة مشمسة قرب البحر' });
    expect(r.session.draft?.descAr).toContain('2,900');
  });

  it('tenant: town → budget → rooms → matches → alert', async () => {
    const { services, calls } = fakeServices();
    const r = await run(newBotSession('wa:972521234567', 'whatsapp', 'ar', '972521234567'), [text('ابحث عن شقة'), text('حيفا'), text('3500'), button('rooms_3'), button('set_alert')], services);
    expect(r.visited).toEqual(['tenant_town', 'tenant_budget', 'tenant_rooms', 'tenant_results', 'tenant_alert_set']);
    expect(calls.alerts[0]).toMatchObject({ phone: '972521234567', query: { town: 'haifa', maxPrice: 3500, rooms: 3 } });
  });

  it('offers an alert when nothing matches', async () => {
    const { services } = fakeServices({ searchListings: async () => [] });
    const r = await run(newBotSession('s', 'web'), [text('hi'), button('tenant'), button('any'), button('skip'), button('skip')], services);
    expect(r.session.state).toBe('tenant_results');
    expect(r.replies[0].cards).toBeUndefined();
    expect(r.replies[0].buttons?.[0].id).toBe('set_alert');
  });

  it('"menu" always goes back to the start', async () => {
    const { services } = fakeServices();
    const r = await run(newBotSession('s', 'web'), [text('hi'), button('tenant'), text('القائمة')], services);
    expect(r.session.state).toBe('choose_role');
  });

  it('asks for text when a voice note arrives and no transcriber is configured', async () => {
    const { services } = fakeServices();
    const r = await run(newBotSession('s', 'web'), [text('hi'), button('landlord'), { type: 'audio' }], services);
    expect(r.session.state).toBe('landlord_photos');
    expect(r.replies[0].text).toContain('🎙️');
  });
});
