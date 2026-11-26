import { useApp } from '../lib/app';
import type { ListingDraft } from '../../shared/types';
import { TownSelect, useLabels } from './blocks';
import { Chip, Field, Input, NumberInput, Segmented, Select, Textarea } from './ui';

export const EMPTY_DRAFT: ListingDraft = {
  type: 'rent',
  town: null,
  price: null,
  rooms: null,
  sqm: null,
  floor: null,
  mamad: false,
  parking: false,
  elevator: false,
  furnished: false,
  balcony: false,
  condition: 'regular',
  entryDate: null,
  titleAr: '',
  titleHe: '',
  descAr: '',
  descHe: '',
  engine: 'basic',
  removedPhrases: [],
  missing: [],
};

/** Returns the keys of required fields that are still empty. */
export function draftProblems(d: ListingDraft): Array<'town' | 'price' | 'rooms' | 'title'> {
  const problems: Array<'town' | 'price' | 'rooms' | 'title'> = [];
  if (!d.town) problems.push('town');
  if (!d.price || d.price <= 0) problems.push('price');
  if (!d.rooms || d.rooms <= 0) problems.push('rooms');
  if (!d.titleAr.trim() && !d.titleHe.trim()) problems.push('title');
  return problems;
}

/** Every field the AI extracted, editable. Used by the form flow and by the chat's draft card. */
export function DraftEditor({ draft, onChange, showErrors }: { draft: ListingDraft; onChange(next: ListingDraft): void; showErrors?: boolean }) {
  const { t } = useApp();
  const L = useLabels();
  const set = <K extends keyof ListingDraft>(key: K, value: ListingDraft[K]) => onChange({ ...draft, [key]: value });
  const problems = showErrors ? draftProblems(draft) : [];
  const required = t('حقل مطلوب', 'שדה חובה');

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label={t('نوع الإعلان', 'סוג המודעה')} className="col-span-2 sm:col-span-1">
          <Segmented
            className="w-full"
            value={draft.type}
            onChange={(v) => set('type', v)}
            options={[
              { value: 'rent', label: t('إيجار', 'השכרה') },
              { value: 'sale', label: t('بيع', 'מכירה') },
            ]}
          />
        </Field>
        <Field label={t('البلد', 'יישוב')} error={problems.includes('town') && required}>
          <TownSelect value={draft.town ?? ''} onChange={(v) => set('town', v || null)} />
        </Field>
        <Field label={draft.type === 'rent' ? t('الإيجار الشهري (₪)', 'שכר דירה חודשי (₪)') : t('السعر (₪)', 'מחיר (₪)')} error={problems.includes('price') && required}>
          <NumberInput value={draft.price} onValue={(v) => set('price', v === null ? null : Math.round(v))} min={0} invalid={problems.includes('price')} />
        </Field>
        <Field label={t('عدد الغرف', 'חדרים')} error={problems.includes('rooms') && required}>
          <NumberInput value={draft.rooms} onValue={(v) => set('rooms', v)} min={1} max={12} step={0.5} invalid={problems.includes('rooms')} />
        </Field>
        <Field label={t('المساحة (م²)', 'גודל (מ"ר)')}>
          <NumberInput value={draft.sqm} onValue={(v) => set('sqm', v === null ? null : Math.round(v))} min={10} />
        </Field>
        <Field label={t('الطابق', 'קומה')} hint={t('0 = أرضي', '0 = קרקע')}>
          <NumberInput value={draft.floor} onValue={(v) => set('floor', v === null ? null : Math.round(v))} min={-2} max={60} />
        </Field>
        <Field label={t('حالة البيت', 'מצב הדירה')}>
          <Select value={draft.condition} onChange={(e) => set('condition', e.target.value as ListingDraft['condition'])}>
            {(['new', 'renovated', 'regular', 'needs_work'] as const).map((c) => (
              <option key={c} value={c}>
                {L.condition(c)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('موعد الدخول', 'תאריך כניסה')} className="col-span-2">
          <div className="flex gap-2">
            <Input type="date" dir="ltr" className="text-start" disabled={draft.entryDate === 'immediate'} value={draft.entryDate && draft.entryDate !== 'immediate' ? draft.entryDate : ''} onChange={(e) => set('entryDate', e.target.value || null)} />
            <Chip checked={draft.entryDate === 'immediate'} onChange={(on) => set('entryDate', on ? 'immediate' : null)} className="h-11 shrink-0">
              {t('فوري', 'מיידי')}
            </Chip>
          </div>
        </Field>
      </div>

      <div className="flex flex-wrap gap-2">
        <Chip checked={draft.mamad} onChange={(v) => set('mamad', v)}>
          {t('ممد (غرفة آمنة)', 'ממ"ד')}
        </Chip>
        <Chip checked={draft.parking} onChange={(v) => set('parking', v)}>
          {t('موقف', 'חניה')}
        </Chip>
        <Chip checked={draft.elevator} onChange={(v) => set('elevator', v)}>
          {t('مصعد', 'מעלית')}
        </Chip>
        <Chip checked={draft.furnished} onChange={(v) => set('furnished', v)}>
          {t('مفروشة', 'מרוהטת')}
        </Chip>
        <Chip checked={draft.balcony} onChange={(v) => set('balcony', v)}>
          {t('شرفة', 'מרפסת')}
        </Chip>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-3" lang="ar">
          <Field label="العنوان بالعربية" error={problems.includes('title') && required}>
            <Input value={draft.titleAr} onChange={(e) => set('titleAr', e.target.value)} maxLength={120} />
          </Field>
          <Field label="الوصف بالعربية">
            <Textarea value={draft.descAr} onChange={(e) => set('descAr', e.target.value)} rows={5} maxLength={2000} />
          </Field>
        </div>
        <div className="space-y-3" lang="he">
          <Field label="כותרת בעברית">
            <Input value={draft.titleHe} onChange={(e) => set('titleHe', e.target.value)} maxLength={120} />
          </Field>
          <Field label="תיאור בעברית">
            <Textarea value={draft.descHe} onChange={(e) => set('descHe', e.target.value)} rows={5} maxLength={2000} />
          </Field>
        </div>
      </div>
    </div>
  );
}
