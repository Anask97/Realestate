import { Camera, Check, ImagePlus, MessageCircle, PenLine, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { PhoneGate, useLabels } from '../components/blocks';
import { ChatSimulator } from '../components/ChatSimulator';
import { DraftEditor, EMPTY_DRAFT, draftProblems } from '../components/DraftEditor';
import { Badge, Button, Card, Field, LinkButton, Notice, Page, PageHeader, Spinner, Textarea, cx } from '../components/ui';
import { ApiError, api, uploadPhoto, useApp, useTitle } from '../lib/app';
import type { Listing, ListingDraft } from '../../shared/types';

type Photo = { id: string; thumb: string };

function PhotoPicker({ photos, onChange }: { photos: Photo[]; onChange(next: Photo[]): void }) {
  const { t } = useApp();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState('');

  async function add(files: FileList | null) {
    if (!files) return;
    setError('');
    const room = 10 - photos.length;
    const picked = Array.from(files).slice(0, room);
    setUploading(picked.length);
    const added: Photo[] = [];
    for (const file of picked) {
      try {
        const photo = await uploadPhoto(file);
        added.push({ id: photo.id, thumb: photo.thumb });
      } catch {
        setError(t('تعذّر رفع إحدى الصور. استخدم JPG أو PNG.', 'אחת התמונות לא עלתה. השתמשו ב-JPG או PNG.'));
      }
      setUploading((n) => n - 1);
    }
    onChange([...photos, ...added]);
    if (input.current) input.current.value = '';
  }

  return (
    <div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} />
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {photos.map((photo, i) => (
          <div key={photo.id} className="relative aspect-square overflow-hidden rounded-xl bg-sand-200">
            <img src={photo.thumb} alt="" className="size-full object-cover" />
            {i === 0 && <span className="absolute bottom-1 start-1 rounded bg-ink/70 px-1.5 text-[10px] text-sand-50">{t('الرئيسية', 'ראשית')}</span>}
            <button type="button" onClick={() => onChange(photos.filter((p) => p.id !== photo.id))} className="absolute end-1 top-1 flex size-6 items-center justify-center rounded-full bg-ink/70 text-sand-50" aria-label={t('حذف الصورة', 'מחיקת התמונה')}>
              <X className="size-3.5" />
            </button>
          </div>
        ))}
        {Array.from({ length: uploading }).map((_, i) => (
          <div key={`u${i}`} className="flex aspect-square items-center justify-center rounded-xl bg-sand-200">
            <Spinner />
          </div>
        ))}
        {photos.length + uploading < 10 && (
          <button type="button" onClick={() => input.current?.click()} className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-sand-300 text-[13px] text-sand-600 hover:border-olive-600 hover:text-olive-800">
            <ImagePlus className="size-6" />
            {t('أضف صوراً', 'הוספת תמונות')}
          </button>
        )}
      </div>
      {error && <p className="mt-2 text-xs text-clay-600">{error}</p>}
    </div>
  );
}

function FormFlow() {
  const { t, config } = useApp();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<ListingDraft>(EMPTY_DRAFT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [created, setCreated] = useState<{ url: string; flagged: boolean } | null>(null);

  async function write() {
    setError('');
    if (text.trim().length < 10) return setError(t('اكتب بضع كلمات عن البيت أولاً: البلد، الغرف، السعر…', 'כתבו קודם כמה מילים על הדירה: יישוב, חדרים, מחיר…'));
    setBusy(true);
    try {
      const res = await api<{ draft: ListingDraft }>('/ai/draft', { body: { text, photoIds: photos.map((p) => p.id) } });
      setDraft(res.draft);
      setStep(2);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429 ? t('طلبات كثيرة. جرّب بعد قليل.', 'יותר מדי בקשות. נסו בעוד רגע.') : t('تعذّرت كتابة الإعلان. جرّب مرة أخرى أو املأ الحقول يدوياً.', 'כתיבת המודעה נכשלה. נסו שוב או מלאו את השדות ידנית.'));
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    setError('');
    setBusy(true);
    try {
      const { engine: _e, removedPhrases, missing: _m, ...listing } = draft;
      const res = await api<{ url: string; flagged: boolean }>('/listings', { body: { listing, photoIds: photos.map((p) => p.id), rawText: text, removedPhrases } });
      setCreated(res);
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'invalid' ? t('بعض الحقول غير صحيحة. راجعها وحاول ثانية.', 'חלק מהשדות אינם תקינים. בדקו ונסו שוב.') : t('تعذّر الإرسال. جرّب مرة أخرى.', 'השליחה נכשלה. נסו שוב.'));
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <Card className="rise p-6 text-center">
        <span className="mx-auto mb-3 flex size-14 items-center justify-center rounded-full bg-olive-800 text-sand-50">
          <Check className="size-7" />
        </span>
        <h2 className="text-xl">{t('استلمنا إعلانك', 'המודעה התקבלה')}</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-sand-700">{t('الإعلان الآن بانتظار مراجعة قصيرة من فريقنا، وسيظهر للجميع بعد الموافقة.', 'המודעה ממתינה כעת לבדיקה קצרה של הצוות, ותופיע לכולם לאחר האישור.')}</p>
        {created.flagged && (
          <Notice tone="warn" className="mx-auto mt-4 max-w-md text-start">
            {t('حذفنا من النص عبارة تستثني الناس حسب الأصل أو الدين. سيراجع فريقنا الإعلان قبل نشره.', 'הסרנו מהטקסט ניסוח שמדיר אנשים לפי מוצא או דת. הצוות יבדוק את המודעה לפני הפרסום.')}
          </Notice>
        )}
        <div className="mt-5 flex flex-col justify-center gap-2 sm:flex-row">
          <LinkButton to={created.url} variant="olive">
            {t('معاينة الإعلان', 'תצוגה מקדימה')}
          </LinkButton>
          <LinkButton to="/services" variant="outline">
            {t('أريد شارة «موثّق من محامٍ»', 'רוצה תג «מאומת ע"י עו"ד»')}
          </LinkButton>
        </div>
      </Card>
    );
  }

  const stepLabels = [t('الصور والتفاصيل', 'תמונות ופרטים'), t('راجع الإعلان', 'בדיקת המודעה'), t('تحقّق وانشر', 'אימות ופרסום')];

  return (
    <div className="space-y-4">
      <ol className="flex gap-2 text-[13px]">
        {stepLabels.map((label, i) => (
          <li key={label} className={cx('flex flex-1 items-center gap-2 rounded-xl border px-3 py-2', step === i + 1 ? 'border-olive-800 bg-olive-800 text-sand-50' : step > i + 1 ? 'border-olive-200 bg-olive-50 text-olive-800' : 'border-sand-200 text-sand-500')}>
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-current/15 text-[11px] font-bold tnum">{step > i + 1 ? <Check className="size-3" /> : i + 1}</span>
            <span className="hidden truncate sm:inline">{label}</span>
          </li>
        ))}
      </ol>

      {step === 1 && (
        <Card className="space-y-5 p-4 sm:p-6">
          <div>
            <h2 className="mb-1 flex items-center gap-2 text-base">
              <Camera className="size-4 text-olive-600" />
              {t('صور البيت', 'תמונות הדירה')}
            </h2>
            <p className="mb-3 text-[13px] text-sand-600">{t('حتى 10 صور. الصورة الأولى هي الرئيسية.', 'עד 10 תמונות. הראשונה היא התמונה הראשית.')}</p>
            <PhotoPicker photos={photos} onChange={setPhotos} />
          </div>
          <Field label={t('اكتب عن البيت بكلماتك — بالعربية أو بالعبرية، واللهجة مقبولة', 'כתבו על הדירה במילים שלכם — בעברית או בערבית')} error={error}>
            <Textarea
              rows={5}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('مثال: شقة للإيجار بحيفا، 3 غرف، 80 متر، طابق ثاني مع مصعد، فيها ممد وموقف، مرممة، 3200 شيكل، الدخول أول الشهر', 'לדוגמה: דירה להשכרה בחיפה, 3 חדרים, 80 מ"ר, קומה שנייה עם מעלית, ממ"ד וחניה, משופצת, 3200 ש"ח, כניסה בתחילת החודש')}
            />
          </Field>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button size="lg" onClick={write} loading={busy}>
              <Sparkles className="size-5" />
              {t('اكتب الإعلان بالعربية والعبرية', 'כתבו את המודעה בערבית ובעברית')}
            </Button>
            <Button
              size="lg"
              variant="ghost"
              onClick={() => {
                setDraft(EMPTY_DRAFT);
                setStep(2);
              }}
            >
              {t('أملأ الحقول بنفسي', 'אמלא את השדות בעצמי')}
            </Button>
          </div>
        </Card>
      )}

      {step === 2 && (
        <Card className="space-y-4 p-4 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base">{t('راجع كل حقل وعدّل ما يلزم', 'בדקו כל שדה ותקנו לפי הצורך')}</h2>
              <p className="text-[13px] text-sand-600">{t('ما تؤكّده هنا هو ما سيُنشر.', 'מה שתאשרו כאן הוא מה שיפורסם.')}</p>
            </div>
            {draft.titleAr && <Badge tone="olive">{draft.engine === 'claude' ? t('كتبه الذكاء الاصطناعي', 'נכתב ע"י AI') : t('مسودة أساسية', 'טיוטה בסיסית')}</Badge>}
          </div>
          {draft.titleAr && draft.engine === 'basic' && config.aiEngine === 'basic' && (
            <Notice>{t('كاتب الذكاء الاصطناعي غير مفعّل حالياً، فهذه مسودة مبسّطة من التفاصيل التي كتبتها. يمكنك تحسين النص بنفسك.', 'כותב ה-AI אינו פעיל כרגע, ולכן זו טיוטה פשוטה מהפרטים שכתבתם. אפשר לשפר את הטקסט בעצמכם.')}</Notice>
          )}
          {draft.removedPhrases.length > 0 && (
            <Notice tone="warn" title={t('حذفنا عبارة من الإعلان', 'הסרנו ניסוח מהמודעה')}>
              {t('لا ننشر إعلانات تستثني الناس حسب الأصل أو الدين', 'איננו מפרסמים מודעות שמדירות אנשים לפי מוצא או דת')} («{draft.removedPhrases.join('»، «')}»). {t('سيراجع فريقنا الإعلان.', 'הצוות יבדוק את המודעה.')}
            </Notice>
          )}
          <DraftEditor draft={draft} onChange={setDraft} showErrors={showErrors} />
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setStep(1)}>
              {t('رجوع', 'חזרה')}
            </Button>
            <Button
              variant="olive"
              className="flex-1 sm:flex-none"
              onClick={() => {
                if (draftProblems(draft).length) return setShowErrors(true);
                setStep(3);
              }}
            >
              {t('التفاصيل صحيحة — التالي', 'הפרטים נכונים — המשך')}
            </Button>
          </div>
        </Card>
      )}

      {step === 3 && (
        <div className="space-y-3">
          <PhoneGate reason={t('قبل النشر نرسل رمزاً لمرة واحدة إلى هاتفك. رقمك يظهر للمهتمين عبر زر واتساب فقط.', 'לפני הפרסום נשלח קוד חד-פעמי לטלפון. המספר יוצג למתעניינים רק דרך כפתור הוואטסאפ.')}>
            <Card className="space-y-3 p-4 sm:p-6">
              <Notice tone="ok" title={t('تم التحقق من رقم هاتفك', 'מספר הטלפון אומת')} />
              <p className="text-sm text-sand-700">{t('بالضغط على «أرسل للمراجعة» أنت تؤكد أنك صاحب البيت أو مخوّل بعرضه، وأن التفاصيل صحيحة.', 'בלחיצה על «שליחה לבדיקה» אתם מאשרים שאתם בעלי הדירה או מורשים להציעה, ושהפרטים נכונים.')}</p>
              {error && <p className="text-sm text-clay-600">{error}</p>}
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setStep(2)}>
                  {t('رجوع', 'חזרה')}
                </Button>
                <Button size="md" className="flex-1 sm:flex-none" onClick={publish} loading={busy}>
                  {t('أرسل للمراجعة', 'שליחה לבדיקה')}
                </Button>
              </div>
            </Card>
          </PhoneGate>
          <Button variant="ghost" size="sm" onClick={() => setStep(2)}>
            {t('رجوع للتعديل', 'חזרה לעריכה')}
          </Button>
        </div>
      )}
    </div>
  );
}

function MyListings() {
  const { t, me } = useApp();
  const L = useLabels();
  const [listings, setListings] = useState<Array<Listing & { previewUrl: string }>>([]);
  useEffect(() => {
    if (!me.owner) return setListings([]);
    api<{ listings: Array<Listing & { previewUrl: string }> }>('/my/listings')
      .then((res) => setListings(res.listings))
      .catch(() => {});
  }, [me.owner]);
  if (!listings.length) return null;
  const statusLabel = { pending: t('بانتظار المراجعة', 'ממתינה לבדיקה'), active: t('منشور', 'מפורסמת'), rejected: t('مرفوض', 'נדחתה'), archived: t('مؤرشف', 'בארכיון') };
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-lg">{t('إعلاناتي', 'המודעות שלי')}</h2>
      <div className="divide-y divide-sand-200 rounded-2xl border border-sand-200 bg-white">
        {listings.map((l) => (
          <Link key={l.id} to={l.previewUrl} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-sand-100">
            <span className="min-w-0 truncate text-sm font-medium">{L.title(l)}</span>
            <Badge tone={l.status === 'active' ? 'olive' : l.status === 'rejected' ? 'clay' : 'saffron'}>{statusLabel[l.status]}</Badge>
          </Link>
        ))}
      </div>
    </section>
  );
}

export default function AddListing() {
  const { t } = useApp();
  useTitle(t('أضف بيتك', 'פרסום דירה'));
  const [mode, setMode] = useState<'chat' | 'form'>('chat');
  const tabs = [
    { id: 'chat' as const, icon: MessageCircle, label: t('محادثة واتساب', 'שיחת וואטסאפ'), sub: t('أرسل صوراً ورسالة', 'שלחו תמונות והודעה') },
    { id: 'form' as const, icon: PenLine, label: t('نموذج عادي', 'טופס רגיל'), sub: t('خطوة بخطوة', 'צעד אחר צעד') },
  ];
  return (
    <Page narrow className="!max-w-3xl">
      <PageHeader title={t('انشر بيتك مجاناً', 'פרסמו את הדירה בחינם')} lead={t('أرسل الصور واكتب التفاصيل بكلماتك. نكتب الإعلان بالعربية والعبرية، وأنت تراجع كل حقل قبل النشر.', 'שלחו תמונות וכתבו את הפרטים במילים שלכם. אנחנו כותבים את המודעה בערבית ובעברית, ואתם בודקים כל שדה לפני הפרסום.')} />
      <div className="mb-4 grid grid-cols-2 gap-2" role="tablist">
        {tabs.map((tab) => (
          <button key={tab.id} type="button" role="tab" aria-selected={mode === tab.id} onClick={() => setMode(tab.id)} className={cx('flex items-center gap-2.5 rounded-xl border p-3 text-start transition-colors', mode === tab.id ? 'border-olive-800 bg-white ring-1 ring-olive-800' : 'border-sand-200 bg-white/60 hover:border-olive-500')}>
            <tab.icon className={cx('size-5 shrink-0', mode === tab.id ? 'text-olive-800' : 'text-sand-500')} />
            <span className="leading-tight">
              <span className="block text-sm font-semibold">{tab.label}</span>
              <span className="block text-xs text-sand-600">{tab.sub}</span>
            </span>
          </button>
        ))}
      </div>
      {mode === 'chat' ? (
        <>
          <ChatSimulator />
          <p className="mt-2 min-h-14 pe-16 text-xs text-sand-600 md:min-h-0 md:pe-0">{t('هذه محاكاة داخل الموقع لبوت واتساب — نفس المحادثة ستعمل قريباً على واتساب نفسه.', 'זו סימולציה בתוך האתר של בוט הוואטסאפ — אותה שיחה תפעל בקרוב בוואטסאפ עצמו.')}</p>
        </>
      ) : (
        <FormFlow />
      )}
      <MyListings />
    </Page>
  );
}
