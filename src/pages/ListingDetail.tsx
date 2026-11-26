import { ArrowUpDown, BedDouble, CalendarDays, Car, Check, ChevronLeft, ChevronRight, DoorOpen, Flag, Layers, MapPin, Ruler, Scale, Shield, ShieldCheck, Sofa, Sun, Wrench } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { PhotoPlaceholder, VerifiedBadge, useLabels } from '../components/blocks';
import { WhatsAppIcon } from '../components/Layout';
import { AButton, Badge, Button, Card, Empty, Field, Input, LinkButton, Money, Notice, Page, Select, Sheet, Spinner, Textarea, cx } from '../components/ui';
import { api, shekel, useApp, useTitle, waLink } from '../lib/app';
import { isSuspiciouslyLow } from '../../shared/estimator';
import type { Listing } from '../../shared/types';

function Gallery({ photos }: { photos: Listing['photos'] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  if (photos.length === 0) return <PhotoPlaceholder className="aspect-[4/3] w-full rounded-2xl sm:aspect-[16/9]" />;

  const go = (i: number) => {
    const el = ref.current;
    if (!el) return;
    const target = el.children[Math.max(0, Math.min(photos.length - 1, i))] as HTMLElement;
    target?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  };

  return (
    <div className="relative">
      <div
        ref={ref}
        className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto rounded-2xl bg-sand-200"
        onScroll={(e) => {
          const el = e.currentTarget;
          // scrollLeft is negative in RTL; the distance travelled is what matters.
          setIndex(Math.round(Math.abs(el.scrollLeft) / el.clientWidth));
        }}
      >
        {photos.map((photo, i) => (
          <img key={photo.url} src={photo.url} alt="" loading={i === 0 ? 'eager' : 'lazy'} className="aspect-[4/3] w-full shrink-0 snap-center object-cover sm:aspect-[16/9]" />
        ))}
      </div>
      {photos.length > 1 && (
        <>
          <span className="absolute bottom-3 start-3 rounded-full bg-ink/70 px-2.5 py-0.5 text-xs font-medium text-sand-50 tnum" dir="ltr">
            {index + 1} / {photos.length}
          </span>
          <button type="button" onClick={() => go(index - 1)} className="absolute start-2 top-1/2 hidden size-9 -translate-y-1/2 items-center justify-center rounded-full bg-sand-50/90 hover:bg-white sm:flex" aria-label="previous">
            <ChevronRight className="size-5" />
          </button>
          <button type="button" onClick={() => go(index + 1)} className="absolute end-2 top-1/2 hidden size-9 -translate-y-1/2 items-center justify-center rounded-full bg-sand-50/90 hover:bg-white sm:flex" aria-label="next">
            <ChevronLeft className="size-5" />
          </button>
        </>
      )}
    </div>
  );
}

/** The fair-rent range next to the asking price. Always labelled as an estimate. */
function EstimateBox({ listing }: { listing: Listing }) {
  const { t } = useApp();
  const estimate = listing.estimate;
  if (listing.type !== 'rent') return null;

  if (!estimate || !estimate.ok) {
    return (
      <div className="rounded-xl border border-sand-200 bg-sand-100 p-3.5 text-[13px] text-sand-700">
        <p className="flex items-center gap-1.5 font-semibold text-ink">
          <Scale className="size-4 text-olive-600" />
          {t('تقدير الإيجار العادل', 'הערכת שכר דירה הוגן')}
        </p>
        <p className="mt-1">{t('لا توجد بيانات كافية بعد لتقدير الإيجار في هذا البلد.', 'אין עדיין מספיק נתונים להערכת שכר הדירה ביישוב הזה.')}</p>
      </div>
    );
  }

  const price = listing.price ?? 0;
  const position = price < estimate.low ? 'below' : price > estimate.high ? 'above' : 'within';
  const verdict = {
    below: t('السعر المطلوب أقل من نطاق التقدير', 'המחיר המבוקש נמוך מטווח ההערכה'),
    within: t('السعر المطلوب ضمن نطاق التقدير', 'המחיר המבוקש בתוך טווח ההערכה'),
    above: t('السعر المطلوب أعلى من نطاق التقدير', 'המחיר המבוקש גבוה מטווח ההערכה'),
  }[position];
  // Marker position on a track that spans 60%–140% of the estimate's midpoint.
  const pct = Math.max(2, Math.min(98, ((price / estimate.mid - 0.6) / 0.8) * 100));

  return (
    <div className="rounded-xl border border-olive-200 bg-olive-50 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[13px] font-semibold">
          <Scale className="size-4 text-olive-600" />
          {t('تقدير الإيجار العادل', 'הערכת שכר דירה הוגן')}
        </p>
        <Badge tone="olive">{t('تقدير', 'הערכה')}</Badge>
      </div>
      <p className="mt-1.5 text-lg font-bold text-olive-900 tnum">
        <bdi dir="ltr">
          ₪{estimate.low.toLocaleString('en-US')} – ₪{estimate.high.toLocaleString('en-US')}
        </bdi>
        <span className="ms-1 text-xs font-normal text-sand-600">{t('/ شهر', '/ חודש')}</span>
      </p>
      <div className="relative mt-3 h-2 rounded-full bg-sand-200" dir="ltr" aria-hidden>
        <div className="absolute inset-y-0 rounded-full bg-olive-300" style={{ left: `${((0.93 - 0.6) / 0.8) * 100}%`, right: `${100 - ((1.07 - 0.6) / 0.8) * 100}%` }} />
        <div className={cx('absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white', position === 'within' ? 'bg-olive-800' : 'bg-saffron-500')} style={{ left: `${pct}%` }} />
      </div>
      <p className="mt-2 text-[13px] text-sand-700">{verdict}</p>
      <Link to="/tools/rent-estimate" className="mt-1 inline-block text-xs text-olive-700 underline">
        {t('كيف نحسب التقدير؟', 'איך מחושבת ההערכה?')}
      </Link>
    </div>
  );
}

function Spec({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-sand-200 bg-white p-3">
      <span className="text-olive-600">{icon}</span>
      <div className="leading-tight">
        <p className="text-[11px] text-sand-600">{label}</p>
        <p className="text-sm font-semibold">{value}</p>
      </div>
    </div>
  );
}

function ReportSheet({ listingId, open, onClose }: { listingId: string; open: boolean; onClose(): void }) {
  const { t } = useApp();
  const [reason, setReason] = useState('fake');
  const [details, setDetails] = useState('');
  const [phone, setPhone] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setState('busy');
    try {
      await api(`/listings/${listingId}/report`, { body: { reason, details, phone } });
      setState('done');
    } catch {
      setState('error');
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={t('بلّغ عن الإعلان', 'דיווח על המודעה')}>
      {state === 'done' ? (
        <Notice tone="ok" title={t('شكراً لك', 'תודה')}>
          {t('وصلنا بلاغك وسيراجعه فريقنا.', 'הדיווח התקבל והצוות יבדוק אותו.')}
        </Notice>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <Field label={t('ما المشكلة؟', 'מה הבעיה?')}>
            <Select value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="fake">{t('إعلان مزيف أو احتيال', 'מודעה מזויפת או הונאה')}</option>
              <option value="wrong_info">{t('معلومات أو سعر غير صحيح', 'פרטים או מחיר שגויים')}</option>
              <option value="unavailable">{t('البيت لم يعد متاحاً', 'הדירה כבר לא זמינה')}</option>
              <option value="discrimination">{t('تمييز أو كلام مسيء', 'אפליה או תוכן פוגעני')}</option>
              <option value="duplicate">{t('إعلان مكرر / صور مسروقة', 'מודעה כפולה / תמונות גנובות')}</option>
              <option value="other">{t('سبب آخر', 'סיבה אחרת')}</option>
            </Select>
          </Field>
          <Field label={t('تفاصيل (اختياري)', 'פרטים (לא חובה)')}>
            <Textarea value={details} onChange={(e) => setDetails(e.target.value)} rows={3} />
          </Field>
          <Field label={t('هاتفك (اختياري، إن أردت أن نعود إليك)', 'הטלפון שלכם (לא חובה, אם תרצו שנחזור אליכם)')}>
            <Input type="tel" dir="ltr" className="text-start" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
          {state === 'error' && <p className="text-sm text-clay-600">{t('تعذّر الإرسال. جرّب مرة أخرى.', 'השליחה נכשלה. נסו שוב.')}</p>}
          <Button type="submit" variant="olive" className="w-full" loading={state === 'busy'}>
            {t('إرسال البلاغ', 'שליחת הדיווח')}
          </Button>
        </form>
      )}
    </Sheet>
  );
}

export default function ListingDetail() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { t, lang, config } = useApp();
  const L = useLabels();
  const [listing, setListing] = useState<Listing | null | 'missing'>(null);
  const [otherLang, setOtherLang] = useState(false);
  const [report, setReport] = useState(false);
  useTitle(listing && listing !== 'missing' ? L.title(listing) : '');

  useEffect(() => {
    setListing(null);
    const key = params.get('k');
    api<{ listing: Listing }>(`/listings/${id}${key ? `?k=${encodeURIComponent(key)}` : ''}`)
      .then((res) => setListing(res.listing))
      .catch(() => setListing('missing'));
  }, [id, params]);

  if (listing === null) {
    return (
      <Page className="flex justify-center py-20">
        <Spinner />
      </Page>
    );
  }
  if (listing === 'missing') {
    return (
      <Page narrow>
        <Empty title={t('الإعلان غير موجود أو لم يعد متاحاً', 'המודעה לא נמצאה או שאינה זמינה עוד')}>
          <LinkButton to="/listings" variant="olive" className="mt-4">
            {t('كل البيوت', 'לכל הדירות')}
          </LinkButton>
        </Empty>
      </Page>
    );
  }

  const title = L.title(listing);
  const showHe = (lang === 'he') !== otherLang;
  const description = showHe ? listing.descHe || listing.descAr : listing.descAr || listing.descHe;
  const url = `${location.origin}/listings/${listing.id}`;
  const contact = waLink(listing.contactWhatsapp ?? config.whatsappNumber, t(`مرحباً، رأيت إعلانك في داري وأنا مهتم: ${title} (${shekel(listing.price)})\n${url}`, `שלום, ראיתי את המודעה שלך בדארי ואני מתעניין/ת: ${title} (${shekel(listing.price)})\n${url}`));
  const lowPrice = isSuspiciouslyLow(listing.price, listing.estimate);
  const features = [
    { on: listing.mamad, label: t('ممد (غرفة آمنة)', 'ממ"ד'), icon: <Shield className="size-4" /> },
    { on: listing.parking, label: t('موقف سيارة', 'חניה'), icon: <Car className="size-4" /> },
    { on: listing.elevator, label: t('مصعد', 'מעלית'), icon: <ArrowUpDown className="size-4" /> },
    { on: listing.furnished, label: t('مفروشة', 'מרוהטת'), icon: <Sofa className="size-4" /> },
    { on: listing.balcony, label: t('شرفة', 'מרפסת'), icon: <Sun className="size-4" /> },
  ];

  return (
    <Page>
      <Link to="/listings" className="mb-3 inline-flex items-center gap-1 text-[13px] text-sand-600 hover:text-olive-800">
        <ChevronRight className="size-4" />
        {t('كل البيوت', 'לכל הדירות')}
      </Link>

      {listing.status !== 'active' && (
        <Notice tone="warn" className="mb-4" title={listing.status === 'pending' ? t('الإعلان بانتظار المراجعة', 'המודעה ממתינה לבדיקה') : t('الإعلان غير منشور', 'המודעה אינה מפורסמת')}>
          {listing.status === 'pending' ? t('هذه معاينة خاصة. سيظهر الإعلان للجميع بعد موافقة فريقنا.', 'זו תצוגה מקדימה פרטית. המודעה תופיע לכולם אחרי אישור הצוות.') : null}
        </Notice>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="min-w-0 space-y-5">
          <Gallery photos={listing.photos} />

          <div>
            <div className="mb-2 flex flex-wrap gap-1.5">
              <Badge tone={listing.type === 'sale' ? 'saffron' : 'sand'}>{L.type(listing.type)}</Badge>
              {listing.verifiedByLawyer && <VerifiedBadge />}
              {listing.mortgageCheck !== 'not_checked' && (
                <Badge tone={listing.mortgageCheck === 'eligible' ? 'olive' : 'saffron'}>
                  <ShieldCheck className="size-3.5" />
                  {t('فحص المشكنتا', 'בדיקת משכנתא')}: {L.mortgage(listing.mortgageCheck)}
                </Badge>
              )}
              {listing.demo && <Badge>{t('مثال توضيحي — ليس إعلاناً حقيقياً', 'דוגמה להמחשה — לא מודעה אמיתית')}</Badge>}
            </div>
            <h1 className="text-2xl sm:text-3xl" lang={lang}>
              {title}
            </h1>
            <p className="mt-1 flex items-center gap-1 text-sand-700">
              <MapPin className="size-4" />
              {L.town(listing.town)}
            </p>
            {/* On phones the price card sits below the details, so the price and contact button are repeated up here. */}
            <div className="mt-3 flex items-center justify-between gap-3 lg:hidden">
              <Money value={listing.price} className="text-2xl font-bold text-olive-900" per={listing.type === 'rent' ? t('/ شهر', '/ חודש') : undefined} />
              <AButton href={contact} target="_blank" rel="noopener noreferrer" variant="whatsapp">
                <WhatsAppIcon className="size-5" />
                {t('واتساب', 'וואטסאפ')}
              </AButton>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <Spec icon={<BedDouble className="size-5" />} label={t('الغرف', 'חדרים')} value={listing.rooms ?? '—'} />
            <Spec icon={<Ruler className="size-5" />} label={t('المساحة', 'גודל')} value={listing.sqm ? `${listing.sqm} ${t('م²', 'מ"ר')}` : '—'} />
            <Spec icon={<Layers className="size-5" />} label={t('الطابق', 'קומה')} value={L.floor(listing.floor)} />
            <Spec icon={<Wrench className="size-5" />} label={t('الحالة', 'מצב')} value={L.condition(listing.condition)} />
            <Spec icon={<CalendarDays className="size-5" />} label={t('موعد الدخول', 'תאריך כניסה')} value={L.entry(listing.entryDate)} />
            <Spec icon={<DoorOpen className="size-5" />} label={t('فحص المشكنتا', 'בדיקת משכנתא')} value={L.mortgage(listing.mortgageCheck)} />
          </div>

          <div className="flex flex-wrap gap-2">
            {features.map((f) => (
              <span key={f.label} className={cx('inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px]', f.on ? 'border-olive-300 bg-olive-50 font-medium text-olive-900' : 'border-sand-200 text-sand-400 line-through')}>
                {f.on ? <Check className="size-3.5" /> : f.icon}
                {f.label}
              </span>
            ))}
          </div>

          {description && (
            <Card className="p-4 sm:p-5">
              <div className="mb-2 flex items-center justify-between gap-3">
                <h2 className="text-base">{t('عن البيت', 'על הדירה')}</h2>
                {listing.descAr && listing.descHe && (
                  <button type="button" className="text-[13px] text-olive-700 underline" onClick={() => setOtherLang(!otherLang)}>
                    {showHe ? 'اعرض بالعربية' : 'הצגה בעברית'}
                  </button>
                )}
              </div>
              <p className="whitespace-pre-line text-[15px] leading-loose text-sand-700" lang={showHe ? 'he' : 'ar'}>
                {description}
              </p>
            </Card>
          )}
        </div>

        <aside className="space-y-3 lg:sticky lg:top-20 lg:self-start">
          <Card className="space-y-3.5 p-4 sm:p-5">
            <div>
              <p className="text-[13px] text-sand-600">{listing.type === 'rent' ? t('الإيجار المطلوب', 'שכר דירה מבוקש') : t('السعر المطلوب', 'מחיר מבוקש')}</p>
              <Money value={listing.price} className="text-3xl font-bold text-olive-900" per={listing.type === 'rent' ? t('/ شهر', '/ חודש') : undefined} />
            </div>
            <EstimateBox listing={listing} />
            {lowPrice && (
              <Notice tone="warn" title={t('السعر أقل بكثير من التقدير', 'המחיר נמוך בהרבה מההערכה')}>
                {t('قد يكون عرضاً جيداً، وقد يكون علامة على إعلان مزيف. لا تدفع شيئاً قبل المعاينة.', 'ייתכן שזו הצעה טובה, וייתכן שזה סימן למודעה מזויפת. אל תשלמו דבר לפני שראיתם את הדירה.')}
              </Notice>
            )}
            <AButton href={contact} target="_blank" rel="noopener noreferrer" variant="whatsapp" size="lg" className="w-full">
              <WhatsAppIcon className="size-5" />
              {t('تواصل عبر واتساب', 'יצירת קשר בוואטסאפ')}
            </AButton>
            <p className="text-xs leading-relaxed text-sand-600">{t('نصيحة: لا تحوّل عربوناً قبل معاينة البيت والتأكد من هوية المؤجّر. داري لا تطلب منك دفعاً للمعاينة.', 'טיפ: אל תעבירו מקדמה לפני שראיתם את הדירה ווידאתם את זהות המשכיר. דארי אינה מבקשת תשלום עבור ביקור בדירה.')}</p>
          </Card>

          {!listing.verifiedByLawyer && listing.isOwner && (
            <Card className="p-4 text-sm">
              <p className="font-semibold">{t('تريد شارة «موثّق من محامٍ»؟', 'רוצים תג «מאומת ע"י עו"ד»?')}</p>
              <p className="mt-1 text-sand-700">{t('الإعلانات الموثّقة تظهر أولاً وتحصل على ثقة أعلى.', 'מודעות מאומתות מופיעות ראשונות וזוכות ליותר אמון.')}</p>
              <LinkButton to="/services" variant="outline" size="sm" className="mt-3">
                {t('التفاصيل والأسعار', 'פרטים ומחירים')}
              </LinkButton>
            </Card>
          )}

          <button type="button" onClick={() => setReport(true)} className="flex items-center gap-1.5 px-1 text-[13px] text-sand-600 hover:text-clay-600">
            <Flag className="size-3.5" />
            {t('بلّغ عن الإعلان', 'דיווח על המודעה')}
          </button>
        </aside>
      </div>
      <ReportSheet listingId={listing.id} open={report} onClose={() => setReport(false)} />
    </Page>
  );
}
