import { describe, expect, it } from 'vitest';
import { checkContract, guaranteeCap } from '../shared/contractCheck';
import { estimateRent, isSuspiciouslyLow, type EstimateInput } from '../shared/estimator';
import { checkFairHousing } from '../shared/fairHousing';
import { basicDraft, parseFields, parsePrice } from '../shared/parseListing';
import { normalizePhone } from '../shared/phone';
import { dueDateFor, periodsBetween } from '../shared/reminderText';
import { calcReturn, RETURN_DEFAULTS } from '../shared/returnCalc';

const flat: EstimateInput = { town: 'haifa', rooms: 3, sqm: 75, condition: 'regular', floor: 1, elevator: false, mamad: false, parking: false, furnished: false, balcony: false };
const haifa3 = { monthlyRent: 3019, source: 'CBS Q1 2025', updatedAt: null };

describe('rent estimator', () => {
  it('returns the baseline ±7% for a typical flat', () => {
    const r = estimateRent(flat, haifa3);
    expect(r).toMatchObject({ ok: true, mid: 3020, low: 2810, high: 3230, comparablesUsed: 0 });
  });

  it('adds the adjustments from the spec', () => {
    const r = estimateRent({ ...flat, mamad: true, parking: true, furnished: true, condition: 'renovated', floor: 3, elevator: true }, haifa3);
    // 8 + 3 + 7 + 6 + 2 = 26%
    expect(r.ok && r.totalAdjustmentPct).toBeCloseTo(0.26);
    expect(r.ok && r.mid).toBe(Math.round((3019 * 1.26) / 10) * 10);
  });

  it('applies the elevator bonus only from floor 3', () => {
    const low = estimateRent({ ...flat, floor: 2, elevator: true }, haifa3);
    expect(low.ok && low.totalAdjustmentPct).toBe(0);
  });

  it('subtracts 8% when the flat needs work', () => {
    const r = estimateRent({ ...flat, condition: 'needs_work' }, haifa3);
    expect(r.ok && r.totalAdjustmentPct).toBeCloseTo(-0.08);
  });

  it('adjusts 0.5% per m² against the typical size, capped at ±10%', () => {
    const plus = estimateRent({ ...flat, sqm: 85 }, haifa3);
    expect(plus.ok && plus.totalAdjustmentPct).toBeCloseTo(0.05);
    const capped = estimateRent({ ...flat, sqm: 140 }, haifa3);
    expect(capped.ok && capped.totalAdjustmentPct).toBeCloseTo(0.1);
    const small = estimateRent({ ...flat, sqm: 40 }, haifa3);
    expect(small.ok && small.totalAdjustmentPct).toBeCloseTo(-0.1);
  });

  it('blends 50/50 with the median only when there are at least 3 comparables', () => {
    const two = estimateRent(flat, haifa3, [4000, 4200]);
    expect(two.ok && two.comparablesUsed).toBe(0);
    const three = estimateRent(flat, haifa3, [3400, 3600, 3800]);
    expect(three).toMatchObject({ ok: true, comparablesUsed: 3, comparablesMedian: 3600 });
    expect(three.ok && three.mid).toBe(Math.round((3019 + 3600) / 2 / 10) * 10);
  });

  it('says "not enough data" when the baseline is empty', () => {
    expect(estimateRent(flat, { monthlyRent: null, source: '', updatedAt: null })).toEqual({ ok: false, reason: 'no_baseline' });
    expect(estimateRent(flat, null)).toEqual({ ok: false, reason: 'no_baseline' });
  });

  it('flags prices more than 35% below the estimate', () => {
    const r = estimateRent(flat, haifa3);
    expect(isSuspiciouslyLow(1900, r)).toBe(true); // 3020 × 0.65 = 1963
    expect(isSuspiciouslyLow(2000, r)).toBe(false);
    expect(isSuspiciouslyLow(1000, { ok: false, reason: 'no_baseline' })).toBe(false);
  });
});

describe('landlord return calculator', () => {
  it('computes gross and net yield, cash flow and payback', () => {
    const r = calcReturn({ ...RETURN_DEFAULTS, propertyValue: 1_200_000, monthlyRent: 4000, monthlyCosts: 200, taxTrack: 'ten_percent', monthlyMortgage: 1500 });
    expect(r.grossYieldPct).toBeCloseTo(4);
    // collected 44,000; maintenance 2,200; fixed 2,400; tax 4,400 → 35,000
    expect(r.netAnnual).toBeCloseTo(35_000);
    expect(r.netYieldPct).toBeCloseTo(2.9167, 3);
    expect(r.netMonthlyCash).toBeCloseTo(35_000 / 12 - 1500);
    expect(r.paybackYears).toBeCloseTo(1_200_000 / 35_000);
  });

  it('has no payback when net income is not positive', () => {
    const r = calcReturn({ ...RETURN_DEFAULTS, propertyValue: 900_000, monthlyRent: 1000, monthlyCosts: 1500 });
    expect(r.paybackYears).toBeNull();
    expect(r.verdict).toBe('negative');
  });

  it('taxes net income on the custom track', () => {
    const r = calcReturn({ ...RETURN_DEFAULTS, propertyValue: 1_000_000, monthlyRent: 5000, maintenancePct: 0, vacantMonths: 0, taxTrack: 'custom', customTaxPct: 31 });
    expect(r.tax).toBeCloseTo(60_000 * 0.31);
  });
});

describe('contract checker', () => {
  const ok = { monthlyRent: 3000, termMonths: 12, guaranteeType: 'deposit', guaranteeAmount: 9000, brokerHiredBy: 'none', brokerPaidBy: 'none', buildingInsuranceBy: 'landlord', depositReturnDays: 60 } as const;

  it('caps the guarantee at the lower of 3× rent and a third of the total rent', () => {
    expect(guaranteeCap(3000, 12)).toBe(9000);
    expect(guaranteeCap(3000, 6)).toBe(6000); // 18,000 / 3
  });

  it('passes a compliant contract', () => {
    expect(checkContract(ok).flags).toEqual([]);
  });

  it('flags every problem in the spec', () => {
    const r = checkContract({ ...ok, termMonths: 6, guaranteeAmount: 9000, depositReturnDays: 90, brokerHiredBy: 'landlord', brokerPaidBy: 'tenant', buildingInsuranceBy: 'tenant' });
    expect(r.flags.map((f) => f.code).sort()).toEqual(['broker_fee_on_tenant', 'building_insurance_on_tenant', 'guarantee_too_high', 'return_too_late']);
    expect(r.flags.find((f) => f.code === 'guarantee_too_high')?.data).toMatchObject({ cap: 6000, excess: 3000 });
  });

  it('does not flag a broker the tenant hired', () => {
    expect(checkContract({ ...ok, brokerHiredBy: 'tenant', brokerPaidBy: 'tenant' }).flags).toEqual([]);
  });

  it('warns that the rules may not apply for very short or very long terms', () => {
    expect(checkContract({ ...ok, termMonths: 2, guaranteeAmount: 0 }).flags.map((f) => f.code)).toContain('rules_may_not_apply');
    expect(checkContract({ ...ok, termMonths: 121 }).inScope).toBe(false);
    expect(checkContract({ ...ok, termMonths: 3, guaranteeAmount: 0 }).inScope).toBe(true);
  });
});

describe('fair-housing filter', () => {
  it.each([
    'شقة للإيجار للعرب فقط في حيفا',
    'شقة 3 غرف، فقط لليهود',
    'للمتدينين فقط',
    'بدون عرب لو سمحتم',
    'דירה להשכרה ליהודים בלבד',
    'רק לערבים',
    'מתאים לדתיים בלבד',
    'לא לערבים',
    'Nice flat, Jews only',
  ])('flags "%s"', (text) => {
    expect(checkFairHousing(text).flagged).toBe(true);
  });

  it.each([
    'شقة 3 غرف في حي عربي هادئ قرب المدرسة',
    'دفع نقدي فقط',
    'דירת 4 חדרים, כניסה מיידית בלבד',
    'شارع العرب 12، طابق ثاني',
    'רק 5 דקות מהים',
  ])('leaves "%s" alone', (text) => {
    expect(checkFairHousing(text).flagged).toBe(false);
  });

  it('removes the phrase and keeps the rest', () => {
    const r = checkFairHousing('شقة 3 غرف في حيفا، للعرب فقط، السعر 3200 شيكل');
    expect(r.phrases).toEqual(['للعرب فقط']);
    expect(r.clean).toContain('شقة 3 غرف في حيفا');
    expect(r.clean).toContain('3200');
    expect(r.clean).not.toContain('للعرب');
  });
});

describe('free-text listing parser', () => {
  it('reads an Arabic dialect note', () => {
    const f = parseFields('شقة للايجار بحيفا 3 غرف 80 متر طابق ثاني مع مصعد وموقف، في ممد، مفروشة، السعر 3200 شيكل، الدخول فوري');
    expect(f).toMatchObject({ type: 'rent', town: 'haifa', rooms: 3, sqm: 80, floor: 2, elevator: true, parking: true, mamad: true, furnished: true, price: 3200, entryDate: 'immediate' });
  });

  it('reads a Hebrew note', () => {
    const f = parseFields('דירת 4 חדרים למכירה בנוף הגליל, 110 מ"ר, קומה 3, מעלית, חניה, ללא ממ"ד, מחיר 1.25 מיליון');
    expect(f).toMatchObject({ type: 'sale', town: 'nof_hagalil', rooms: 4, sqm: 110, floor: 3, elevator: true, parking: true, mamad: false, price: 1_250_000 });
  });

  it('understands negations and Arabic-Indic digits', () => {
    const f = parseFields('٣ غرف في عكا، غير مفروشة، بدون مصعد، ٢٨٠٠ شيكل');
    expect(f).toMatchObject({ town: 'akko', rooms: 3, furnished: false, elevator: false, price: 2800 });
  });

  it('parses price shorthand', () => {
    expect(parsePrice('3.5 ألف')).toBe(3500);
    expect(parsePrice('מחיר: 4,200')).toBe(4200);
    expect(parsePrice('بدون سعر')).toBeNull();
  });

  it('writes both languages and reports what is missing', () => {
    const d = basicDraft('شقة 3 غرف للإيجار، لليهود فقط');
    expect(d.titleAr).toContain('3');
    expect(d.titleHe).toContain('להשכרה');
    expect(d.missing).toEqual(['price', 'town']);
    expect(d.removedPhrases).toEqual(['لليهود فقط']);
  });
});

describe('helpers', () => {
  it('normalises Israeli mobile numbers', () => {
    expect(normalizePhone('052-123 4567')).toBe('972521234567');
    expect(normalizePhone('+972 52 1234567')).toBe('972521234567');
    expect(normalizePhone('٠٥٢١٢٣٤٥٦٧')).toBe('972521234567');
    expect(normalizePhone('04-1234567')).toBeNull();
    expect(normalizePhone('12345')).toBeNull();
  });

  it('clamps the due day to the month length', () => {
    expect(dueDateFor('2027-02', 31)).toBe('2027-02-28');
    expect(dueDateFor('2026-11', 10)).toBe('2026-11-10');
  });

  it('lists billing periods across a year boundary', () => {
    expect(periodsBetween('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
  });
});
