import { BadgeCheck, BellRing, Check, Copy, Download, FileText, Mail, Plus, Share2, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { PhoneGate } from '../components/blocks';
import { Logo, WhatsAppIcon } from '../components/Layout';
import { AButton, Badge, Button, Card, Disclaimer, Empty, Field, Input, Money, Notice, NumberInput, Page, Segmented, Select, Spinner, cx } from '../components/ui';
import { ApiError, api, useApp, useTitle, waLink } from '../lib/app';
import { downloadReceipt } from '../lib/receipt';
import { formatPhone } from '../../shared/phone';
import { formatDate, periodLabel, reminderSubject, reminderText } from '../../shared/reminderText';
import { INCOME_RANGES, type IncomeRange, type Lang, type Payment, type PublicPassport, type ReminderSchedule, type TenantProfile } from '../../shared/types';
import { ToolPage } from './ToolsBasic';

const INCOME_LABELS: Record<IncomeRange, { ar: string; he: string }> = {
  lt6: { ar: 'حتى 6,000 ₪', he: 'עד 6,000 ₪' },
  '6to9': { ar: '6,000–9,000 ₪', he: '6,000–9,000 ₪' },
  '9to13': { ar: '9,000–13,000 ₪', he: '9,000–13,000 ₪' },
  '13to18': { ar: '13,000–18,000 ₪', he: '13,000–18,000 ₪' },
  gt18: { ar: 'أكثر من 18,000 ₪', he: 'מעל 18,000 ₪' },
};

// ───────────── d) tenant passport ─────────────

/** The shareable card. Labels are in Arabic and Hebrew together, so either side can read it. */
function PassportCardView({ passport }: { passport: PublicPassport }) {
  const rows: Array<[string, string, string]> = [
    ['رقم الهوية', 'ת"ז', `•••••${passport.idLast4}`],
    ['العمل', 'עיסוק', passport.job || '—'],
    ['الدخل الشهري (نطاق)', 'הכנסה חודשית (טווח)', passport.incomeRange ? `${INCOME_LABELS[passport.incomeRange].ar}` : '—'],
    ['عدد أفراد الأسرة', 'מספר נפשות', passport.familySize ? String(passport.familySize) : '—'],
    ['مُعرِّفون', 'ממליצים', String(passport.referencesCount)],
  ];
  return (
    <div className="overflow-hidden rounded-3xl border border-olive-800 bg-white shadow-xl shadow-ink/10">
      <div className="pattern-stars bg-olive-900 p-5 text-sand-50">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-olive-200">جواز المستأجر · דרכון שוכר</p>
          <span className="flex items-center gap-1 rounded-full bg-saffron-500 px-2.5 py-1 text-xs font-bold text-ink">
            <BadgeCheck className="size-4" />
            موثّق · מאומת
          </span>
        </div>
        <p className="mt-4 text-2xl font-bold">{passport.name}</p>
        <p className="mt-0.5 text-xs text-olive-200">
          تم التحقق · אומת: <bdi dir="ltr">{formatDate(passport.verifiedAt)}</bdi>
        </p>
      </div>
      <dl className="divide-y divide-sand-200 px-5">
        {rows.map(([ar, he, value]) => (
          <div key={ar} className="flex items-center justify-between gap-3 py-3">
            <dt className="text-[13px] leading-tight text-sand-600">
              <span lang="ar">{ar}</span>
              <span className="block text-[11px] text-sand-500" lang="he">
                {he}
              </span>
            </dt>
            <dd className="text-sm font-semibold">
              <bdi>{value}</bdi>
            </dd>
          </div>
        ))}
      </dl>
      <p className="border-t border-sand-200 bg-sand-100 px-5 py-3 text-[11px] leading-relaxed text-sand-600">
        <span lang="ar">راجع فريق داري مستندات المستأجر. المستندات نفسها ورقم الهوية الكامل لا تُعرض.</span>{' '}
        <span lang="he">צוות דארי בדק את מסמכי השוכר. המסמכים עצמם ומספר הזהות המלא אינם מוצגים.</span>
      </p>
    </div>
  );
}

export function PassportPublic() {
  const { token } = useParams();
  const { t } = useApp();
  const [passport, setPassport] = useState<PublicPassport | null | 'missing'>(null);
  useTitle(t('جواز المستأجر', 'דרכון שוכר'));
  useEffect(() => {
    api<{ passport: PublicPassport }>(`/passport/${token}`)
      .then((res) => setPassport(res.passport))
      .catch(() => setPassport('missing'));
  }, [token]);
  return (
    <Page narrow className="!max-w-md">
      {passport === null ? (
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      ) : passport === 'missing' ? (
        <Empty title={t('الرابط غير صالح أو أُلغي', 'הקישור אינו תקף או שבוטל')}>{t('اطلب من المستأجر رابطاً جديداً.', 'בקשו מהשוכר קישור חדש.')}</Empty>
      ) : (
        <>
          <PassportCardView passport={passport} />
          <div className="mt-5 flex justify-center opacity-80">
            <Logo />
          </div>
        </>
      )}
    </Page>
  );
}

function PassportEditor() {
  const { t, lang } = useApp();
  const [profile, setProfile] = useState<TenantProfile | null>(null);
  const [form, setForm] = useState({ name: '', idLast4: '', job: '', incomeRange: '' as IncomeRange | '', familySize: null as number | null, references: [{ name: '', phone: '', relation: '' }] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = (p: TenantProfile) => {
    setProfile(p);
    setForm({ name: p.name, idLast4: p.idLast4, job: p.job, incomeRange: p.incomeRange, familySize: p.familySize, references: p.references.length ? p.references : [{ name: '', phone: '', relation: '' }] });
  };
  useEffect(() => {
    api<{ profile: TenantProfile }>('/my/passport')
      .then((res) => load(res.profile))
      .catch(() => {});
  }, []);

  if (!profile) return <Spinner className="mx-auto my-10" />;
  const locked = profile.status === 'submitted' || profile.status === 'verified';
  const canShare = 'share' in navigator;
  const shareUrl = profile.shareToken ? `${location.origin}/passport/${profile.shareToken}` : '';

  async function save(submit: boolean) {
    setError('');
    if (submit && profile!.documents.length === 0) return setError(t('ارفع مستنداً واحداً على الأقل (قسيمة راتب، عقد عمل…).', 'העלו לפחות מסמך אחד (תלוש שכר, חוזה עבודה…).'));
    setBusy(true);
    try {
      const res = await api<{ profile: TenantProfile }>('/my/passport', { method: 'PUT', body: { ...form, submit } });
      load(res.profile);
    } catch (err) {
      const fields = err instanceof ApiError ? err.fields : [];
      setError(fields.includes('idLast4') ? t('اكتب آخر 4 أرقام فقط من الهوية.', 'כתבו רק את 4 הספרות האחרונות של ת"ז.') : t('أكمل الاسم، آخر 4 أرقام من الهوية، نطاق الدخل وعدد أفراد الأسرة.', 'השלימו שם, 4 ספרות אחרונות של ת"ז, טווח הכנסה ומספר נפשות.'));
    } finally {
      setBusy(false);
    }
  }

  async function upload(files: FileList | null) {
    if (!files?.[0]) return;
    setError('');
    setBusy(true);
    try {
      const body = new FormData();
      body.append('file', files[0]);
      const res = await api<{ profile: TenantProfile }>('/my/passport/documents', { form: body });
      setProfile(res.profile);
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'file_too_large' ? t('الملف أكبر من 12MB.', 'הקובץ גדול מ-12MB.') : t('نقبل PDF أو صورة (JPG/PNG) فقط، حتى 6 ملفات.', 'מתקבלים רק PDF או תמונה (JPG/PNG), עד 6 קבצים.'));
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  const reopen = async () => load((await api<{ profile: TenantProfile }>('/my/passport/reopen', { method: 'POST' })).profile);
  const removeDoc = async (id: string) => setProfile((await api<{ profile: TenantProfile }>(`/my/passport/documents/${id}`, { method: 'DELETE' })).profile);
  const setRef = (i: number, key: 'name' | 'phone' | 'relation', value: string) => setForm((f) => ({ ...f, references: f.references.map((r, j) => (j === i ? { ...r, [key]: value } : r)) }));

  return (
    <div className="space-y-4">
      {profile.status === 'verified' && profile.shareToken && (
        <Card className="space-y-4 p-4 sm:p-6">
          <Notice tone="ok" title={t('جوازك موثّق وجاهز للمشاركة', 'הדרכון שלכם מאומת ומוכן לשיתוף')} />
          <PassportCardView passport={{ name: profile.name, idLast4: profile.idLast4, job: profile.job, incomeRange: profile.incomeRange, familySize: profile.familySize, referencesCount: profile.references.length, verifiedAt: profile.reviewedAt ?? '' }} />
          <div className="flex flex-col gap-2 sm:flex-row">
            <AButton variant="whatsapp" href={waLink('', t(`مرحباً، هذا جواز المستأجر الموثّق الخاص بي في داري:\n${shareUrl}`, `שלום, זה דרכון השוכר המאומת שלי בדארי:\n${shareUrl}`))} target="_blank" rel="noopener noreferrer">
              <WhatsAppIcon className="size-5" />
              {t('شارك عبر واتساب', 'שיתוף בוואטסאפ')}
            </AButton>
            <Button
              variant="outline"
              onClick={async () => {
                if (canShare) await navigator.share({ url: shareUrl, title: t('جواز المستأجر', 'דרכון שוכר') }).catch(() => {});
                else {
                  await navigator.clipboard.writeText(shareUrl).catch(() => {});
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }
              }}
            >
              {copied ? <Check className="size-4" /> : canShare ? <Share2 className="size-4" /> : <Copy className="size-4" />}
              {copied ? t('تم النسخ', 'הועתק') : t('انسخ / شارك الرابط', 'העתקה / שיתוף הקישור')}
            </Button>
          </div>
        </Card>
      )}
      {profile.status === 'submitted' && <Notice tone="warn" title={t('الجواز قيد المراجعة', 'הדרכון בבדיקה')}>{t('فريقنا يراجع المستندات. سنخبرك عند التوثيق.', 'הצוות בודק את המסמכים. נעדכן כשהאימות יסתיים.')}</Notice>}
      {profile.status === 'rejected' && <Notice tone="error" title={t('لم نتمكن من توثيق الجواز', 'לא הצלחנו לאמת את הדרכון')}>{profile.reviewNote || t('عدّل البيانات أو المستندات وأرسل من جديد.', 'עדכנו את הפרטים או המסמכים ושלחו שוב.')}</Notice>}

      <Card className="space-y-4 p-4 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base">{t('بياناتك', 'הפרטים שלכם')}</h2>
          {locked && (
            <Button variant="ghost" size="sm" onClick={reopen}>
              {t('تعديل', 'עריכה')}
            </Button>
          )}
        </div>
        {locked && profile.status === 'verified' && <p className="text-xs text-sand-600">{t('التعديل يلغي رابط المشاركة الحالي إلى أن يُوثَّق الجواز من جديد.', 'עריכה מבטלת את קישור השיתוף הנוכחי עד שהדרכון יאומת מחדש.')}</p>}
        <fieldset disabled={locked} className="grid grid-cols-2 gap-3 disabled:opacity-70">
          <Field label={t('الاسم الكامل', 'שם מלא')} className="col-span-2 sm:col-span-1">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" />
          </Field>
          <Field label={t('آخر 4 أرقام من الهوية', '4 ספרות אחרונות של ת"ז')} hint={t('لا نطلب الرقم الكامل ولا نخزّنه.', 'איננו מבקשים או שומרים את המספר המלא.')} className="col-span-2 sm:col-span-1">
            <Input value={form.idLast4} onChange={(e) => setForm({ ...form, idLast4: e.target.value.replace(/\D/g, '').slice(0, 4) })} inputMode="numeric" maxLength={4} dir="ltr" className="text-start tracking-widest tnum" />
          </Field>
          <Field label={t('العمل / مكان العمل', 'עיסוק / מקום עבודה')} className="col-span-2 sm:col-span-1">
            <Input value={form.job} onChange={(e) => setForm({ ...form, job: e.target.value })} />
          </Field>
          <Field label={t('عدد أفراد الأسرة', 'מספר נפשות')}>
            <NumberInput value={form.familySize} onValue={(v) => setForm({ ...form, familySize: v === null ? null : Math.round(v) })} min={1} max={20} />
          </Field>
          <Field label={t('دخل الأسرة الشهري (نطاق)', 'הכנסה חודשית למשק הבית (טווח)')} className="col-span-2 sm:col-span-1">
            <Select value={form.incomeRange} onChange={(e) => setForm({ ...form, incomeRange: e.target.value as IncomeRange })}>
              <option value="">{t('اختر', 'בחרו')}</option>
              {INCOME_RANGES.map((r) => (
                <option key={r} value={r}>
                  {INCOME_LABELS[r][lang]}
                </option>
              ))}
            </Select>
          </Field>
          <div className="col-span-2 space-y-2">
            <p className="text-[13px] font-medium text-sand-700">{t('مُعرِّفون (مؤجّر سابق، مشغّل…) — حتى 3', 'ממליצים (משכיר קודם, מעסיק…) — עד 3')}</p>
            {form.references.map((ref, i) => (
              <div key={i} className="grid grid-cols-3 gap-2">
                <Input placeholder={t('الاسم', 'שם')} value={ref.name} onChange={(e) => setRef(i, 'name', e.target.value)} />
                <Input placeholder={t('الهاتف', 'טלפון')} type="tel" dir="ltr" className="text-start" value={ref.phone} onChange={(e) => setRef(i, 'phone', e.target.value)} />
                <Input placeholder={t('الصلة', 'קשר')} value={ref.relation} onChange={(e) => setRef(i, 'relation', e.target.value)} />
              </div>
            ))}
            {form.references.length < 3 && (
              <button type="button" className="text-[13px] text-olive-700 underline" onClick={() => setForm({ ...form, references: [...form.references, { name: '', phone: '', relation: '' }] })}>
                + {t('أضف مُعرِّفاً', 'הוספת ממליץ')}
              </button>
            )}
            <p className="text-xs text-sand-500">{t('أرقام المُعرِّفين تبقى عندنا للتحقق فقط ولا تظهر في البطاقة.', 'מספרי הממליצים נשמרים אצלנו לצורך האימות בלבד ואינם מופיעים בכרטיס.')}</p>
          </div>
        </fieldset>
      </Card>

      <Card className="space-y-3 p-4 sm:p-6">
        <h2 className="text-base">{t('مستندات للتحقق', 'מסמכים לאימות')}</h2>
        <p className="text-[13px] text-sand-600">{t('قسائم راتب، عقد عمل، أو إثبات دخل. تُحفظ في تخزين خاص، يراها فريق المراجعة فقط، ولا تُعرض أبداً في البطاقة.', 'תלושי שכר, חוזה עבודה או אישור הכנסה. נשמרים באחסון פרטי, נראים רק לצוות הבודק, ולעולם אינם מוצגים בכרטיס.')}</p>
        {profile.documents.length > 0 && (
          <ul className="divide-y divide-sand-200 rounded-xl border border-sand-200">
            {profile.documents.map((doc) => (
              <li key={doc.id} className="flex items-center gap-2.5 px-3 py-2.5 text-sm">
                <FileText className="size-4 shrink-0 text-olive-600" />
                <span className="min-w-0 flex-1 truncate" dir="auto">
                  {doc.name}
                </span>
                <span className="shrink-0 text-xs text-sand-500 tnum" dir="ltr">
                  {Math.max(1, Math.round(doc.size / 1024))} KB
                </span>
                {!locked && (
                  <button type="button" onClick={() => removeDoc(doc.id)} className="text-sand-500 hover:text-clay-600" aria-label={t('حذف', 'מחיקה')}>
                    <Trash2 className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!locked && (
          <>
            <input ref={fileInput} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" hidden onChange={(e) => upload(e.target.files)} />
            <Button variant="outline" onClick={() => fileInput.current?.click()} loading={busy}>
              <Upload className="size-4" />
              {t('ارفع مستنداً (PDF أو صورة)', 'העלאת מסמך (PDF או תמונה)')}
            </Button>
          </>
        )}
      </Card>

      {error && (
        <p className="text-sm text-clay-600" role="alert">
          {error}
        </p>
      )}
      {!locked && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button size="lg" onClick={() => save(true)} loading={busy}>
            {t('أرسل للتوثيق', 'שליחה לאימות')}
          </Button>
          <Button size="lg" variant="outline" onClick={() => save(false)} disabled={busy}>
            {t('حفظ كمسودة', 'שמירה כטיוטה')}
          </Button>
        </div>
      )}
    </div>
  );
}

export function TenantPassport() {
  const { t, bi, config } = useApp();
  const price = config.prices.find((p) => p.id === 'tenant_passport');
  return (
    <ToolPage title={t('جواز المستأجر', 'דרכון שוכר')} lead={t('عرّف المؤجّر بنفسك مرة واحدة: ملف موثّق تشاركه برابط، من غير أن ترسل مستنداتك لكل من يطلب.', 'הציגו את עצמכם למשכיר פעם אחת: פרופיל מאומת שמשתפים בקישור, בלי לשלוח מסמכים לכל מי שמבקש.')}>
      {price && (
        <Notice className="mb-4">
          {bi(price.name)}: <Money value={price.price} className="font-semibold" /> — {t('تعبئة الملف مجانية؛ الدفع يُرتَّب مع فريقنا عند التوثيق.', 'מילוי הפרופיל חינם; התשלום מוסדר מול הצוות בעת האימות.')}
        </Notice>
      )}
      <PhoneGate reason={t('الجواز مرتبط برقم هاتفك، لذلك نتحقق منه أولاً.', 'הדרכון מקושר למספר הטלפון, ולכן מאמתים אותו קודם.')}>
        <PassportEditor />
      </PhoneGate>
      <Disclaimer className="mt-4" />
    </ToolPage>
  );
}

// ───────────── e) rent payment reminders ─────────────

function ScheduleCard({ schedule, landlordName, onChange, emailConfigured }: { schedule: ReminderSchedule; landlordName: string; onChange(next: ReminderSchedule[]): void; emailConfigured: boolean }) {
  const { t, me, config } = useApp();
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [open, setOpen] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const current = schedule.payments[0];
  const unpaid = schedule.payments.filter((p) => p.status === 'unpaid');
  const paidTotal = schedule.payments.filter((p) => p.status === 'paid').reduce((sum, p) => sum + p.amount, 0);
  const owedTotal = unpaid.reduce((sum, p) => sum + p.amount, 0);

  const vars = (p: Payment) => ({ tenantName: schedule.tenantName, propertyLabel: schedule.propertyLabel, amount: p.amount, period: p.period, dueDate: p.dueDate });

  async function act(payment: Payment, action: string, extra: Record<string, unknown> = {}) {
    setBusy(payment.id + action);
    setNote('');
    try {
      const res = await api<{ schedules: ReminderSchedule[]; emailStatus?: string }>(`/my/schedules/${schedule.id}/payments/${payment.id}`, { body: { action, ...extra } });
      onChange(res.schedules);
      if (action === 'email') {
        setNote(res.emailStatus === 'sent' ? t('أُرسل البريد الإلكتروني.', 'האימייל נשלח.') : t('لم يُرسل البريد: خدمة البريد غير مفعّلة بعد. استخدم واتساب أو افتح البريد يدوياً.', 'האימייל לא נשלח: שירות הדואר עדיין לא הופעל. השתמשו בוואטסאפ או פתחו מייל ידנית.'));
      }
    } catch {
      setNote(t('تعذّر التحديث. جرّب مرة أخرى.', 'העדכון נכשל. נסו שוב.'));
    } finally {
      setBusy('');
    }
  }

  async function remove() {
    if (!confirm(t('حذف هذا المستأجر وكل سجل دفعاته؟', 'למחוק את השוכר ואת כל יומן התשלומים שלו?'))) return;
    const res = await api<{ schedules: ReminderSchedule[] }>(`/my/schedules/${schedule.id}`, { method: 'DELETE' });
    onChange(res.schedules);
  }

  const paymentRow = (p: Payment) => {
    const overdue = p.status === 'unpaid' && p.dueDate < today;
    const text = reminderText(vars(p), schedule.lang);
    return (
      <li key={p.id} className="py-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold">{periodLabel(p.period, schedule.lang === 'he' ? 'he' : 'ar')}</p>
            <p className="text-xs text-sand-600">
              {t('الاستحقاق', 'לתשלום עד')}: <bdi dir="ltr">{formatDate(p.dueDate)}</bdi>
              {p.reminderSentAt && p.status === 'unpaid' && (
                <>
                  {' · '}
                  {t('ذُكِّر', 'נשלחה תזכורת')} <bdi dir="ltr">{formatDate(p.reminderSentAt)}</bdi>
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Money value={p.amount} className="text-sm font-bold" />
            <Badge tone={p.status === 'paid' ? 'olive' : overdue ? 'clay' : 'saffron'}>{p.status === 'paid' ? t('مدفوع', 'שולם') : overdue ? t('متأخر', 'באיחור') : t('غير مدفوع', 'לא שולם')}</Badge>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {p.status === 'unpaid' ? (
            <>
              <Button size="sm" variant="olive" loading={busy === p.id + 'paid'} onClick={() => act(p, 'paid')}>
                <Check className="size-3.5" />
                {t('سجّل كمدفوع', 'סימון כשולם')}
              </Button>
              {schedule.tenantPhone && (
                <AButton size="sm" variant="whatsapp" href={waLink(schedule.tenantPhone, text)} target="_blank" rel="noopener noreferrer" onClick={() => act(p, 'reminded')}>
                  <WhatsAppIcon className="size-4" />
                  {t('ذكّر عبر واتساب', 'תזכורת בוואטסאפ')}
                </AButton>
              )}
              {schedule.tenantEmail &&
                (emailConfigured ? (
                  <Button size="sm" variant="outline" loading={busy === p.id + 'email'} onClick={() => act(p, 'email')}>
                    <Mail className="size-3.5" />
                    {t('ذكّر بالبريد', 'תזכורת במייל')}
                  </Button>
                ) : (
                  <AButton size="sm" variant="outline" href={`mailto:${schedule.tenantEmail}?subject=${encodeURIComponent(reminderSubject(vars(p), schedule.lang))}&body=${encodeURIComponent(text)}`} onClick={() => act(p, 'reminded')}>
                    <Mail className="size-3.5" />
                    {t('ذكّر بالبريد', 'תזכורת במייל')}
                  </AButton>
                ))}
            </>
          ) : (
            <>
              <Button
                size="sm"
                variant="outline"
                loading={busy === p.id + 'pdf'}
                onClick={async () => {
                  setBusy(p.id + 'pdf');
                  await downloadReceipt({ schedule, payment: p, landlordName, landlordPhone: me.owner?.phone ?? '', brand: config.brand }).catch(() => setNote(t('تعذّر إنشاء الإيصال.', 'יצירת הקבלה נכשלה.')));
                  setBusy('');
                }}
              >
                <Download className="size-3.5" />
                {t('إيصال PDF', 'קבלה PDF')}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => act(p, 'unpaid')}>
                {t('تراجع', 'ביטול')}
              </Button>
              <span className="self-center text-xs text-sand-500">
                {t('دُفع', 'שולם')} <bdi dir="ltr">{formatDate(p.paidAt)}</bdi> · <bdi dir="ltr">{p.receiptNo}</bdi>
              </span>
            </>
          )}
        </div>
      </li>
    );
  };

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-base">{schedule.tenantName}</h3>
          <p className="text-[13px] text-sand-600">
            {schedule.propertyLabel && <>{schedule.propertyLabel} · </>}
            <Money value={schedule.rentAmount} /> · {t('يوم الاستحقاق', 'יום התשלום')} <span className="tnum">{schedule.dueDay}</span>
            {schedule.tenantPhone && (
              <>
                {' · '}
                <bdi dir="ltr">{formatPhone(schedule.tenantPhone)}</bdi>
              </>
            )}
          </p>
        </div>
        <button type="button" onClick={remove} className="text-sand-400 hover:text-clay-600" aria-label={t('حذف', 'מחיקה')}>
          <Trash2 className="size-4" />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 text-center text-[13px]">
        <div className="rounded-xl bg-olive-50 py-2">
          <p className="text-sand-600">{t('مجموع المدفوع', 'סה"כ שולם')}</p>
          <Money value={paidTotal} className="font-bold text-olive-900" />
        </div>
        <div className={cx('rounded-xl py-2', owedTotal ? 'bg-clay-50' : 'bg-sand-100')}>
          <p className="text-sand-600">{t('مستحق غير مدفوع', 'יתרה לתשלום')}</p>
          <Money value={owedTotal} className={cx('font-bold', owedTotal ? 'text-clay-700' : '')} />
        </div>
      </div>

      <ul className="mt-2 divide-y divide-sand-200">
        {current && paymentRow(current)}
        {open && schedule.payments.slice(1).map(paymentRow)}
      </ul>
      {schedule.payments.length > 1 && (
        <button type="button" className="text-[13px] text-olive-700 underline" onClick={() => setOpen(!open)}>
          {open ? t('إخفاء السجل', 'הסתרת היומן') : t(`عرض السجل الكامل (${schedule.payments.length} أشهر)`, `הצגת היומן המלא (${schedule.payments.length} חודשים)`)}
        </button>
      )}
      {note && <p className="mt-2 text-xs text-sand-700">{note}</p>}
    </Card>
  );
}

function RemindersBoard() {
  const { t } = useApp();
  const [schedules, setSchedules] = useState<ReminderSchedule[] | null>(null);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [adding, setAdding] = useState(false);
  const [landlordName, setLandlordName] = useState(() => {
    try {
      return localStorage.getItem('dari_landlord_name') ?? '';
    } catch {
      return '';
    }
  });
  const [form, setForm] = useState({ tenantName: '', tenantPhone: '', tenantEmail: '', propertyLabel: '', rentAmount: null as number | null, dueDay: 1 as number | null, lang: 'ar' as Lang });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ schedules: ReminderSchedule[]; emailConfigured: boolean }>('/my/schedules')
      .then((res) => {
        setSchedules(res.schedules);
        setEmailConfigured(res.emailConfigured);
        setAdding(res.schedules.length === 0);
      })
      .catch(() => setSchedules([]));
  }, []);

  async function add(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api<{ schedules: ReminderSchedule[] }>('/my/schedules', { body: { ...form, rentAmount: form.rentAmount ?? 0, dueDay: form.dueDay ?? 1 } });
      setSchedules(res.schedules);
      setAdding(false);
      setForm({ tenantName: '', tenantPhone: '', tenantEmail: '', propertyLabel: '', rentAmount: null, dueDay: 1, lang: 'ar' });
    } catch (err) {
      const fields = err instanceof ApiError ? err.fields : [];
      setError(fields.includes('tenantPhone') ? t('رقم هاتف المستأجر غير صحيح.', 'מספר הטלפון של השוכר אינו תקין.') : fields.includes('tenantEmail') ? t('البريد الإلكتروني غير صحيح.', 'כתובת האימייל אינה תקינה.') : t('أكمل اسم المستأجر، مبلغ الإيجار ويوم الاستحقاق.', 'השלימו שם שוכר, סכום שכר דירה ויום תשלום.'));
    } finally {
      setBusy(false);
    }
  }

  if (!schedules) return <Spinner className="mx-auto my-10" />;

  return (
    <div className="space-y-4">
      <Notice>
        {t(
          'كل شهر نجهّز التذكير قبل موعد الاستحقاق بثلاثة أيام. إلى أن يُربط واتساب للأعمال، ترسله أنت بضغطة واحدة من هنا (يفتح واتساب مع نص جاهز)، أو عبر البريد الإلكتروني.',
          'בכל חודש התזכורת מוכנה שלושה ימים לפני מועד התשלום. עד שיחובר וואטסאפ עסקי, שולחים אותה מכאן בלחיצה אחת (נפתח וואטסאפ עם נוסח מוכן), או באימייל.',
        )}
      </Notice>

      {schedules.map((s) => (
        <ScheduleCard key={s.id} schedule={s} landlordName={landlordName} onChange={setSchedules} emailConfigured={emailConfigured} />
      ))}

      {schedules.length > 0 && (
        <Field label={t('اسمك كما يظهر في الإيصالات', 'השם שלכם כפי שיופיע בקבלות')}>
          <Input
            value={landlordName}
            onChange={(e) => {
              setLandlordName(e.target.value);
              try {
                localStorage.setItem('dari_landlord_name', e.target.value);
              } catch {
                /* storage unavailable */
              }
            }}
          />
        </Field>
      )}

      {adding ? (
        <Card className="p-4 sm:p-6">
          <h2 className="mb-3 flex items-center gap-2 text-base">
            <BellRing className="size-4 text-olive-600" />
            {t('إضافة مستأجر', 'הוספת שוכר')}
          </h2>
          <form onSubmit={add} className="grid grid-cols-2 gap-3">
            <Field label={t('اسم المستأجر', 'שם השוכר')} className="col-span-2 sm:col-span-1">
              <Input value={form.tenantName} onChange={(e) => setForm({ ...form, tenantName: e.target.value })} required />
            </Field>
            <Field label={t('العقار (وصف قصير)', 'הנכס (תיאור קצר)')} className="col-span-2 sm:col-span-1">
              <Input value={form.propertyLabel} onChange={(e) => setForm({ ...form, propertyLabel: e.target.value })} placeholder={t('مثال: شقة حيفا، شارع عباس', 'לדוגמה: דירה בחיפה, רח׳ עבאס')} />
            </Field>
            <Field label={t('الإيجار الشهري (₪)', 'שכר דירה חודשי (₪)')}>
              <NumberInput value={form.rentAmount} onValue={(v) => setForm({ ...form, rentAmount: v === null ? null : Math.round(v) })} min={1} required />
            </Field>
            <Field label={t('يوم الاستحقاق في الشهر', 'יום התשלום בחודש')}>
              <NumberInput value={form.dueDay} onValue={(v) => setForm({ ...form, dueDay: v === null ? null : Math.round(v) })} min={1} max={31} required />
            </Field>
            <Field label={t('واتساب المستأجر', 'וואטסאפ של השוכר')}>
              <Input type="tel" dir="ltr" className="text-start" placeholder="052-123-4567" value={form.tenantPhone} onChange={(e) => setForm({ ...form, tenantPhone: e.target.value })} />
            </Field>
            <Field label={t('بريد المستأجر (احتياطي)', 'אימייל של השוכר (גיבוי)')}>
              <Input type="email" dir="ltr" className="text-start" value={form.tenantEmail} onChange={(e) => setForm({ ...form, tenantEmail: e.target.value })} />
            </Field>
            <Field label={t('لغة التذكير', 'שפת התזכורת')} className="col-span-2">
              <Segmented
                value={form.lang}
                onChange={(v) => setForm({ ...form, lang: v })}
                options={[
                  { value: 'ar', label: 'العربية' },
                  { value: 'he', label: 'עברית' },
                ]}
              />
            </Field>
            {form.tenantName && form.rentAmount ? (
              <div className="col-span-2 rounded-xl bg-bubble p-3 text-[13px] leading-relaxed" lang={form.lang}>
                <p className="mb-1 text-[11px] font-semibold text-wa-dark">{t('نص التذكير', 'נוסח התזכורת')}</p>
                {reminderText({ tenantName: form.tenantName, propertyLabel: form.propertyLabel, amount: form.rentAmount, period: new Date().toISOString().slice(0, 7), dueDate: `${new Date().toISOString().slice(0, 8)}${String(Math.min(form.dueDay ?? 1, 28)).padStart(2, '0')}` }, form.lang)}
              </div>
            ) : null}
            {error && <p className="col-span-2 text-sm text-clay-600">{error}</p>}
            <div className="col-span-2 flex gap-2">
              <Button type="submit" variant="olive" loading={busy}>
                {t('حفظ', 'שמירה')}
              </Button>
              {schedules.length > 0 && (
                <Button variant="ghost" onClick={() => setAdding(false)}>
                  {t('إلغاء', 'ביטול')}
                </Button>
              )}
            </div>
          </form>
        </Card>
      ) : (
        <Button variant="outline" onClick={() => setAdding(true)}>
          <Plus className="size-4" />
          {t('إضافة مستأجر', 'הוספת שוכר')}
        </Button>
      )}
    </div>
  );
}

export function Reminders() {
  const { t } = useApp();
  return (
    <ToolPage title={t('تذكير بدفع الإيجار', 'תזכורות לתשלום שכירות')} lead={t('أضف المستأجر والمبلغ ويوم الاستحقاق: تذكير شهري، سجل مدفوع/غير مدفوع، وإيصال PDF لكل دفعة.', 'הוסיפו שוכר, סכום ויום תשלום: תזכורת חודשית, יומן שולם/לא שולם, וקבלה ב-PDF לכל תשלום.')}>
      <PhoneGate reason={t('سجلّ الدفعات خاص بك، لذلك نتحقق من رقم هاتفك أولاً.', 'יומן התשלומים פרטי, ולכן מאמתים קודם את מספר הטלפון.')}>
        <RemindersBoard />
      </PhoneGate>
      <Disclaimer className="mt-4" />
    </ToolPage>
  );
}
