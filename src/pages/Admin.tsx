import { BadgeCheck, Copy, ExternalLink, FileText, Flag, Lock, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useLabels } from '../components/blocks';
import { Badge, Button, Card, Empty, Field, Input, Money, Notice, NumberInput, Page, PageHeader, Select, Spinner, Stat, Textarea, cx } from '../components/ui';
import { api, num, useApp, useTitle, waLink } from '../lib/app';
import { formatPhone } from '../../shared/phone';
import { formatDate } from '../../shared/reminderText';
import { TOWNS, townName } from '../../shared/towns';
import type { AdminListing, Lead, LeadStatus, ListingStatus, MortgageCheck, PriceItem, RentBaselineRow, Report, TenantProfile } from '../../shared/types';

type Tab = 'overview' | 'listings' | 'leads' | 'passports' | 'reports' | 'baselines' | 'settings';

interface Overview {
  listings: { total: number; byStatus: Record<string, number>; byTown: Record<string, number>; flagged: number };
  leads: { total: number; byStatus: Record<string, number>; bySource: Record<string, number>; byChannel: Record<string, number>; byTown: Record<string, number> };
  openReports: number;
  pendingPassports: number;
  emptyBaselines: number;
}

function useLoad<T>(path: string): [T | null, () => void, (value: T) => void] {
  const [data, setData] = useState<T | null>(null);
  const reload = useCallback(() => {
    api<T>(path)
      .then(setData)
      .catch(() => {});
  }, [path]);
  useEffect(reload, [reload]);
  return [data, reload, setData];
}

function Login() {
  const { t, reloadMe } = useApp();
  const [password, setPassword] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(false);
    try {
      await api('/admin/login', { body: { password } });
      await reloadMe();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Page narrow className="!max-w-sm py-16">
      <Card className="p-6">
        <span className="mb-3 flex size-11 items-center justify-center rounded-full bg-olive-100 text-olive-800">
          <Lock className="size-5" />
        </span>
        <h1 className="mb-4 text-xl">{t('دخول الإدارة', 'כניסת מנהלים')}</h1>
        <form onSubmit={submit} className="space-y-3">
          <Field label={t('كلمة المرور', 'סיסמה')} error={error && t('كلمة المرور غير صحيحة.', 'הסיסמה שגויה.')}>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus autoComplete="current-password" dir="ltr" className="text-start" />
          </Field>
          <Button type="submit" variant="olive" className="w-full" loading={busy}>
            {t('دخول', 'כניסה')}
          </Button>
        </form>
      </Card>
    </Page>
  );
}

function Bars({ title, data, label }: { title: string; data: Record<string, number>; label?(key: string): string }) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map(([, n]) => n));
  return (
    <Card className="p-4">
      <h3 className="mb-3 text-sm">{title}</h3>
      {entries.length === 0 ? (
        <p className="text-[13px] text-sand-500">—</p>
      ) : (
        <ul className="space-y-2">
          {entries.map(([key, n]) => (
            <li key={key} className="text-[13px]">
              <div className="mb-0.5 flex justify-between">
                <span className="truncate">{label ? label(key) : key}</span>
                <span className="font-semibold tnum">{n}</span>
              </div>
              <div className="h-1.5 rounded-full bg-sand-200">
                <div className="h-full rounded-full bg-olive-600" style={{ width: `${(n / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function OverviewTab({ go }: { go(tab: Tab): void }) {
  const { t, lang } = useApp();
  const [data] = useLoad<Overview>('/admin/overview');
  if (!data) return <Spinner className="mx-auto my-10" />;
  const town = (key: string) => (key === 'other' ? t('بلد آخر', 'יישוב אחר') : townName(key, lang) || '—');
  const statusLabel = (key: string) => ({ pending: t('بانتظار المراجعة', 'ממתינות'), active: t('منشورة', 'פעילות'), rejected: t('مرفوضة', 'נדחו'), archived: t('مؤرشفة', 'בארכיון'), new: t('جديد', 'חדש'), contacted: t('تم التواصل', 'נוצר קשר'), won: t('نجح', 'נסגר'), lost: t('لم ينجح', 'אבד') })[key] ?? key;
  return (
    <div className="space-y-4">
      {data.emptyBaselines > 0 && (
        <Notice tone="warn" title={t(`${data.emptyBaselines} خانة فارغة في جدول متوسطات الإيجار`, `${data.emptyBaselines} תאים ריקים בטבלת ממוצעי השכירות`)}>
          {t('حيث لا يوجد متوسط، يظهر للمستخدم «لا توجد بيانات كافية بعد». املأ الجدول قبل الإطلاق.', 'כשאין ממוצע, המשתמש רואה «אין עדיין מספיק נתונים». מלאו את הטבלה לפני ההשקה.')}{' '}
          <button type="button" className="font-semibold underline" onClick={() => go('baselines')}>
            {t('افتح الجدول', 'פתיחת הטבלה')}
          </button>
        </Notice>
      )}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
        <Stat strong label={t('إعلانات بانتظار المراجعة', 'מודעות ממתינות')} value={data.listings.byStatus.pending ?? 0} />
        <Stat label={t('إعلانات منشورة', 'מודעות פעילות')} value={data.listings.byStatus.active ?? 0} sub={`${t('المجموع', 'סה"כ')} ${data.listings.total}`} />
        <Stat label={t('إعلانات عليها علامة', 'מודעות מסומנות')} value={data.listings.flagged} />
        <Stat label={t('طلبات جديدة', 'פניות חדשות')} value={data.leads.byStatus.new ?? 0} sub={`${t('المجموع', 'סה"כ')} ${data.leads.total}`} />
        <Stat label={t('بلاغات مفتوحة / جوازات للمراجعة', 'דיווחים פתוחים / דרכונים לבדיקה')} value={`${data.openReports} / ${data.pendingPassports}`} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Bars title={t('الإعلانات حسب البلد', 'מודעות לפי יישוב')} data={data.listings.byTown} label={town} />
        <Bars title={t('الإعلانات حسب الحالة', 'מודעות לפי סטטוס')} data={data.listings.byStatus} label={statusLabel} />
        <Bars title={t('الطلبات حسب المصدر (النموذج)', 'פניות לפי מקור (טופס)')} data={data.leads.bySource} />
        <Bars title={t('الطلبات حسب القناة', 'פניות לפי ערוץ')} data={data.leads.byChannel} />
        <Bars title={t('الطلبات حسب البلد', 'פניות לפי יישוב')} data={data.leads.byTown} label={town} />
        <Bars title={t('الطلبات حسب الحالة', 'פניות לפי סטטוס')} data={data.leads.byStatus} label={statusLabel} />
      </div>
    </div>
  );
}

function ListingsTab() {
  const { t } = useApp();
  const L = useLabels();
  const [status, setStatus] = useState<ListingStatus | ''>('pending');
  const [data, reload, setData] = useLoad<{ listings: AdminListing[] }>(`/admin/listings${status ? `?status=${status}` : ''}`);

  async function patch(id: string, body: Record<string, unknown>) {
    const res = await api<{ listing: AdminListing }>(`/admin/listings/${id}`, { method: 'PATCH', body });
    if (body.status && status && body.status !== status) reload();
    else if (data) setData({ listings: data.listings.map((l) => (l.id === id ? res.listing : l)) });
  }
  async function remove(id: string) {
    if (!confirm(t('حذف الإعلان وصوره نهائياً؟', 'למחוק את המודעה ותמונותיה לצמיתות?'))) return;
    await api(`/admin/listings/${id}`, { method: 'DELETE' });
    reload();
  }

  return (
    <div className="space-y-3">
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
        {(['pending', 'active', 'rejected', 'archived', ''] as const).map((s) => (
          <button key={s || 'all'} type="button" onClick={() => setStatus(s)} className={cx('h-9 shrink-0 rounded-full border px-3.5 text-[13px] font-medium', status === s ? 'border-olive-800 bg-olive-800 text-sand-50' : 'border-sand-300 bg-white text-sand-700')}>
            {{ pending: t('بانتظار المراجعة', 'ממתינות'), active: t('منشورة', 'פעילות'), rejected: t('مرفوضة', 'נדחו'), archived: t('مؤرشفة', 'בארכיון'), '': t('الكل', 'הכול') }[s]}
          </button>
        ))}
      </div>
      {!data ? (
        <Spinner className="mx-auto my-10" />
      ) : data.listings.length === 0 ? (
        <Empty title={t('لا توجد إعلانات هنا', 'אין כאן מודעות')} />
      ) : (
        data.listings.map((l) => {
          const flagged = l.flags.lowPrice || l.flags.discrimination.length > 0 || l.flags.duplicateOf.length > 0;
          return (
            <Card key={l.id} className={cx('p-4', flagged && 'border-saffron-500')}>
              <div className="flex gap-3">
                {l.photos[0] ? <img src={l.photos[0].thumb} alt="" className="size-20 shrink-0 rounded-xl object-cover sm:size-24" /> : <div className="size-20 shrink-0 rounded-xl bg-sand-200 sm:size-24" />}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={l.status === 'active' ? 'olive' : l.status === 'rejected' ? 'clay' : 'saffron'}>{l.status}</Badge>
                    <Badge>{L.type(l.type)}</Badge>
                    <Badge>{l.demo ? 'demo' : l.source}</Badge>
                    {l.verifiedByLawyer && (
                      <Badge tone="olive">
                        <BadgeCheck className="size-3.5" />
                        {t('موثّق', 'מאומת')}
                      </Badge>
                    )}
                  </div>
                  <Link to={`/listings/${l.id}`} target="_blank" className="mt-1 flex items-center gap-1 font-semibold hover:underline">
                    <span className="truncate">{l.titleAr || l.titleHe}</span>
                    <ExternalLink className="size-3.5 shrink-0 text-sand-500" />
                  </Link>
                  <p className="truncate text-[13px] text-sand-600" lang="he">
                    {l.titleHe}
                  </p>
                  <p className="mt-1 text-[13px] text-sand-700">
                    {L.town(l.town)} · {l.rooms} {t('غرف', 'חד׳')} · {l.sqm ?? '—'} {t('م²', 'מ"ר')} · <Money value={l.price} className="font-semibold text-ink" />
                    {l.estimate?.ok && (
                      <>
                        {' · '}
                        {t('التقدير', 'הערכה')}{' '}
                        <bdi dir="ltr" className="tnum">
                          ₪{num(l.estimate.low)}–{num(l.estimate.high)}
                        </bdi>
                      </>
                    )}
                  </p>
                  <p className="text-xs text-sand-500">
                    <bdi dir="ltr">{l.ownerPhone ? formatPhone(l.ownerPhone) : '—'}</bdi> · <bdi dir="ltr">{formatDate(l.createdAt)}</bdi> · <bdi dir="ltr">{l.id}</bdi>
                  </p>
                </div>
              </div>

              {flagged && (
                <div className="mt-3 space-y-1.5">
                  {l.flags.discrimination.length > 0 && (
                    <Notice tone="error" title={t('صياغة تمييزية حُذفت من الإعلان', 'ניסוח מפלה הוסר מהמודעה')}>
                      «{l.flags.discrimination.join('»، «')}» — {t('راجع النص الأصلي أدناه قبل الموافقة.', 'בדקו את הטקסט המקורי למטה לפני האישור.')}
                    </Notice>
                  )}
                  {l.flags.duplicateOf.length > 0 && (
                    <Notice tone="warn" title={t('صور مطابقة لإعلان آخر', 'תמונות זהות למודעה אחרת')}>
                      {l.flags.duplicateOf.map((id) => (
                        <Link key={id} to={`/listings/${id}`} target="_blank" className="me-2 underline" dir="ltr">
                          {id}
                        </Link>
                      ))}
                    </Notice>
                  )}
                  {l.flags.lowPrice && (
                    <Notice tone="warn" title={t('السعر أقل من التقدير بأكثر من 35%', 'המחיר נמוך מההערכה ביותר מ-35%')}>
                      {t('علامة شائعة للإعلانات المزيفة. تحقق من صاحب الإعلان.', 'סימן נפוץ למודעות מזויפות. ודאו מול המפרסם.')}
                    </Notice>
                  )}
                </div>
              )}

              {l.rawText && (
                <details className="mt-2 text-[13px]">
                  <summary className="cursor-pointer text-sand-600">{t('النص الأصلي من صاحب الإعلان', 'הטקסט המקורי מהמפרסם')}</summary>
                  <p className="mt-1 whitespace-pre-line rounded-lg bg-sand-100 p-2.5" dir="auto">
                    {l.rawText}
                  </p>
                </details>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-sand-200 pt-3">
                {l.status !== 'active' && (
                  <Button size="sm" variant="olive" onClick={() => patch(l.id, { status: 'active' })}>
                    {t('موافقة ونشر', 'אישור ופרסום')}
                  </Button>
                )}
                {l.status !== 'rejected' && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const reason = prompt(t('سبب الرفض (اختياري):', 'סיבת הדחייה (לא חובה):'), l.rejectReason);
                      if (reason !== null) patch(l.id, { status: 'rejected', rejectReason: reason });
                    }}
                  >
                    {t('رفض', 'דחייה')}
                  </Button>
                )}
                {l.status === 'active' && (
                  <Button size="sm" variant="outline" onClick={() => patch(l.id, { status: 'archived' })}>
                    {t('أرشفة', 'העברה לארכיון')}
                  </Button>
                )}
                <label className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-sand-300 bg-white px-2.5 text-[13px]">
                  <input type="checkbox" className="size-4 accent-olive-800" checked={l.verifiedByLawyer} onChange={(e) => patch(l.id, { verifiedByLawyer: e.target.checked })} />
                  {t('شارة «موثّق من محامٍ»', 'תג «מאומת ע"י עו"ד»')}
                </label>
                <Select className="!h-9 !w-auto !text-[13px]" value={l.mortgageCheck} onChange={(e) => patch(l.id, { mortgageCheck: e.target.value as MortgageCheck })} aria-label={t('فحص المشكنتا', 'בדיקת משכנתא')}>
                  {(['not_checked', 'eligible', 'needs_regularization'] as const).map((m) => (
                    <option key={m} value={m}>
                      {t('المشكنتا', 'משכנתא')}: {L.mortgage(m)}
                    </option>
                  ))}
                </Select>
                <button type="button" className="ms-auto text-[13px] text-clay-600 underline" onClick={() => remove(l.id)}>
                  {t('حذف', 'מחיקה')}
                </button>
              </div>
            </Card>
          );
        })
      )}
    </div>
  );
}

function LeadsTab() {
  const { t, lang } = useApp();
  const L = useLabels();
  const [data, , setData] = useLoad<{ leads: Lead[] }>('/admin/leads');
  const [filter, setFilter] = useState<LeadStatus | ''>('');
  if (!data) return <Spinner className="mx-auto my-10" />;
  const leads = data.leads.filter((l) => !filter || l.status === filter);
  const statusLabel: Record<LeadStatus, string> = { new: t('جديد', 'חדש'), contacted: t('تم التواصل', 'נוצר קשר'), won: t('نجح', 'נסגר'), lost: t('لم ينجح', 'אבד') };

  async function setStatus(id: string, status: LeadStatus) {
    await api(`/admin/leads/${id}`, { method: 'PATCH', body: { status } });
    setData({ leads: data!.leads.map((l) => (l.id === id ? { ...l, status } : l)) });
  }

  return (
    <div className="space-y-3">
      <Select className="!w-auto" value={filter} onChange={(e) => setFilter(e.target.value as LeadStatus | '')}>
        <option value="">{t('كل الحالات', 'כל הסטטוסים')}</option>
        {(Object.keys(statusLabel) as LeadStatus[]).map((s) => (
          <option key={s} value={s}>
            {statusLabel[s]}
          </option>
        ))}
      </Select>
      {leads.length === 0 ? (
        <Empty title={t('لا توجد طلبات', 'אין פניות')} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-sand-200 bg-white">
          <table className="w-full min-w-[820px] text-[13px]">
            <thead className="bg-sand-100 text-start text-xs text-sand-600">
              <tr>
                {[t('التاريخ', 'תאריך'), t('الاسم', 'שם'), t('الهاتف', 'טלפון'), t('الصفة', 'תפקיד'), t('البلد', 'יישוב'), t('المصدر / القناة', 'מקור / ערוץ'), t('تفاصيل', 'פרטים'), t('الحالة', 'סטטוס')].map((h) => (
                  <th key={h} className="px-3 py-2 text-start font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-sand-200">
              {leads.map((lead) => (
                <tr key={lead.id} className="align-top">
                  <td className="px-3 py-2.5 tnum" dir="ltr">
                    {formatDate(lead.createdAt)}
                  </td>
                  <td className="px-3 py-2.5 font-medium">{lead.name || '—'}</td>
                  <td className="px-3 py-2.5">
                    <a href={waLink(lead.phone, '')} target="_blank" rel="noopener noreferrer" className="text-wa-dark underline" dir="ltr">
                      {formatPhone(lead.phone)}
                    </a>
                  </td>
                  <td className="px-3 py-2.5">{L.role(lead.role)}</td>
                  <td className="px-3 py-2.5">{lead.town === 'other' ? t('بلد آخر', 'יישוב אחר') : townName(lead.town, lang) || '—'}</td>
                  <td className="px-3 py-2.5">
                    {lead.source}
                    <span className="block text-xs text-sand-500">{lead.channel}</span>
                  </td>
                  <td className="max-w-56 px-3 py-2.5 text-sand-700">
                    {Object.entries(lead.extra)
                      .filter(([, v]) => v)
                      .map(([k, v]) => `${k}: ${v}`)
                      .join(' · ')}
                    {lead.note && <span className="block">{lead.note}</span>}
                  </td>
                  <td className="px-3 py-2.5">
                    <Select className="!h-8 !w-32 !text-[13px]" value={lead.status} onChange={(e) => setStatus(lead.id, e.target.value as LeadStatus)}>
                      {(Object.keys(statusLabel) as LeadStatus[]).map((s) => (
                        <option key={s} value={s}>
                          {statusLabel[s]}
                        </option>
                      ))}
                    </Select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

type AdminPassport = TenantProfile & { ownerPhone: string };

function PassportsTab() {
  const { t } = useApp();
  const [data, reload] = useLoad<{ passports: AdminPassport[] }>('/admin/passports');
  if (!data) return <Spinner className="mx-auto my-10" />;
  if (data.passports.length === 0) return <Empty title={t('لا توجد جوازات للمراجعة', 'אין דרכונים לבדיקה')} />;

  async function review(id: string, status: 'verified' | 'rejected') {
    const reviewNote = status === 'rejected' ? (prompt(t('ملاحظة للمستأجر (تظهر له):', 'הערה לשוכר (תוצג לו):')) ?? '') : '';
    await api(`/admin/passports/${id}`, { method: 'PATCH', body: { status, reviewNote } });
    reload();
  }

  return (
    <div className="space-y-3">
      {data.passports.map((p) => (
        <Card key={p.id} className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">
              {p.name} <span className="font-normal text-sand-600">· ID •••••{p.idLast4}</span>
            </p>
            <Badge tone={p.status === 'verified' ? 'olive' : p.status === 'rejected' ? 'clay' : 'saffron'}>{p.status}</Badge>
          </div>
          <p className="mt-1 text-[13px] text-sand-700">
            <bdi dir="ltr">{formatPhone(p.ownerPhone)}</bdi> · {p.job || '—'} · {t('الدخل', 'הכנסה')}: {p.incomeRange || '—'} · {t('الأسرة', 'נפשות')}: {p.familySize ?? '—'}
          </p>
          {p.references.length > 0 && (
            <ul className="mt-2 text-[13px] text-sand-700">
              {p.references.map((r, i) => (
                <li key={i}>
                  {t('مُعرِّف', 'ממליץ')}: {r.name} · <bdi dir="ltr">{r.phone}</bdi> · {r.relation}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {p.documents.map((doc) => (
              <a key={doc.id} href={`/api/admin/passports/${p.id}/documents/${doc.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-sand-300 bg-sand-50 px-2.5 py-1.5 text-[13px] hover:border-olive-600">
                <FileText className="size-3.5 text-olive-600" />
                <span className="max-w-40 truncate" dir="auto">
                  {doc.name}
                </span>
              </a>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-sand-200 pt-3">
            {p.status !== 'verified' && (
              <Button size="sm" variant="olive" onClick={() => review(p.id, 'verified')}>
                <BadgeCheck className="size-4" />
                {t('توثيق', 'אימות')}
              </Button>
            )}
            {p.status !== 'rejected' && (
              <Button size="sm" variant="outline" onClick={() => review(p.id, 'rejected')}>
                {t('رفض', 'דחייה')}
              </Button>
            )}
            {p.shareToken && (
              <Link to={`/passport/${p.shareToken}`} target="_blank" className="flex items-center gap-1 text-[13px] text-olive-700 underline">
                <Copy className="size-3.5" />
                {t('بطاقة المشاركة', 'כרטיס השיתוף')}
              </Link>
            )}
          </div>
        </Card>
      ))}
    </div>
  );
}

function ReportsTab() {
  const { t } = useApp();
  const [data, reload] = useLoad<{ reports: Report[] }>('/admin/reports');
  if (!data) return <Spinner className="mx-auto my-10" />;
  if (data.reports.length === 0) return <Empty icon={<Flag className="size-6" />} title={t('لا توجد بلاغات', 'אין דיווחים')} />;
  const act = async (id: string, status: Report['status']) => {
    await api(`/admin/reports/${id}`, { method: 'PATCH', body: { status } });
    reload();
  };
  const rejectListing = async (report: Report) => {
    await api(`/admin/listings/${report.listingId}`, { method: 'PATCH', body: { status: 'rejected', rejectReason: `report: ${report.reason}` } });
    await act(report.id, 'resolved');
  };
  return (
    <div className="space-y-3">
      {data.reports.map((r) => (
        <Card key={r.id} className={cx('p-4', r.status === 'open' && 'border-saffron-500')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link to={`/listings/${r.listingId}`} target="_blank" className="flex items-center gap-1 font-semibold hover:underline">
              {r.listingTitle || r.listingId}
              <ExternalLink className="size-3.5 text-sand-500" />
            </Link>
            <Badge tone={r.status === 'open' ? 'saffron' : 'sand'}>{r.status}</Badge>
          </div>
          <p className="mt-1 text-[13px]">
            <TriangleAlert className="me-1 inline size-3.5 text-clay-600" />
            <span className="font-medium">{r.reason}</span> · <bdi dir="ltr">{formatDate(r.createdAt)}</bdi>
            {r.reporterPhone && (
              <>
                {' · '}
                <bdi dir="ltr">{formatPhone(r.reporterPhone)}</bdi>
              </>
            )}
          </p>
          {r.details && (
            <p className="mt-1 rounded-lg bg-sand-100 p-2.5 text-[13px]" dir="auto">
              {r.details}
            </p>
          )}
          {r.status === 'open' && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="danger" onClick={() => rejectListing(r)}>
                {t('أزل الإعلان', 'הסרת המודעה')}
              </Button>
              <Button size="sm" variant="outline" onClick={() => act(r.id, 'resolved')}>
                {t('تمت المعالجة', 'טופל')}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => act(r.id, 'dismissed')}>
                {t('تجاهل', 'התעלמות')}
              </Button>
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}

function SaveBar({ onSave, saved, error }: { onSave(): Promise<void>; saved: boolean; error: string }) {
  const { t } = useApp();
  const [busy, setBusy] = useState(false);
  return (
    <div className="sticky bottom-20 z-10 flex items-center gap-3 rounded-2xl border border-sand-200 bg-sand-50/95 p-3 backdrop-blur md:bottom-4">
      <Button
        variant="olive"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          await onSave().finally(() => setBusy(false));
        }}
      >
        {t('حفظ التغييرات', 'שמירת השינויים')}
      </Button>
      {saved && <span className="text-sm text-olive-700">{t('تم الحفظ ✓', 'נשמר ✓')}</span>}
      {error && <span className="text-sm text-clay-600">{error}</span>}
    </div>
  );
}

function BaselinesTab() {
  const { t, lang } = useApp();
  const [rows, setRows] = useState<RentBaselineRow[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    api<{ baselines: RentBaselineRow[] }>('/admin/baselines').then((res) => setRows(res.baselines));
  }, []);
  if (!rows) return <Spinner className="mx-auto my-10" />;

  const cell = (town: string, rooms: number) => rows.find((r) => r.town === town && r.rooms === rooms) ?? { town, rooms, monthlyRent: null, source: '', updatedAt: null };
  const update = (town: string, rooms: number, patch: Partial<RentBaselineRow>) => {
    setSaved(false);
    setRows((prev) => {
      const list = prev ?? [];
      const exists = list.some((r) => r.town === town && r.rooms === rooms);
      return exists ? list.map((r) => (r.town === town && r.rooms === rooms ? { ...r, ...patch } : r)) : [...list, { ...cell(town, rooms), ...patch }];
    });
  };
  async function save() {
    setError('');
    try {
      const res = await api<{ baselines: RentBaselineRow[] }>('/admin/baselines', { method: 'PUT', body: { baselines: rows!.map(({ town, rooms, monthlyRent, source }) => ({ town, rooms, monthlyRent: monthlyRent || null, source })) } });
      setRows(res.baselines);
      setSaved(true);
    } catch {
      setError(t('تعذّر الحفظ. تأكد من أن القيم أرقام صحيحة.', 'השמירה נכשלה. ודאו שהערכים הם מספרים שלמים.'));
    }
  }
  const filled = rows.filter((r) => r.monthlyRent).length;

  return (
    <div className="space-y-3">
      <Notice>
        {t(`متوسط الإيجار الشهري (₪) لكل بلد وعدد غرف — أساس «كم الإيجار العادل؟». ${filled} من ${TOWNS.length * 4} خانة مملوءة. الخانة الفارغة تعني «لا توجد بيانات كافية بعد».`, `שכר דירה חודשי ממוצע (₪) לכל יישוב ומספר חדרים — הבסיס ל«מה שכר הדירה ההוגן?». ${filled} מתוך ${TOWNS.length * 4} תאים מלאים. תא ריק פירושו «אין עדיין מספיק נתונים».`)}
      </Notice>
      <div className="grid gap-3 lg:grid-cols-2">
        {TOWNS.map((town) => (
          <Card key={town.id} className="p-4">
            <h3 className="mb-2 text-[15px]">{town[lang]}</h3>
            <div className="grid grid-cols-4 gap-2">
              {[2, 3, 4, 5].map((rooms) => {
                const c = cell(town.id, rooms);
                return (
                  <div key={rooms} className="space-y-1">
                    <p className="text-xs text-sand-600">
                      {rooms} {t('غرف', 'חד׳')}
                    </p>
                    <NumberInput className="!h-10 !px-2 !text-sm" value={c.monthlyRent} onValue={(v) => update(town.id, rooms, { monthlyRent: v === null ? null : Math.round(v) })} min={0} placeholder="—" aria-label={`${town.en} ${rooms}`} />
                    <Input className="!h-8 !px-2 !text-xs" value={c.source} onChange={(e) => update(town.id, rooms, { source: e.target.value })} placeholder={t('المصدر', 'מקור')} />
                    {c.updatedAt && (
                      <p className="text-[10px] text-sand-500" dir="ltr">
                        {formatDate(c.updatedAt)}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        ))}
      </div>
      <SaveBar onSave={save} saved={saved} error={error} />
    </div>
  );
}

function SettingsTab() {
  const { t, reloadConfig } = useApp();
  const [whatsappNumber, setNumber] = useState('');
  const [prices, setPrices] = useState<PriceItem[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    api<{ whatsappNumber: string; prices: PriceItem[] }>('/admin/settings').then((res) => {
      setNumber(res.whatsappNumber);
      setPrices(res.prices);
    });
  }, []);
  if (!prices) return <Spinner className="mx-auto my-10" />;

  const update = (id: string, patch: Partial<PriceItem>) => {
    setSaved(false);
    setPrices(prices.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };
  async function save() {
    setError('');
    try {
      await api('/admin/settings', { method: 'PUT', body: { whatsappNumber: whatsappNumber.replace(/[^\dX]/g, ''), prices } });
      await reloadConfig();
      setSaved(true);
    } catch {
      setError(t('تعذّر الحفظ. رقم واتساب يُكتب بالصيغة الدولية بأرقام فقط، مثال: 972521234567', 'השמירה נכשלה. מספר הוואטסאפ נכתב בפורמט בינלאומי בספרות בלבד, לדוגמה: 972521234567'));
    }
  }

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <Field label={t('رقم واتساب للزر العائم (صيغة دولية، أرقام فقط)', 'מספר וואטסאפ לכפתור הצף (פורמט בינלאומי, ספרות בלבד)')} hint={whatsappNumber.includes('X') ? t('ما زال الرقم مؤقتاً — الزر لن يفتح محادثة حقيقية.', 'המספר עדיין זמני — הכפתור לא יפתח שיחה אמיתית.') : undefined}>
          <Input
            dir="ltr"
            className="max-w-xs text-start tnum"
            value={whatsappNumber}
            onChange={(e) => {
              setNumber(e.target.value);
              setSaved(false);
            }}
            placeholder="972521234567"
          />
        </Field>
      </Card>

      <h3 className="text-base">{t('الخدمات والأسعار', 'שירותים ומחירים')}</h3>
      {prices.map((p) => (
        <Card key={p.id} className="grid gap-3 p-4 sm:grid-cols-2">
          <Field label="الاسم (عربي)">
            <Input lang="ar" value={p.name.ar} onChange={(e) => update(p.id, { name: { ...p.name, ar: e.target.value } })} />
          </Field>
          <Field label="שם (עברית)">
            <Input lang="he" value={p.name.he} onChange={(e) => update(p.id, { name: { ...p.name, he: e.target.value } })} />
          </Field>
          <Field label="الوصف (عربي)">
            <Textarea lang="ar" rows={2} className="!min-h-0" value={p.note.ar} onChange={(e) => update(p.id, { note: { ...p.note, ar: e.target.value } })} />
          </Field>
          <Field label="תיאור (עברית)">
            <Textarea lang="he" rows={2} className="!min-h-0" value={p.note.he} onChange={(e) => update(p.id, { note: { ...p.note, he: e.target.value } })} />
          </Field>
          <Field label={t('السعر (₪) — 0 = مجاناً، فارغ = «تواصل معنا»', 'מחיר (₪) — 0 = חינם, ריק = «צרו קשר»')}>
            <NumberInput value={p.price} onValue={(v) => update(p.id, { price: v })} min={0} />
          </Field>
          <Field label={t('الدفع', 'חיוב')}>
            <Select value={p.per} onChange={(e) => update(p.id, { per: e.target.value as PriceItem['per'] })}>
              <option value="once">{t('مرة واحدة', 'חד-פעמי')}</option>
              <option value="month">{t('شهرياً', 'חודשי')}</option>
            </Select>
          </Field>
        </Card>
      ))}
      <SaveBar onSave={save} saved={saved} error={error} />
    </div>
  );
}

export default function Admin() {
  const { t, me, reloadMe } = useApp();
  const [tab, setTab] = useState<Tab>('overview');
  useTitle(t('لوحة الإدارة', 'לוח ניהול'));
  if (!me.isAdmin) return <Login />;

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'overview', label: t('نظرة عامة', 'סקירה') },
    { id: 'listings', label: t('الإعلانات', 'מודעות') },
    { id: 'leads', label: t('الطلبات', 'פניות') },
    { id: 'passports', label: t('جوازات المستأجرين', 'דרכוני שוכרים') },
    { id: 'reports', label: t('البلاغات', 'דיווחים') },
    { id: 'baselines', label: t('متوسطات الإيجار', 'ממוצעי שכירות') },
    { id: 'settings', label: t('الأسعار والإعدادات', 'מחירים והגדרות') },
  ];
  const content: Record<Tab, ReactNode> = {
    overview: <OverviewTab go={setTab} />,
    listings: <ListingsTab />,
    leads: <LeadsTab />,
    passports: <PassportsTab />,
    reports: <ReportsTab />,
    baselines: <BaselinesTab />,
    settings: <SettingsTab />,
  };

  return (
    <Page>
      <div className="flex items-start justify-between gap-3">
        <PageHeader title={t('لوحة الإدارة', 'לוח ניהול')} />
        <Button
          variant="ghost"
          size="sm"
          onClick={async () => {
            await api('/admin/logout', { method: 'POST' });
            await reloadMe();
          }}
        >
          {t('خروج', 'יציאה')}
        </Button>
      </div>
      <div className="no-scrollbar -mx-4 mb-5 flex gap-1 overflow-x-auto border-b border-sand-200 px-4" role="tablist">
        {tabs.map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)} className={cx('shrink-0 border-b-2 px-3 py-2.5 text-sm font-medium', tab === item.id ? 'border-olive-800 text-olive-900' : 'border-transparent text-sand-600 hover:text-ink')}>
            {item.label}
          </button>
        ))}
      </div>
      {content[tab]}
    </Page>
  );
}
