/**
 * Rental contract checker based on the Israeli "Fair Rent" rules
 * (Rental and Borrowing Law, 2017 amendment). General information only — not legal advice.
 */

export type GuaranteeType = 'none' | 'deposit' | 'bank_guarantee' | 'promissory_note' | 'guarantors' | 'other';
export type Party = 'landlord' | 'tenant';

export interface ContractInput {
  monthlyRent: number;
  termMonths: number;
  guaranteeType: GuaranteeType;
  guaranteeAmount: number;
  /** Who engaged the broker; "none" when no broker was involved. */
  brokerHiredBy: Party | 'none';
  /** Who the contract says pays the broker's fee. */
  brokerPaidBy: Party | 'none';
  buildingInsuranceBy: Party;
  /** Days after the end of the tenancy by which the guarantee must be returned. */
  depositReturnDays: number;
}

export type FlagCode =
  | 'guarantee_too_high'
  | 'return_too_late'
  | 'broker_fee_on_tenant'
  | 'building_insurance_on_tenant'
  | 'rules_may_not_apply';

export interface ContractFlag {
  code: FlagCode;
  severity: 'issue' | 'notice';
  /** Numbers used in the message, e.g. the legal cap. */
  data: Record<string, number>;
}

export interface ContractResult {
  valid: boolean;
  flags: ContractFlag[];
  /** Lower of 3× monthly rent and one third of the rent for the whole term. */
  guaranteeCap: number;
  /** False when the term is outside 3 months – 10 years, so the Fair Rent rules may not apply. */
  inScope: boolean;
}

export const MAX_RETURN_DAYS = 60;
export const MIN_TERM_MONTHS = 3;
export const MAX_TERM_MONTHS = 120;

export function guaranteeCap(monthlyRent: number, termMonths: number): number {
  return Math.min(3 * monthlyRent, (monthlyRent * termMonths) / 3);
}

export function checkContract(input: ContractInput): ContractResult {
  const rent = Number(input.monthlyRent) || 0;
  const term = Number(input.termMonths) || 0;
  const valid = rent > 0 && term > 0;
  const cap = valid ? guaranteeCap(rent, term) : 0;
  const flags: ContractFlag[] = [];
  if (!valid) return { valid, flags, guaranteeCap: cap, inScope: false };

  const inScope = term >= MIN_TERM_MONTHS && term <= MAX_TERM_MONTHS;
  if (!inScope) {
    flags.push({ code: 'rules_may_not_apply', severity: 'notice', data: { termMonths: term } });
  }

  const amount = input.guaranteeType === 'none' ? 0 : Number(input.guaranteeAmount) || 0;
  if (amount > cap + 0.5) {
    flags.push({
      code: 'guarantee_too_high',
      severity: 'issue',
      data: { amount, cap: Math.round(cap), excess: Math.round(amount - cap) },
    });
  }

  if (input.guaranteeType !== 'none' && Number(input.depositReturnDays) > MAX_RETURN_DAYS) {
    flags.push({
      code: 'return_too_late',
      severity: 'issue',
      data: { days: Number(input.depositReturnDays), max: MAX_RETURN_DAYS },
    });
  }

  if (input.brokerHiredBy === 'landlord' && input.brokerPaidBy === 'tenant') {
    flags.push({ code: 'broker_fee_on_tenant', severity: 'issue', data: {} });
  }

  if (input.buildingInsuranceBy === 'tenant') {
    flags.push({ code: 'building_insurance_on_tenant', severity: 'issue', data: {} });
  }

  return { valid, flags, guaranteeCap: Math.round(cap), inScope };
}
