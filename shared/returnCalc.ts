/** Landlord return calculator. Pure maths, no legal or tax advice. */

export type TaxTrack = 'exempt' | 'ten_percent' | 'custom';

export interface ReturnInput {
  propertyValue: number;
  monthlyRent: number;
  /** Monthly costs the landlord pays out of pocket (arnona, vaad bayit...). */
  monthlyCosts: number;
  /** % of collected rent set aside for maintenance. */
  maintenancePct: number;
  vacantMonths: number;
  /** % of collected rent paid to a management company. */
  managementPct: number;
  monthlyMortgage: number;
  taxTrack: TaxTrack;
  /** Only for the custom track: % of net rental income (after expenses). */
  customTaxPct: number;
}

export const RETURN_DEFAULTS: ReturnInput = {
  propertyValue: 0,
  monthlyRent: 0,
  monthlyCosts: 0,
  maintenancePct: 5,
  vacantMonths: 1,
  managementPct: 0,
  monthlyMortgage: 0,
  taxTrack: 'exempt',
  customTaxPct: 0,
};

export type ReturnVerdict = 'negative' | 'low' | 'moderate' | 'strong';

export interface ReturnResult {
  ok: boolean;
  grossAnnualRent: number;
  collectedRent: number;
  maintenance: number;
  management: number;
  fixedCosts: number;
  tax: number;
  netAnnual: number;
  grossYieldPct: number;
  netYieldPct: number;
  /** After the mortgage payment. */
  netMonthlyCash: number;
  /** Years of net income needed to cover the property value; null when net income is not positive. */
  paybackYears: number | null;
  verdict: ReturnVerdict;
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, Number.isFinite(n) ? n : min));

export function calcReturn(raw: ReturnInput): ReturnResult {
  const value = Math.max(0, raw.propertyValue || 0);
  const rent = Math.max(0, raw.monthlyRent || 0);
  const vacant = clamp(raw.vacantMonths, 0, 12);
  const maintenancePct = clamp(raw.maintenancePct, 0, 100) / 100;
  const managementPct = clamp(raw.managementPct, 0, 100) / 100;

  const grossAnnualRent = rent * 12;
  const collectedRent = rent * (12 - vacant);
  const maintenance = collectedRent * maintenancePct;
  const management = collectedRent * managementPct;
  const fixedCosts = Math.max(0, raw.monthlyCosts || 0) * 12;
  const beforeTax = collectedRent - maintenance - management - fixedCosts;

  let tax = 0;
  if (raw.taxTrack === 'ten_percent') tax = collectedRent * 0.1;
  if (raw.taxTrack === 'custom') tax = Math.max(0, beforeTax) * (clamp(raw.customTaxPct, 0, 100) / 100);

  const netAnnual = beforeTax - tax;
  const ok = value > 0 && rent > 0;
  const grossYieldPct = ok ? (grossAnnualRent / value) * 100 : 0;
  const netYieldPct = ok ? (netAnnual / value) * 100 : 0;
  const netMonthlyCash = netAnnual / 12 - Math.max(0, raw.monthlyMortgage || 0);
  const paybackYears = ok && netAnnual > 0 ? value / netAnnual : null;

  let verdict: ReturnVerdict = 'moderate';
  if (netAnnual <= 0) verdict = 'negative';
  else if (netYieldPct < 2) verdict = 'low';
  else if (netYieldPct >= 3.5) verdict = 'strong';

  return {
    ok,
    grossAnnualRent,
    collectedRent,
    maintenance,
    management,
    fixedCosts,
    tax,
    netAnnual,
    grossYieldPct,
    netYieldPct,
    netMonthlyCash,
    paybackYears,
    verdict,
  };
}
