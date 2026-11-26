import { Home, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ListingCard, TownSelect, useLabels } from '../components/blocks';
import { Button, Chip, Empty, Field, Input, LinkButton, Page, PageHeader, Segmented, Select, Spinner, cx } from '../components/ui';
import { api, useApp, useTitle } from '../lib/app';
import type { Listing } from '../../shared/types';

const FLAG_KEYS = ['mamad', 'parking', 'elevator', 'furnished', 'verified'] as const;

export default function Listings() {
  const { t } = useApp();
  const L = useLabels();
  useTitle(t('البيوت', 'דירות'));
  const [params, setParams] = useSearchParams();
  const [listings, setListings] = useState<Listing[] | null>(null);
  const [showMore, setShowMore] = useState(false);
  const query = params.toString();

  const get = (key: string) => params.get(key) ?? '';
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  useEffect(() => {
    let cancelled = false;
    // Debounced so typing a price does not fire a request per digit.
    const timer = setTimeout(() => {
      api<{ listings: Listing[] }>(`/listings?${query}`)
        .then((res) => !cancelled && setListings(res.listings))
        .catch(() => !cancelled && setListings([]));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const activeExtra = ['minPrice', 'maxPrice', 'minRooms', 'minSqm', 'mortgage', ...FLAG_KEYS].filter((k) => get(k)).length;
  const flagLabels: Record<(typeof FLAG_KEYS)[number], string> = {
    mamad: t('ممد (غرفة آمنة)', 'ממ"ד'),
    parking: t('موقف', 'חניה'),
    elevator: t('مصعد', 'מעלית'),
    furnished: t('مفروشة', 'מרוהטת'),
    verified: t('موثّق من محامٍ', 'מאומת ע"י עו"ד'),
  };

  return (
    <Page>
      <PageHeader title={t('بيوت للإيجار والبيع', 'דירות להשכרה ולמכירה')} lead={t('كل إعلان يُراجَع قبل النشر. ابحث عن شارة «موثّق من محامٍ».', 'כל מודעה נבדקת לפני הפרסום. חפשו את התג «מאומת ע"י עו"ד».')} />

      <div className="mb-6 rounded-2xl border border-sand-200 bg-white p-3 sm:p-4">
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-[1.2fr_auto_auto]">
          <div className="col-span-2 md:col-span-1">
            <TownSelect value={get('town')} onChange={(v) => set('town', v)} allLabel={t('كل البلدات', 'כל היישובים')} />
          </div>
          <Segmented
            className="col-span-2 md:col-span-1"
            value={get('type') as '' | 'rent' | 'sale'}
            onChange={(v) => set('type', v)}
            options={[
              { value: '', label: t('الكل', 'הכול') },
              { value: 'rent', label: t('إيجار', 'השכרה') },
              { value: 'sale', label: t('بيع', 'מכירה') },
            ]}
          />
          <Button variant="outline" className="col-span-2 md:col-span-1" onClick={() => setShowMore(!showMore)} aria-expanded={showMore}>
            <SlidersHorizontal className="size-4" />
            {t('فلاتر إضافية', 'סינון נוסף')}
            {activeExtra > 0 && <span className="flex size-5 items-center justify-center rounded-full bg-saffron-500 text-[11px] font-bold tnum">{activeExtra}</span>}
          </Button>
        </div>

        <div className={cx('mt-3 space-y-3 border-t border-sand-200 pt-3', !showMore && 'hidden')}>
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-5">
            <Field label={t('السعر من', 'מחיר מ-')}>
              <Input type="number" inputMode="numeric" dir="ltr" className="text-start" value={get('minPrice')} onChange={(e) => set('minPrice', e.target.value)} placeholder="₪" />
            </Field>
            <Field label={t('السعر حتى', 'מחיר עד')}>
              <Input type="number" inputMode="numeric" dir="ltr" className="text-start" value={get('maxPrice')} onChange={(e) => set('maxPrice', e.target.value)} placeholder="₪" />
            </Field>
            <Field label={t('الغرف (على الأقل)', 'חדרים (לפחות)')}>
              <Select value={get('minRooms')} onChange={(e) => set('minRooms', e.target.value)}>
                <option value="">{t('الكل', 'הכול')}</option>
                {[2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}+
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('المساحة من (م²)', 'גודל מ- (מ"ר)')}>
              <Input type="number" inputMode="numeric" dir="ltr" className="text-start" value={get('minSqm')} onChange={(e) => set('minSqm', e.target.value)} />
            </Field>
            <Field label={t('فحص المشكنتا', 'בדיקת משכנתא')} className="col-span-2 md:col-span-1">
              <Select value={get('mortgage')} onChange={(e) => set('mortgage', e.target.value)}>
                <option value="">{t('الكل', 'הכול')}</option>
                {(['eligible', 'needs_regularization', 'not_checked'] as const).map((m) => (
                  <option key={m} value={m}>
                    {L.mortgage(m)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            {FLAG_KEYS.map((key) => (
              <Chip key={key} checked={get(key) === '1'} onChange={(on) => set(key, on ? '1' : '')}>
                {flagLabels[key]}
              </Chip>
            ))}
            {(activeExtra > 0 || get('town') || get('type')) && (
              <button type="button" className="h-10 px-2 text-[13px] text-sand-600 underline" onClick={() => setParams({}, { replace: true })}>
                {t('مسح الكل', 'ניקוי הכול')}
              </button>
            )}
          </div>
        </div>
      </div>

      {listings === null ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : listings.length === 0 ? (
        <Empty icon={<Home className="size-6" />} title={t('لا توجد إعلانات مطابقة بعد', 'אין עדיין מודעות מתאימות')}>
          <p>{t('نحن في البداية والإعلانات تزداد كل يوم. عندك بيت للإيجار أو للبيع؟ انشره مجاناً.', 'אנחנו בתחילת הדרך והמודעות מתווספות כל יום. יש לכם דירה להשכרה או למכירה? פרסמו בחינם.')}</p>
          <LinkButton to="/add" className="mt-4">
            {t('أضف بيتك مجاناً', 'פרסמו דירה בחינם')}
          </LinkButton>
        </Empty>
      ) : (
        <>
          <p className="mb-3 text-[13px] text-sand-600">
            <span className="tnum">{listings.length}</span> {t('إعلان', 'מודעות')}
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {listings.map((listing) => (
              <ListingCard key={listing.id} listing={listing} />
            ))}
          </div>
        </>
      )}
    </Page>
  );
}
