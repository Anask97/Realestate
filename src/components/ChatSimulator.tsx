import { CheckCheck, ExternalLink, Paperclip, Pencil, RotateCcw, Send } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, uploadPhoto, useApp } from '../lib/app';
import type { BotEvent, BotReply } from '../../shared/bot';
import type { ListingDraft } from '../../shared/types';
import { VerifiedBadge } from './blocks';
import { DraftEditor } from './DraftEditor';
import { Button, Money, Sheet, cx } from './ui';

type NewMessage = { from: 'user'; text?: string; image?: string } | ({ from: 'bot' } & BotReply);
type Message = NewMessage & { id: number };

function sessionId(fresh = false): string {
  const make = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  try {
    let id = fresh ? null : localStorage.getItem('dari_chat');
    if (!id) {
      id = make();
      localStorage.setItem('dari_chat', id);
    }
    return id;
  } catch {
    return make();
  }
}

const relative = (url: string) => {
  try {
    const u = new URL(url, location.origin);
    return u.pathname + u.search;
  } catch {
    return url;
  }
};

/**
 * WhatsApp-style chat running the real bot state machine (shared/bot.ts) through /api/bot/message.
 * The same machine will sit behind the WhatsApp Business webhook; this is its in-app simulator.
 */
export function ChatSimulator() {
  const { t, lang, reloadMe } = useApp();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<ListingDraft | null>(null);
  const [botState, setBotState] = useState('');
  const session = useRef(sessionId());
  const counter = useRef(0);
  const scroller = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const frame = useRef<HTMLDivElement>(null);

  const push = useCallback((items: NewMessage[]) => {
    setMessages((prev) => [...prev, ...items.map((m) => ({ ...m, id: ++counter.current }))]);
  }, []);

  const send = useCallback(
    async (event: BotEvent, reset = false) => {
      setBusy(true);
      try {
        const res = await api<{ replies: BotReply[]; state: string }>('/bot/message', { body: { sessionId: session.current, event, lang, reset } });
        push(res.replies.map((r) => ({ ...r, from: 'bot' as const })));
        setBotState(res.state);
        if (res.state === 'landlord_published' || res.state === 'tenant_alert_set') reloadMe().catch(() => {});
      } catch {
        push([{ from: 'bot', text: t('حدث خطأ في الاتصال. جرّب مرة أخرى.', 'אירעה שגיאת תקשורת. נסו שוב.') }]);
      } finally {
        setBusy(false);
      }
    },
    [lang, push, reloadMe, t],
  );

  const start = useCallback(() => {
    session.current = sessionId(true);
    setMessages([]);
    send({ type: 'text', text: lang === 'he' ? 'שלום' : 'مرحبا' }, true);
  }, [lang, send]);

  // Start a fresh conversation when the page opens.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    start();
  }, [start]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
    // On phones, keep the whole chat (including the reply bar) on screen once the conversation is under way.
    if (messages.length > 1) frame.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [messages, busy]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setInput('');
    push([{ from: 'user', text }]);
    send({ type: 'text', text });
  }

  async function attach(files: FileList | null) {
    if (!files?.length) return;
    for (const file of Array.from(files).slice(0, 10)) {
      setBusy(true);
      try {
        const photo = await uploadPhoto(file);
        push([{ from: 'user', image: photo.thumb }]);
        await send({ type: 'image', photoId: photo.id });
      } catch {
        push([{ from: 'bot', text: t('تعذّر رفع الصورة. جرّب صورة أخرى (JPG أو PNG).', 'העלאת התמונה נכשלה. נסו תמונה אחרת (JPG או PNG).') }]);
        setBusy(false);
      }
    }
    if (fileInput.current) fileInput.current.value = '';
  }

  const choose = (id: string, label: string) => {
    if (busy) return;
    push([{ from: 'user', text: label }]);
    send({ type: 'button', id });
  };

  const lastBot = [...messages].reverse().find((m) => m.from === 'bot');
  // Only the newest draft card can be edited, and only while the bot is still collecting or reviewing it.
  const latestDraftId = [...messages].reverse().find((m) => m.from === 'bot' && m.draft)?.id;
  const canEditDraft = botState === 'landlord_review' || botState === 'landlord_details';

  return (
    <div ref={frame} className="scroll-mb-36 scroll-mt-16 overflow-hidden rounded-2xl border border-sand-300 bg-chat">
      <div className="flex items-center gap-3 bg-wa-dark px-4 py-2.5 text-white">
        <span className="flex size-9 items-center justify-center rounded-full bg-white/15 font-bold">د</span>
        <div className="flex-1 leading-tight">
          <p className="text-sm font-semibold">{t('داري — بوت واتساب', 'דארי — בוט וואטסאפ')}</p>
          <p className="text-[11px] text-white/75">{busy ? t('يكتب الآن…', 'מקליד/ה…') : t('محاكاة داخل الموقع', 'סימולציה בתוך האתר')}</p>
        </div>
        <button type="button" onClick={start} className="flex size-9 items-center justify-center rounded-full hover:bg-white/10" aria-label={t('محادثة جديدة', 'שיחה חדשה')} title={t('محادثة جديدة', 'שיחה חדשה')}>
          <RotateCcw className="size-4" />
        </button>
      </div>

      <div ref={scroller} className="h-[calc(100dvh-25rem)] min-h-64 space-y-2 overflow-y-auto p-3 sm:h-[520px]" aria-live="polite">
        {messages.map((m) =>
          m.from === 'user' ? (
            <div key={m.id} className="rise ms-auto w-fit max-w-[85%] rounded-xl rounded-ee-sm bg-bubble px-3 py-1.5 text-[14px] shadow-sm">
              {m.image ? <img src={m.image} alt="" className="my-1 h-32 w-44 rounded-lg object-cover" /> : <p className="whitespace-pre-line">{m.text}</p>}
              <CheckCheck className="ms-auto size-3.5 text-sky-500" aria-hidden />
            </div>
          ) : (
            <div key={m.id} className="rise w-fit max-w-[92%] space-y-2 rounded-xl rounded-es-sm bg-white px-3 py-2 text-[14px] shadow-sm">
              <p className="whitespace-pre-line leading-relaxed">{m.text}</p>
              {m.draft && (
                <Button size="sm" variant="outline" onClick={() => setEditing(m.draft!)} disabled={busy || !canEditDraft || m.id !== latestDraftId}>
                  <Pencil className="size-3.5" />
                  {t('عدّل الحقول مباشرة', 'עריכת השדות ישירות')}
                </Button>
              )}
              {m.link && (
                <Link to={relative(m.link.url)} className="flex items-center gap-1.5 rounded-lg bg-olive-50 px-3 py-2 text-[13px] font-semibold text-olive-800 hover:bg-olive-100">
                  <ExternalLink className="size-3.5" />
                  {m.link.label}
                </Link>
              )}
              {m.cards?.map((card) => (
                <Link key={card.id} to={relative(card.url)} className="flex gap-2.5 rounded-lg border border-sand-200 bg-sand-50 p-2 hover:border-olive-500">
                  {card.thumb ? <img src={card.thumb} alt="" className="size-16 shrink-0 rounded-md object-cover" /> : <span className="size-16 shrink-0 rounded-md bg-olive-100" />}
                  <span className="min-w-0 text-[13px] leading-snug">
                    <span className="line-clamp-1 font-semibold">{card.title}</span>
                    <Money value={card.price} className="block font-bold text-olive-900" />
                    {card.verified && <VerifiedBadge className="mt-0.5 !px-1.5 !text-[10px]" />}
                  </span>
                </Link>
              ))}
            </div>
          ),
        )}
        {busy && (
          <div className="w-fit rounded-xl bg-white px-4 py-3 shadow-sm" aria-hidden>
            <span className="flex gap-1">
              {[0, 1, 2].map((i) => (
                <span key={i} className="size-1.5 animate-bounce rounded-full bg-sand-400" style={{ animationDelay: `${i * 0.15}s` }} />
              ))}
            </span>
          </div>
        )}
      </div>

      {/* Quick replies for the latest bot message */}
      {lastBot && !busy && (lastBot.buttons?.length || lastBot.options?.length) ? (
        <div className={cx('no-scrollbar flex gap-2 border-t border-sand-300/60 bg-sand-50/70 px-3 py-2', lastBot.options?.length ? 'overflow-x-auto' : 'flex-wrap')}>
          {[...(lastBot.buttons ?? []), ...(lastBot.options ?? [])].map((b) => (
            <button key={b.id} type="button" onClick={() => choose(b.id, b.label)} className="h-9 shrink-0 rounded-full border border-wa-dark/40 bg-white px-3.5 text-[13px] font-medium text-wa-dark hover:bg-wa-dark hover:text-white">
              {b.label}
            </button>
          ))}
        </div>
      ) : null}

      <form onSubmit={submit} className="flex items-center gap-2 border-t border-sand-300/60 bg-sand-50 p-2">
        <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => attach(e.target.files)} />
        <button type="button" onClick={() => fileInput.current?.click()} className="flex size-10 shrink-0 items-center justify-center rounded-full text-sand-600 hover:bg-sand-200" aria-label={t('أرفق صوراً', 'צירוף תמונות')}>
          <Paperclip className="size-5" />
        </button>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t('اكتب رسالة', 'כתבו הודעה')}
          className="h-10 min-w-0 flex-1 rounded-full border border-sand-300 bg-white px-4 text-[15px] focus:border-wa-dark focus:outline-none"
          aria-label={t('اكتب رسالة', 'כתבו הודעה')}
        />
        <button type="submit" disabled={!input.trim() || busy} className="flex size-10 shrink-0 items-center justify-center rounded-full bg-wa-dark text-white disabled:opacity-40" aria-label={t('إرسال', 'שליחה')}>
          <Send className="size-4 -scale-x-100" />
        </button>
      </form>

      <Sheet open={!!editing} onClose={() => setEditing(null)} title={t('تعديل تفاصيل الإعلان', 'עריכת פרטי המודעה')}>
        {editing && (
          <div className="space-y-4">
            <DraftEditor draft={editing} onChange={setEditing} showErrors />
            <Button
              variant="olive"
              className="w-full"
              onClick={() => {
                const draft = editing;
                setEditing(null);
                push([{ from: 'user', text: t('عدّلتُ التفاصيل ✏️', 'עדכנתי את הפרטים ✏️') }]);
                send({ type: 'draft', draft });
              }}
            >
              {t('حفظ التعديلات', 'שמירת השינויים')}
            </Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
