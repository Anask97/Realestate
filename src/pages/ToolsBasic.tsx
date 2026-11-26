import { Check, ChevronLeft, Scale, TriangleAlert } from 'lucide-react';
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LeadForm, TownSelect, useLabels } from '../components/blocks';
import { Badge, Button, Card, Chip, Disclaimer, Empty, Field, LinkButton, Money, Notice, NumberInput, Page, PageHeader, Segmented, Select, Sheet, Stat } from '../components/ui';
import { api, num, useApp, useTitle } from '../lib/app';
import { checkContract, MAX_RETURN_DAYS, type ContractInput, type FlagCode } from '../../shared/contractCheck';
import { ADJUSTMENTS, RANGE_PCT, TYPICAL_SQM } from '../../shared/estimator';
import { calcReturn, RETURN_DEFAULTS, type ReturnInput } from '../../shared/returnCalc';
import type { Condition, EstimateResult } from '../../shared/types';
import { useTools } from './Landing';

function ToolPage({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  const { t } = useApp();
  useTitle(title);
  return (
    <Page narrow className="!max-w-3xl">
      <Link to="/tools" className="mb-3 inline-flex items-center gap-1 text-[13px] text-sand-600 hover:text-olive-800">
        <ChevronLeft className="size-4 rotate-180" />
        {t('كل الأدوات', 'לכל הכלים')}
      </Link>
      <PageHeader title={title} lead={lead} />
      {children}
    </Page>
  );
}
export { ToolPage };

/** Opens a lead form for a paid service, pre-tagged with where the request came from. */
export function ServiceCta({ serviceId, source, label, variant = 'primary' }: { serviceId: string; source: string; label?: string; variant?: 'primary' | 'olive' | 'outline' }) {
  const { t, bi, config } = useApp();
  const [open, setOpen] = useState(false);
  const item = config.prices.find((p) => p.id === serviceId);
  const price = item?.price ? ` (${num(item.price)} ₪)` : '';
  const name = item ? bi(item.name) : '';
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        {label ?? name}
        {price}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={name || t('اطلب الخدمة', 'הזמנת שירות')}>
        <LeadForm source={source} defaultNote={name} submitLabel={t('اطلب الخدمة', 'הזמנת השירות')} />
      </Sheet>
    </>
  );
}

export function ToolsIndex() {
  const { t } = useApp();
  const tools = useTools();
  useTitle(t('الأدوات', 'כלים'));
  return (
    <Page>
      <PageHeader title={t('أدوات مجانية للمؤجّر والمستأجر', 'כלים חינמיים למשכיר ולשוכר')} lead={t('احسب، افحص وتأكّد قبل أن توقّع. كل الأدوات معلومات عامة وليست استشارة قانونية.', 'חשבו, בדקו וודאו לפני שחותמים. כל הכלים הם מידע כללי ואינם ייעוץ משפטי.')} />
      <div className="grid gap-3 sm:grid-cols-2">
        {tools.map((tool) => (
          <Link key={tool.to} to={tool.to} className="group flex gap-4 rounded-2xl border border-sand-200 bg-white p-5 transition-colors hover:border-olive-500">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-olive-100 text-olive-800 transition-colors group-hover:bg-olive-800 group-hover:text-sand-50">
              <tool.icon className="size-6" />
            </span>
            <div>
              <h2 className="text-base">{tool.title}</h2>
              <p className="mt-1 text-sm text-sand-700">{tool.text}</p>
            </div>
          </Link>
        ))}
      </div>
    </Page>
  );
}

// ───────────── a) rent estimator ─────────────

export function RentEstimate() {
  const { t } = useApp();
  const L = useLabels();
  const [form, setForm] = useState({ town: '', rooms: 3, sqm: null as number | null, condition: 'regular' as Condition, floor: null as number | null, elevator: false, mamad: false, parking: false, furnished: false, balcony: false });
  const [result, setResult] = useState<EstimateResult | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setResult(null);
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!form.town) return;
    setBusy(true);
    try {
      const res = await api<{ result: EstimateResult }>('/tools/estimate', { body: form });
      setResult(res.result);
    } catch {
      setResult({ ok: false, reason: 'bad_input' });
    } finally {
      setBusy(false);
    }
  }

  const adjustmentLabel: Record<string, string> = {
    mamad: t('ممد (غرفة آمنة)', 'ממ"ד'),
    parking: t('موقف', 'חניה'),
    furnished: t('مفروشة', 'מרוהטת'),
    balcony: t('شرفة', 'מרפסת'),
    renovated: t('مرمّمة', 'משופצת'),
    needs_work: t('بحاجة لترميم', 'דורשת שיפוץ'),
    new: t('جديدة', 'חדשה'),
    elevator: t('مصعد في طابق 3 وما فوق', 'מעלית בקומה 3 ומעלה'),
    size: t('المساحة مقارنة بالمعتاد', 'גודל ביחס למקובל'),
  };
  const pct = (p: number) => `${p > 0 ? '+' : ''}${Math.round(p * 1000) / 10}%`;

  return (
    <ToolPage title={t('كم الإيجار العادل؟', 'מה שכר הדירה ההוגן?')} lead={t('أدخل مواصفات البيت واحصل على نطاق تقديري للإيجار الشهري.', 'הזינו את מאפייני הדירה וקבלו טווח משוער לשכר הדירה החודשי.')}>
      <Card className="p-4 sm:p-6">
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('البلد', 'יישוב')} className="col-span-2 sm:col-span-1">
              <TownSelect value={form.town} onChange={(v) => set('town', v)} required />
            </Field>
            <Field label={t('عدد الغرف', 'חדרים')} className="col-span-2 sm:col-span-1">
              <Segmented className="w-full" value={String(form.rooms) as '2' | '3' | '4' | '5'} onChange={(v) => set('rooms', Number(v))} options={[2, 3, 4, 5].map((n) => ({ value: String(n) as '2' | '3' | '4' | '5', label: n }))} />
            </Field>
            <Field label={t('المساحة (م²)', 'גודל (מ"ר)')} hint={`${t('المعتاد لهذا العدد من الغرف', 'המקובל למספר חדרים זה')}: ${TYPICAL_SQM[form.rooms]}`}>
              <NumberInput value={form.sqm} onValue={(v) => set('sqm', v)} min={15} max={500} />
            </Field>
            <Field label={t('حالة البيت', 'מצב הדירה')}>
              <Select value={form.condition} onChange={(e) => set('condition', e.target.value as Condition)}>
                {(['new', 'renovated', 'regular', 'needs_work'] as const).map((c) => (
                  <option key={c} value={c}>
                    {L.condition(c)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('الطابق', 'קומה')} hint={t('0 = أرضي', '0 = קרקע')}>
              <NumberInput value={form.floor} onValue={(v) => set('floor', v === null ? null : Math.round(v))} min={-2} max={60} />
            </Field>
            <div className="flex items-end pb-0.5">
              <Chip checked={form.elevator} onChange={(v) => set('elevator', v)} className="h-11">
                {t('يوجد مصعد', 'יש מעלית')}
              </Chip>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Chip checked={form.mamad} onChange={(v) => set('mamad', v)}>
              {t('ممد (غرفة آمنة)', 'ממ"ד')}
            </Chip>
            <Chip checked={form.parking} onChange={(v) => set('parking', v)}>
              {t('موقف', 'חניה')}
            </Chip>
            <Chip checked={form.furnished} onChange={(v) => set('furnished', v)}>
              {t('مفروشة', 'מרוהטת')}
            </Chip>
            <Chip checked={form.balcony} onChange={(v) => set('balcony', v)}>
              {t('شرفة', 'מרפסת')}
            </Chip>
          </div>
          <Button type="submit" size="lg" className="w-full sm:w-auto" loading={busy} disabled={!form.town}>
            <Scale className="size-5" />
            {t('احسب التقدير', 'חשבו הערכה')}
          </Button>
        </form>
      </Card>

      {result?.ok && (
        <Card className="rise mt-4 overflow-hidden">
          <div className="bg-olive-800 p-5 text-sand-50 sm:p-6">
            <div className="flex items-center justify-between">
              <p className="text-sm text-olive-200">{t('نطاق الإيجار الشهري', 'טווח שכר הדירה החודשי')}</p>
              <Badge tone="saffron" className="!bg-saffron-500 !text-ink">
                {t('تقدير', 'הערכה')}
              </Badge>
            </div>
            <p className="mt-1 text-3xl font-bold tnum sm:text-4xl">
              <bdi dir="ltr">
                ₪{num(result.low)} – ₪{num(result.high)}
              </bdi>
            </p>
            <p className="mt-1 text-[13px] text-olive-200">
              {t('الوسط', 'אמצע הטווח')}: <bdi dir="ltr">₪{num(result.mid)}</bdi> · ±{Math.round(RANGE_PCT * 100)}%
            </p>
          </div>
          <div className="space-y-2 p-5 text-sm sm:p-6">
            <h2 className="text-base">{t('كيف وصلنا إلى الرقم', 'איך הגענו למספר')}</h2>
            <div className="flex justify-between border-b border-sand-200 pb-2">
              <span>
                {t('متوسط الإيجار في البلد لهذا العدد من الغرف', 'שכר דירה ממוצע ביישוב למספר חדרים זה')}
                {result.baselineSource && <span className="block text-xs text-sand-500">{t('المصدر', 'מקור')}: {result.baselineSource}</span>}
              </span>
              <Money value={result.base} className="font-semibold" />
            </div>
            {result.adjustments.map((a) => (
              <div key={a.key} className="flex justify-between text-sand-700">
                <span>{adjustmentLabel[a.key] ?? a.key}</span>
                <bdi dir="ltr" className="tnum">
                  {pct(a.pct)}
                </bdi>
              </div>
            ))}
            {result.adjustments.length === 0 && <p className="text-sand-600">{t('بدون تعديلات — المواصفات معتادة.', 'ללא התאמות — המאפיינים רגילים.')}</p>}
            {result.comparablesUsed > 0 && (
              <div className="flex justify-between border-t border-sand-200 pt-2 text-sand-700">
                <span>
                  {t('مدموج مناصفةً مع وسيط', 'משוקלל חצי-חצי עם חציון של')} {result.comparablesUsed} {t('إعلانات مشابهة فعّالة', 'מודעות דומות פעילות')}
                </span>
                <Money value={result.comparablesMedian} className="font-semibold" />
              </div>
            )}
          </div>
        </Card>
      )}

      {result && !result.ok && (
        <div className="rise mt-4">
          <Empty icon={<Scale className="size-6" />} title={t('لا توجد بيانات كافية بعد', 'אין עדיין מספיק נתונים')}>
            <p>{t('لم نجمع بعد بيانات إيجار موثوقة لهذا البلد وعدد الغرف، ولا نريد أن نعطيك رقماً غير دقيق. عندك بيت هناك؟ إعلانك يساعدنا في بناء التقدير.', 'עדיין לא אספנו נתוני שכירות אמינים ליישוב ולמספר החדרים הזה, ואיננו רוצים לתת מספר לא מדויק. יש לכם דירה שם? המודעה שלכם תעזור לבנות את ההערכה.')}</p>
            <LinkButton to="/add" className="mt-4">
              {t('انشر بيتك مجاناً', 'פרסמו דירה בחינם')}
            </LinkButton>
          </Empty>
        </div>
      )}

      <details className="mt-4 rounded-2xl border border-sand-200 bg-white px-4 text-sm">
        <summary className="cursor-pointer py-3 font-semibold">{t('طريقة الحساب', 'שיטת החישוב')}</summary>
        <div className="space-y-1 pb-4 text-sand-700">
          <p>{t('نبدأ من متوسط الإيجار المعلن في البلد لعدد الغرف، ثم نعدّل حسب المواصفات:', 'מתחילים משכר הדירה הממוצע המפורסם ביישוב למספר החדרים, ומתאימים לפי המאפיינים:')}</p>
          <ul className="list-inside list-disc">
            <li>{t('ممد', 'ממ"ד')} <bdi dir="ltr">{pct(ADJUSTMENTS.mamad)}</bdi> · {t('موقف', 'חניה')} <bdi dir="ltr">{pct(ADJUSTMENTS.parking)}</bdi> · {t('مفروشة', 'מרוהטת')} <bdi dir="ltr">{pct(ADJUSTMENTS.furnished)}</bdi></li>
            <li>{t('مرمّمة', 'משופצת')} <bdi dir="ltr">{pct(ADJUSTMENTS.renovated)}</bdi> · {t('بحاجة لترميم', 'דורשת שיפוץ')} <bdi dir="ltr">{pct(ADJUSTMENTS.needsWork)}</bdi> · {t('مصعد من الطابق 3', 'מעלית מקומה 3')} <bdi dir="ltr">{pct(ADJUSTMENTS.elevatorHighFloor)}</bdi></li>
            <li>{t('المساحة: ±0.5% لكل متر مربع عن المعتاد، بحد أقصى ±10%.', 'גודל: ±0.5% לכל מ"ר מעל או מתחת למקובל, עד ±10%.')}</li>
            <li>{t('عند وجود 3 إعلانات مشابهة فعّالة أو أكثر، ندمج الناتج مناصفةً مع وسيط أسعارها.', 'כשיש 3 מודעות דומות פעילות או יותר, משקללים את התוצאה חצי-חצי עם חציון המחירים שלהן.')}</li>
          </ul>
        </div>
      </details>
      <Disclaimer className="mt-4" />
    </ToolPage>
  );
}

// ───────────── b) landlord return calculator ─────────────

export function LandlordReturn() {
  const { t } = useApp();
  const [input, setInput] = useState<ReturnInput>(RETURN_DEFAULTS);
  const set = <K extends keyof ReturnInput>(key: K, value: ReturnInput[K]) => setInput((f) => ({ ...f, [key]: value }));
  const n = (key: keyof ReturnInput) => ({ value: (input[key] as number) || null, onValue: (v: number | null) => set(key, (v ?? 0) as never) });
  const r = useMemo(() => calcReturn(input), [input]);

  const sentence = !r.ok
    ? ''
    : r.verdict === 'negative'
      ? t('بهذه الأرقام، المصاريف والضريبة تأكل الإيجار كله: العقار لا يترك دخلاً صافياً.', 'במספרים האלה ההוצאות והמס אוכלים את כל שכר הדירה: הנכס אינו משאיר הכנסה נטו.')
      : t(
          `مقابل كل 100 ₪ من قيمة العقار يبقى لك نحو ${num(r.netYieldPct, 1)} ₪ في السنة بعد المصاريف والضريبة — أي حوالي ${num(Math.round(r.netMonthlyCash))} ₪ في الشهر${input.monthlyMortgage ? ' بعد قسط المشكنتا' : ''}. بهذه الوتيرة يغطي الإيجار الصافي قيمة العقار خلال نحو ${num(r.paybackYears ?? 0)} سنة.`,
          `על כל 100 ₪ משווי הנכס נשארים לכם כ-${num(r.netYieldPct, 1)} ₪ בשנה אחרי הוצאות ומס — כלומר כ-${num(Math.round(r.netMonthlyCash))} ₪ בחודש${input.monthlyMortgage ? ' אחרי החזר המשכנתא' : ''}. בקצב הזה שכר הדירה נטו מכסה את שווי הנכס בתוך כ-${num(r.paybackYears ?? 0)} שנים.`,
        );

  return (
    <ToolPage title={t('حاسبة عائد المؤجّر', 'מחשבון תשואה למשכיר')} lead={t('كم يبقى لك فعلاً من الإيجار بعد المصاريف، الشغور والضريبة؟', 'כמה באמת נשאר לכם משכר הדירה אחרי הוצאות, תקופות ריקות ומס?')}>
      <Card className="space-y-4 p-4 sm:p-6">
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('قيمة العقار (₪)', 'שווי הנכס (₪)')}>
            <NumberInput {...n('propertyValue')} min={0} placeholder="1,200,000" />
          </Field>
          <Field label={t('الإيجار الشهري (₪)', 'שכר דירה חודשי (₪)')}>
            <NumberInput {...n('monthlyRent')} min={0} placeholder="4,000" />
          </Field>
          <Field label={t('مصاريف شهرية على المؤجّر (₪)', 'הוצאות חודשיות על המשכיר (₪)')} hint={t('أرنونا، لجنة البيت… إن كنت أنت من يدفعها', 'ארנונה, ועד בית… אם אתם משלמים')}>
            <NumberInput {...n('monthlyCosts')} min={0} />
          </Field>
          <Field label={t('قسط المشكنتا الشهري (اختياري)', 'החזר משכנתא חודשי (לא חובה)')}>
            <NumberInput {...n('monthlyMortgage')} min={0} />
          </Field>
          <Field label={t('صيانة (% من الإيجار)', 'תחזוקה (% משכר הדירה)')}>
            <NumberInput value={input.maintenancePct} onValue={(v) => set('maintenancePct', v ?? 0)} min={0} max={100} />
          </Field>
          <Field label={t('أشهر شغور في السنة', 'חודשים ריקים בשנה')}>
            <NumberInput value={input.vacantMonths} onValue={(v) => set('vacantMonths', v ?? 0)} min={0} max={12} step={0.5} />
          </Field>
          <Field label={t('شركة إدارة (% من الإيجار)', 'חברת ניהול (% משכר הדירה)')}>
            <NumberInput value={input.managementPct} onValue={(v) => set('managementPct', v ?? 0)} min={0} max={100} />
          </Field>
          <Field label={t('مسار الضريبة', 'מסלול מס')}>
            <Select value={input.taxTrack} onChange={(e) => set('taxTrack', e.target.value as ReturnInput['taxTrack'])}>
              <option value="exempt">{t('معفى', 'פטור')}</option>
              <option value="ten_percent">{t('10% من الإيجار الإجمالي', '10% משכר הדירה ברוטו')}</option>
              <option value="custom">{t('نسبة أخرى', 'שיעור אחר')}</option>
            </Select>
          </Field>
          {input.taxTrack === 'custom' && (
            <Field label={t('نسبة الضريبة على الدخل الصافي (%)', 'שיעור המס על ההכנסה נטו (%)')}>
              <NumberInput value={input.customTaxPct} onValue={(v) => set('customTaxPct', v ?? 0)} min={0} max={100} />
            </Field>
          )}
        </div>
        {input.taxTrack === 'exempt' && <Notice>{t('الإعفاء من ضريبة الإيجار السكني مشروط بسقف شهري يتغيّر كل سنة. تأكد من محاسب أن دخلك ضمن السقف.', 'הפטור ממס על שכירות למגורים מותנה בתקרה חודשית שמתעדכנת מדי שנה. ודאו מול רואה חשבון שההכנסה שלכם בתוך התקרה.')}</Notice>}
      </Card>

      {r.ok ? (
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <Stat label={t('العائد الإجمالي', 'תשואה ברוטו')} value={<bdi dir="ltr">{num(r.grossYieldPct, 1)}%</bdi>} />
            <Stat strong label={t('العائد الصافي', 'תשואה נטו')} value={<bdi dir="ltr">{num(r.netYieldPct, 1)}%</bdi>} />
            <Stat label={t('الصافي الشهري', 'תזרים חודשי נטו')} value={<Money value={Math.round(r.netMonthlyCash)} />} sub={input.monthlyMortgage ? t('بعد المشكنتا', 'אחרי משכנתא') : undefined} />
            <Stat label={t('سنوات الاسترداد', 'שנות החזר')} value={r.paybackYears ? num(r.paybackYears, 1) : '—'} />
          </div>
          <Card className="p-4 text-[15px] leading-loose sm:p-5">{sentence}</Card>
          <details className="rounded-2xl border border-sand-200 bg-white px-4 text-sm">
            <summary className="cursor-pointer py-3 font-semibold">{t('تفصيل سنوي', 'פירוט שנתי')}</summary>
            <dl className="space-y-1.5 pb-4 text-sand-700">
              {[
                [t('إيجار محصَّل (بعد الشغور)', 'שכר דירה שנגבה (אחרי חודשים ריקים)'), r.collectedRent],
                [t('صيانة', 'תחזוקה'), -r.maintenance],
                [t('إدارة', 'ניהול'), -r.management],
                [t('مصاريف ثابتة', 'הוצאות קבועות'), -r.fixedCosts],
                [t('ضريبة', 'מס'), -r.tax],
                [t('الصافي السنوي', 'נטו שנתי'), r.netAnnual],
              ].map(([label, value]) => (
                <div key={label as string} className="flex justify-between last:border-t last:border-sand-200 last:pt-1.5 last:font-semibold last:text-ink">
                  <dt>{label}</dt>
                  <dd>
                    <bdi dir="ltr" className="tnum">
                      {(value as number) < 0 ? '−' : ''}₪{num(Math.abs(Math.round(value as number)))}
                    </bdi>
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        </div>
      ) : (
        <p className="mt-4 text-center text-sm text-sand-600">{t('أدخل قيمة العقار والإيجار الشهري لعرض النتيجة.', 'הזינו את שווי הנכס ואת שכר הדירה החודשי כדי לראות תוצאה.')}</p>
      )}
      <Disclaimer className="mt-4" />
    </ToolPage>
  );
}

// ───────────── c) contract checker ─────────────

export function ContractCheck() {
  const { t } = useApp();
  const [input, setInput] = useState<ContractInput>({ monthlyRent: 0, termMonths: 12, guaranteeType: 'deposit', guaranteeAmount: 0, brokerHiredBy: 'none', brokerPaidBy: 'none', buildingInsuranceBy: 'landlord', depositReturnDays: 60 });
  const [checked, setChecked] = useState(false);
  const set = <K extends keyof ContractInput>(key: K, value: ContractInput[K]) => {
    setInput((f) => ({ ...f, [key]: value }));
    setChecked(false);
  };
  const result = useMemo(() => checkContract(input), [input]);

  const message = (code: FlagCode, data: Record<string, number>): { title: string; text: string } =>
    ({
      guarantee_too_high: {
        title: t('الضمان أعلى من الحد المسموح', 'הערובה גבוהה מהמותר'),
        text: t(
          `الضمان المطلوب ${num(data.amount)} ₪، والحد هو ${num(data.cap)} ₪ — الأقل بين إيجار 3 أشهر وثلث إيجار كامل المدة. الزيادة: ${num(data.excess)} ₪.`,
          `הערובה המבוקשת ${num(data.amount)} ₪, והתקרה היא ${num(data.cap)} ₪ — הנמוך מבין שכר דירה של 3 חודשים ושליש משכר הדירה לכל התקופה. החריגה: ${num(data.excess)} ₪.`,
        ),
      },
      return_too_late: {
        title: t('موعد إعادة الضمان متأخر', 'מועד השבת הערובה מאוחר מדי'),
        text: t(`العقد يحدد ${data.days} يوماً. القاعدة: إعادة الضمان خلال ${MAX_RETURN_DAYS} يوماً من انتهاء الإيجار وإعادة البيت.`, `החוזה קובע ${data.days} ימים. הכלל: השבת הערובה בתוך ${MAX_RETURN_DAYS} ימים מתום השכירות והחזרת הדירה.`),
      },
      broker_fee_on_tenant: {
        title: t('رسوم الوسيط على المستأجر', 'דמי התיווך מוטלים על השוכר'),
        text: t('المؤجّر هو من استعان بالوسيط، فلا يُحمَّل المستأجر رسوم الوساطة.', 'המשכיר הוא שהזמין את המתווך, ולכן אין להטיל על השוכר את דמי התיווך.'),
      },
      building_insurance_on_tenant: {
        title: t('تأمين المبنى على المستأجر', 'ביטוח המבנה מוטל על השוכר'),
        text: t('تأمين مبنى البيت يقع على المؤجّر ولا يُنقل إلى المستأجر. (تأمين محتويات المستأجر شأن آخر.)', 'ביטוח מבנה הדירה חל על המשכיר ואינו מועבר לשוכר. (ביטוח התכולה של השוכר הוא עניין נפרד.)'),
      },
      rules_may_not_apply: {
        title: t('قد لا تنطبق هذه القواعد على عقدك', 'ייתכן שהכללים האלה אינם חלים על החוזה שלכם'),
        text: t('مدة العقد أقل من 3 أشهر أو أكثر من 10 سنوات، وقواعد «الإيجار المنصف» قد لا تنطبق في هذه الحالة.', 'תקופת החוזה קצרה מ-3 חודשים או ארוכה מ-10 שנים, וכללי «שכירות הוגנת» עשויים שלא לחול במקרה כזה.'),
      },
    })[code];

  const party = (who: 'landlord' | 'tenant') => (who === 'landlord' ? t('المؤجّر', 'המשכיר') : t('المستأجر', 'השוכר'));
  const issues = result.flags.filter((f) => f.severity === 'issue');

  return (
    <ToolPage title={t('فحص عقد الإيجار', 'בדיקת חוזה שכירות')} lead={t('أدخل البنود الأساسية من عقدك، ونفحصها مقابل قواعد «الإيجار المنصف» في إسرائيل.', 'הזינו את הסעיפים המרכזיים מהחוזה, ונבדוק אותם מול כללי «שכירות הוגנת» בישראל.')}>
      <Card className="p-4 sm:p-6">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setChecked(true);
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('الإيجار الشهري (₪)', 'שכר דירה חודשי (₪)')}>
              <NumberInput value={input.monthlyRent || null} onValue={(v) => set('monthlyRent', v ?? 0)} min={0} required />
            </Field>
            <Field label={t('مدة العقد (أشهر)', 'תקופת החוזה (חודשים)')}>
              <NumberInput value={input.termMonths || null} onValue={(v) => set('termMonths', v ?? 0)} min={1} required />
            </Field>
            <Field label={t('نوع الضمان', 'סוג הערובה')}>
              <Select value={input.guaranteeType} onChange={(e) => set('guaranteeType', e.target.value as ContractInput['guaranteeType'])}>
                <option value="deposit">{t('وديعة نقدية', 'פיקדון כספי')}</option>
                <option value="bank_guarantee">{t('كفالة بنكية', 'ערבות בנקאית')}</option>
                <option value="promissory_note">{t('كمبيالة / سند أمانة', 'שטר חוב')}</option>
                <option value="guarantors">{t('كفلاء', 'ערבים')}</option>
                <option value="other">{t('ضمان آخر', 'ערובה אחרת')}</option>
                <option value="none">{t('بدون ضمان', 'ללא ערובה')}</option>
              </Select>
            </Field>
            <Field label={t('مبلغ الضمان (₪)', 'סכום הערובה (₪)')}>
              <NumberInput value={input.guaranteeAmount || null} onValue={(v) => set('guaranteeAmount', v ?? 0)} min={0} disabled={input.guaranteeType === 'none'} />
            </Field>
            <Field label={t('إعادة الضمان خلال (أيام)', 'השבת הערובה בתוך (ימים)')} hint={t('من انتهاء الإيجار', 'מתום השכירות')}>
              <NumberInput value={input.depositReturnDays || null} onValue={(v) => set('depositReturnDays', v ?? 0)} min={0} disabled={input.guaranteeType === 'none'} />
            </Field>
            <Field label={t('من يدفع تأمين المبنى؟', 'מי משלם את ביטוח המבנה?')}>
              <Select value={input.buildingInsuranceBy} onChange={(e) => set('buildingInsuranceBy', e.target.value as 'landlord' | 'tenant')}>
                <option value="landlord">{party('landlord')}</option>
                <option value="tenant">{party('tenant')}</option>
              </Select>
            </Field>
            <Field label={t('من استعان بالوسيط؟', 'מי הזמין את המתווך?')}>
              <Select
                value={input.brokerHiredBy}
                onChange={(e) => {
                  const v = e.target.value as ContractInput['brokerHiredBy'];
                  setInput((f) => ({ ...f, brokerHiredBy: v, brokerPaidBy: v === 'none' ? 'none' : f.brokerPaidBy === 'none' ? v : f.brokerPaidBy }));
                  setChecked(false);
                }}
              >
                <option value="none">{t('لا يوجد وسيط', 'אין מתווך')}</option>
                <option value="landlord">{party('landlord')}</option>
                <option value="tenant">{party('tenant')}</option>
              </Select>
            </Field>
            {input.brokerHiredBy !== 'none' && (
              <Field label={t('من يدفع رسوم الوسيط؟', 'מי משלם את דמי התיווך?')}>
                <Select value={input.brokerPaidBy} onChange={(e) => set('brokerPaidBy', e.target.value as ContractInput['brokerPaidBy'])}>
                  <option value="landlord">{party('landlord')}</option>
                  <option value="tenant">{party('tenant')}</option>
                </Select>
              </Field>
            )}
          </div>
          <Button type="submit" size="lg" variant="olive" className="w-full sm:w-auto" disabled={!result.valid}>
            {t('افحص العقد', 'בדקו את החוזה')}
          </Button>
        </form>
      </Card>

      {checked && result.valid && (
        <div className="rise mt-4 space-y-3">
          {issues.length === 0 ? (
            <Notice tone="ok" title={t('لم نجد مخالفة في البنود التي فحصناها', 'לא מצאנו חריגה בסעיפים שנבדקו')}>
              {t('فحصنا مبلغ الضمان، موعد إعادته، رسوم الوسيط وتأمين المبنى فقط. بقية بنود العقد لم تُفحص.', 'בדקנו רק את סכום הערובה, מועד השבתה, דמי התיווך וביטוח המבנה. שאר סעיפי החוזה לא נבדקו.')}
            </Notice>
          ) : (
            <p className="flex items-center gap-2 font-semibold text-clay-700">
              <TriangleAlert className="size-5" />
              {t(`وجدنا ${issues.length} بنود تستحق المراجعة`, `מצאנו ${issues.length} סעיפים שכדאי לבדוק`)}
            </p>
          )}
          {result.flags.map((flag) => {
            const m = message(flag.code, flag.data);
            return (
              <Notice key={flag.code} tone={flag.severity === 'issue' ? 'error' : 'warn'} title={m.title}>
                {m.text}
              </Notice>
            );
          })}
          <Card className="flex items-center justify-between gap-3 p-4 text-sm">
            <span className="flex items-center gap-2 text-sand-700">
              <Check className="size-4 text-olive-600" />
              {t('الحد الأقصى للضمان في عقدك', 'תקרת הערובה בחוזה שלכם')}
            </span>
            <Money value={result.guaranteeCap} className="font-bold" />
          </Card>
        </div>
      )}

      <Disclaimer className="mt-4" />
      <Card className="mt-3 flex flex-col items-start gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <p className="font-semibold">{t('تريد أن يراجع محامٍ العقد كله؟', 'רוצים שעורך דין יעבור על כל החוזה?')}</p>
          <p className="text-sm text-sand-700">{t('عقد بالعربية والعبرية مع مراجعة قبل التوقيع.', 'חוזה בערבית ובעברית עם בדיקה לפני החתימה.')}</p>
        </div>
        <ServiceCta serviceId="contract_review" source="tool:contract_check" label={t('مراجعة العقد من محامٍ', 'בדיקת החוזה ע"י עו"ד')} />
      </Card>
    </ToolPage>
  );
}
