import { BadgeCheck, BedDouble, Check, Layers, MapPin, Ruler, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, api, useApp } from '../lib/app';
import { formatPhone, normalizePhone } from '../../shared/phone';
import { TOWNS, townName } from '../../shared/towns';
import type { Condition, LeadRole, Listing, MortgageCheck } from '../../shared/types';
import { Badge, Button, Card, Field, Input, Money, Notice, Select, Textarea, cx } from './ui';

// ───────────── labels ─────────────

export function useLabels() {
  const { t, lang } = useApp();
  return {
    type: (type: Listing['type']) => (type === 'sale' ? t('للبيع', 'למכירה') : t('للإيجار', 'להשכרה')),
    condition: (c: Condition) => ({ new: t('جديدة', 'חדשה'), renovated: t('مرمّمة', 'משופצת'), regular: t('عادية', 'רגילה'), needs_work: t('بحاجة لترميم', 'דורשת שיפוץ') })[c],
    mortgage: (m: MortgageCheck) => ({ not_checked: t('لم يُفحص', 'לא נבדק'), eligible: t('مؤهّل للمشكنتا', 'מתאים למשכנתא'), needs_regularization: t('يحتاج تسوية', 'דורש הסדרה') })[m],
    entry: (d: string | null) => (d === 'immediate' ? t('فوري', 'מיידי') : d ? d.split('-').reverse().join('/') : '—'),
    floor: (f: number | null) => (f === null ? '—' : f === 0 ? t('أرضي', 'קרקע') : String(f)),
    town: (id: string | null) => townName(id, lang),
    role: (r: LeadRole | '') => ({ landlord: t('مؤجّر / مالك', 'משכיר / בעלים'), tenant: t('مستأجر', 'שוכר'), buyer: t('مشترٍ', 'קונה'), agent: t('وسيط', 'מתווך'), developer: t('مقاول / مطوّر', 'יזם / קבלן'), '': '—' })[r],
    title: (l: Pick<Listing, 'titleAr' | 'titleHe'>) => (lang === 'he' ? l.titleHe || l.titleAr : l.titleAr || l.titleHe),
    desc: (l: Pick<Listing, 'descAr' | 'descHe'>) => (lang === 'he' ? l.descHe || l.descAr : l.descAr || l.descHe),
  };
}

export function TownSelect({ value, onChange, allLabel, required }: { value: string; onChange(value: string): void; allLabel?: string; required?: boolean }) {
  const { lang, t } = useApp();
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} required={required}>
      <option value="">{allLabel ?? t('اختر البلد', 'בחרו יישוב')}</option>
      {TOWNS.map((town) => (
        <option key={town.id} value={town.id}>
          {town[lang]}
        </option>
      ))}
    </Select>
  );
}

// ───────────── listing card ─────────────

/** Shown when a listing has no photo: an arch drawn in the brand colours instead of a stock picture. */
export function PhotoPlaceholder({ className }: { className?: string }) {
  return (
    <div className={cx('flex items-center justify-center bg-olive-100', className)} aria-hidden>
      <svg viewBox="0 0 120 90" className="h-2/3 text-olive-300">
        <path d="M30 80V45c0-17 13-30 30-30s30 13 30 30v35H78V46c0-10-8-19-18-19s-18 9-18 19v34z" fill="currentColor" />
        <rect x="24" y="80" width="72" height="4" rx="2" fill="currentColor" />
      </svg>
    </div>
  );
}

export function VerifiedBadge({ className }: { className?: string }) {
  const { t } = useApp();
  return (
    <Badge tone="olive" className={className}>
      <BadgeCheck className="size-3.5" />
      {t('موثّق من محامٍ', 'מאומת ע"י עו"ד')}
    </Badge>
  );
}

export function ListingCard({ listing }: { listing: Listing }) {
  const { t } = useApp();
  const L = useLabels();
  return (
    <Link to={`/listings/${listing.id}`} className="group block overflow-hidden rounded-2xl border border-sand-200 bg-white transition-colors hover:border-olive-500">
      <div className="relative aspect-[4/3] overflow-hidden bg-sand-100">
        {listing.photos[0] ? <img src={listing.photos[0].thumb} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" /> : <PhotoPlaceholder className="size-full" />}
        <div className="absolute inset-x-2 top-2 flex flex-wrap gap-1.5">
          <Badge tone={listing.type === 'sale' ? 'saffron' : 'sand'} className="!bg-sand-50/95">
            {L.type(listing.type)}
          </Badge>
          {listing.verifiedByLawyer && <VerifiedBadge className="!bg-olive-800 !text-sand-50" />}
          {listing.demo && <Badge className="!bg-ink/70 !text-sand-50">{t('مثال توضيحي', 'דוגמה להמחשה')}</Badge>}
        </div>
      </div>
      <div className="p-3.5">
        <div className="flex items-baseline justify-between gap-2">
          <Money value={listing.price} className="text-lg font-bold text-olive-900" per={listing.type === 'rent' ? t('/ شهر', '/ חודש') : undefined} />
          {listing.mortgageCheck === 'eligible' && (
            <span className="flex items-center gap-1 text-xs font-medium text-olive-700">
              <ShieldCheck className="size-3.5" />
              {L.mortgage('eligible')}
            </span>
          )}
        </div>
        <h3 className="mt-1 line-clamp-1 text-[15px] font-semibold">{L.title(listing)}</h3>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-sand-700">
          <span className="flex items-center gap-1">
            <MapPin className="size-3.5 text-sand-500" />
            {L.town(listing.town)}
          </span>
          {listing.rooms && (
            <span className="flex items-center gap-1">
              <BedDouble className="size-3.5 text-sand-500" />
              {listing.rooms} {t('غرف', 'חד׳')}
            </span>
          )}
          {listing.sqm && (
            <span className="flex items-center gap-1">
              <Ruler className="size-3.5 text-sand-500" />
              {listing.sqm} {t('م²', 'מ"ר')}
            </span>
          )}
          {listing.floor !== null && (
            <span className="flex items-center gap-1">
              <Layers className="size-3.5 text-sand-500" />
              {t('طابق', 'קומה')} {L.floor(listing.floor)}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

// ───────────── phone verification ─────────────

/** Renders its children only after the visitor has verified a phone number by one-time code. */
export function PhoneGate({ children, reason }: { children: ReactNode; reason?: ReactNode }) {
  const { me, t, lang, config, reloadMe } = useApp();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (me.owner) return <>{children}</>;

  async function send(e?: FormEvent) {
    e?.preventDefault();
    setError('');
    if (!normalizePhone(phone)) return setError(t('اكتب رقم خليوي إسرائيلي صحيح، مثال: 0521234567', 'כתבו מספר נייד ישראלי תקין, לדוגמה: 0521234567'));
    setBusy(true);
    try {
      const res = await api<{ devCode?: string }>('/auth/otp/request', { body: { phone, lang } });
      setDevCode(res.devCode ?? null);
      setStep('code');
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429 ? t('طلبات كثيرة. انتظر دقيقة ثم جرّب ثانية.', 'יותר מדי בקשות. המתינו דקה ונסו שוב.') : t('تعذّر إرسال الرمز. جرّب لاحقاً.', 'לא הצלחנו לשלוח קוד. נסו מאוחר יותר.'));
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api('/auth/otp/verify', { body: { phone, code } });
      await reloadMe();
    } catch {
      setError(t('الرمز غير صحيح أو انتهت صلاحيته.', 'הקוד שגוי או שפג תוקפו.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center gap-2.5">
        <span className="flex size-10 items-center justify-center rounded-full bg-olive-100 text-olive-800">
          <ShieldCheck className="size-5" />
        </span>
        <div>
          <h2 className="text-base">{t('تحقّق من رقم هاتفك', 'אימות מספר טלפון')}</h2>
          <p className="text-[13px] text-sand-600">{reason ?? t('نرسل رمزاً لمرة واحدة. هكذا نحمي الجميع من الإعلانات المزيفة.', 'נשלח קוד חד-פעמי. כך מגנים על כולם מפני מודעות מזויפות.')}</p>
        </div>
      </div>
      {step === 'phone' ? (
        <form onSubmit={send} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label={t('رقم الهاتف', 'מספר טלפון')} className="flex-1" error={error}>
            <Input type="tel" inputMode="tel" dir="ltr" autoComplete="tel" placeholder="052-123-4567" className="text-start" value={phone} onChange={(e) => setPhone(e.target.value)} invalid={!!error} />
          </Field>
          <Button variant="olive" type="submit" loading={busy} className={error ? 'sm:mb-5' : ''}>
            {t('أرسل الرمز', 'שלחו קוד')}
          </Button>
        </form>
      ) : (
        <form onSubmit={verify} className="space-y-3">
          <p className="text-sm">
            {t('أرسلنا رمزاً من 6 أرقام إلى', 'שלחנו קוד בן 6 ספרות אל')} <bdi dir="ltr" className="font-semibold">{formatPhone(normalizePhone(phone) ?? '')}</bdi>
          </p>
          {devCode && config.otpDemo && (
            <Notice tone="warn" title={t('وضع تجريبي', 'מצב הדגמה')}>
              {t('لم يُربط مزوّد SMS بعد، لذلك يظهر الرمز هنا:', 'ספק SMS עדיין לא חובר, לכן הקוד מוצג כאן:')} <bdi dir="ltr" className="font-bold tnum">{devCode}</bdi>
            </Notice>
          )}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field label={t('رمز التحقق', 'קוד אימות')} className="flex-1" error={error}>
              <Input inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={6} className="text-start tracking-[0.3em] tnum" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} invalid={!!error} autoFocus />
            </Field>
            <Button variant="olive" type="submit" loading={busy} disabled={code.length < 6} className={error ? 'sm:mb-5' : ''}>
              {t('تأكيد', 'אישור')}
            </Button>
          </div>
          <div className="flex gap-4 text-[13px]">
            <button type="button" className="text-olive-700 underline" onClick={() => send()}>
              {t('أرسل الرمز مجدداً', 'שלחו קוד שוב')}
            </button>
            <button type="button" className="text-sand-600 underline" onClick={() => (setStep('phone'), setCode(''), setError(''))}>
              {t('تغيير الرقم', 'שינוי מספר')}
            </button>
          </div>
        </form>
      )}
    </Card>
  );
}

// ───────────── lead form ─────────────

interface LeadFormProps {
  source: string;
  variant?: 'general' | 'turkey';
  defaultRole?: LeadRole;
  defaultNote?: string;
  submitLabel?: string;
  onDone?(): void;
}

export function LeadForm({ source, variant = 'general', defaultRole, defaultNote = '', submitLabel, onDone }: LeadFormProps) {
  const { t, lang, channel } = useApp();
  const L = useLabels();
  const [form, setForm] = useState({ name: '', phone: '', role: (defaultRole ?? '') as LeadRole | '', town: '', note: defaultNote, budget: '', city: '', purpose: '', timeline: '' });
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [error, setError] = useState('');
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (form.name.trim().length < 2) return setError(t('اكتب اسمك من فضلك.', 'כתבו את שמכם בבקשה.'));
    if (!normalizePhone(form.phone)) return setError(t('اكتب رقم خليوي صحيح، مثال: 0521234567', 'כתבו מספר נייד תקין, לדוגמה: 0521234567'));
    setState('busy');
    try {
      const extra: Record<string, string> = variant === 'turkey' ? { budget: form.budget, city: form.city, purpose: form.purpose, timeline: form.timeline } : {};
      await api('/leads', {
        body: { name: form.name, phone: form.phone, role: variant === 'turkey' ? 'buyer' : form.role, town: variant === 'turkey' ? '' : form.town, note: form.note, source, channel, extra, lang },
      });
      setState('done');
      onDone?.();
    } catch (err) {
      setState('idle');
      setError(err instanceof ApiError && err.status === 429 ? t('أرسلت طلبات كثيرة. جرّب لاحقاً.', 'נשלחו יותר מדי פניות. נסו מאוחר יותר.') : t('تعذّر الإرسال. جرّب مرة أخرى.', 'השליחה נכשלה. נסו שוב.'));
    }
  }

  if (state === 'done') {
    return (
      <div className="rise flex flex-col items-center py-6 text-center">
        <span className="mb-3 flex size-12 items-center justify-center rounded-full bg-olive-800 text-sand-50">
          <Check className="size-6" />
        </span>
        <p className="text-lg font-bold">{t('وصلنا طلبك', 'הפנייה התקבלה')}</p>
        <p className="mt-1 text-sm text-sand-700">{t('سنتواصل معك على واتساب أو بالهاتف قريباً.', 'ניצור קשר בוואטסאפ או בטלפון בקרוב.')}</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2" noValidate>
      <Field label={t('الاسم', 'שם')}>
        <Input value={form.name} onChange={set('name')} autoComplete="name" required />
      </Field>
      <Field label={t('رقم الهاتف', 'טלפון')}>
        <Input type="tel" inputMode="tel" dir="ltr" className="text-start" placeholder="052-123-4567" value={form.phone} onChange={set('phone')} autoComplete="tel" required />
      </Field>

      {variant === 'general' ? (
        <>
          <Field label={t('أنا', 'אני')}>
            <Select value={form.role} onChange={set('role')}>
              <option value="">{t('اختر', 'בחרו')}</option>
              {(['landlord', 'tenant', 'buyer', 'agent', 'developer'] as const).map((r) => (
                <option key={r} value={r}>
                  {L.role(r)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('البلد', 'יישוב')}>
            <Select value={form.town} onChange={set('town')}>
              <option value="">{t('اختر البلد', 'בחרו יישוב')}</option>
              {TOWNS.map((town) => (
                <option key={town.id} value={town.id}>
                  {town[lang]}
                </option>
              ))}
              <option value="other">{t('بلد آخر', 'יישוב אחר')}</option>
            </Select>
          </Field>
        </>
      ) : (
        <>
          <Field label={t('الميزانية التقريبية', 'תקציב משוער')}>
            <Select value={form.budget} onChange={set('budget')}>
              <option value="">{t('اختر', 'בחרו')}</option>
              <option value="under_100k_usd">{t('حتى 100 ألف $', 'עד 100 אלף $')}</option>
              <option value="100_200k_usd">100–200 {t('ألف $', 'אלף $')}</option>
              <option value="200_400k_usd">200–400 {t('ألف $', 'אלף $')}</option>
              <option value="over_400k_usd">{t('أكثر من 400 ألف $', 'מעל 400 אלף $')}</option>
            </Select>
          </Field>
          <Field label={t('المدينة', 'עיר')}>
            <Select value={form.city} onChange={set('city')}>
              <option value="">{t('اختر', 'בחרו')}</option>
              <option value="istanbul">{t('إسطنبول', 'איסטנבול')}</option>
              <option value="antalya">{t('أنطاليا', 'אנטליה')}</option>
              <option value="alanya">{t('ألانيا', 'אלניה')}</option>
              <option value="izmir">{t('إزمير', 'איזמיר')}</option>
              <option value="bursa">{t('بورصة', 'בורסה')}</option>
              <option value="other">{t('مدينة أخرى / لم أقرر', 'עיר אחרת / טרם החלטתי')}</option>
            </Select>
          </Field>
          <Field label={t('الهدف', 'מטרה')}>
            <Select value={form.purpose} onChange={set('purpose')}>
              <option value="">{t('اختر', 'בחרו')}</option>
              <option value="home">{t('سكن / بيت عطلات', 'מגורים / בית נופש')}</option>
              <option value="investment">{t('استثمار', 'השקעה')}</option>
            </Select>
          </Field>
          <Field label={t('متى تنوي الشراء؟', 'מתי מתכננים לקנות?')}>
            <Select value={form.timeline} onChange={set('timeline')}>
              <option value="">{t('اختر', 'בחרו')}</option>
              <option value="0_3m">{t('خلال 3 أشهر', 'בתוך 3 חודשים')}</option>
              <option value="3_6m">{t('3–6 أشهر', '3–6 חודשים')}</option>
              <option value="6_12m">{t('6–12 شهراً', '6–12 חודשים')}</option>
              <option value="exploring">{t('أستكشف فقط', 'רק בודק/ת')}</option>
            </Select>
          </Field>
        </>
      )}

      <Field label={t('ملاحظة (اختياري)', 'הערה (לא חובה)')} className="sm:col-span-2">
        <Textarea value={form.note} onChange={set('note')} rows={3} />
      </Field>
      {error && (
        <p className="text-sm text-clay-600 sm:col-span-2" role="alert">
          {error}
        </p>
      )}
      <div className="sm:col-span-2">
        <Button type="submit" size="lg" className="w-full sm:w-auto" loading={state === 'busy'}>
          {submitLabel ?? t('أرسل وسنتواصل معك', 'שלחו ונחזור אליכם')}
        </Button>
        <p className="mt-2 text-xs text-sand-500">
          {t('بإرسال النموذج أنت توافق على', 'בשליחת הטופס אתם מסכימים ל')}
          <Link to="/privacy" className="underline">
            {t('سياسة الخصوصية', 'מדיניות הפרטיות')}
          </Link>
          .
        </p>
      </div>
    </form>
  );
}
