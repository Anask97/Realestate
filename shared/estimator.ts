import type { Condition, EstimateAdjustment, EstimateResult } from './types';

/**
 * Rent estimator ("What is the fair rent?").
 *
 * estimate = RentBaseline[town][rooms] × (1 + sum of adjustments)
 * then, if there are ≥ 3 active comparable listings, blended 50/50 with their median,
 * and shown as a ±7% range.
 *
 * All coefficients live here so they can be tuned in one place.
 */
export const ADJUSTMENTS = {
  mamad: 0.08,
  parking: 0.03,
  furnished: 0.07,
  renovated: 0.06,
  needsWork: -0.08,
  /** Applied only when the flat is on floor ≥ ELEVATOR_MIN_FLOOR and the building has an elevator. */
  elevatorHighFloor: 0.02,
  /** The spec defines no adjustment for these two; kept at 0 so they are easy to switch on later. */
  newBuild: 0,
  balcony: 0,
} as const;

export const ELEVATOR_MIN_FLOOR = 3;
export const TYPICAL_SQM: Record<number, number> = { 2: 55, 3: 75, 4: 95, 5: 120 };
export const SIZE_PCT_PER_SQM = 0.005;
export const SIZE_CAP = 0.1;
export const RANGE_PCT = 0.07;
export const MIN_COMPARABLES = 3;
/** A listing priced more than this far below the estimate is flagged for the admin. */
export const LOW_PRICE_THRESHOLD = 0.35;

export interface EstimateInput {
  town: string;
  rooms: number;
  sqm: number | null;
  condition: Condition;
  floor: number | null;
  elevator: boolean;
  mamad: boolean;
  parking: boolean;
  furnished: boolean;
  balcony: boolean;
}

export interface BaselineLookup {
  monthlyRent: number | null;
  source: string;
  updatedAt: string | null;
}

/** Baselines exist for whole room counts 2–5; half rooms use the room count below (3.5 → 3). */
export function baselineRooms(rooms: number): number | null {
  const r = Math.floor(rooms);
  return r >= 2 && r <= 5 ? r : null;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const round10 = (n: number) => Math.round(n / 10) * 10;

export function estimateRent(
  input: EstimateInput,
  baseline: BaselineLookup | null | undefined,
  comparablePrices: number[] = [],
): EstimateResult {
  const rooms = baselineRooms(input.rooms);
  if (!input.town || rooms === null) return { ok: false, reason: 'bad_input' };
  if (!baseline || !baseline.monthlyRent || baseline.monthlyRent <= 0) return { ok: false, reason: 'no_baseline' };

  const adjustments: EstimateAdjustment[] = [];
  const add = (key: string, pct: number) => {
    if (pct !== 0) adjustments.push({ key, pct });
  };

  if (input.mamad) add('mamad', ADJUSTMENTS.mamad);
  if (input.parking) add('parking', ADJUSTMENTS.parking);
  if (input.furnished) add('furnished', ADJUSTMENTS.furnished);
  if (input.balcony) add('balcony', ADJUSTMENTS.balcony);
  if (input.condition === 'renovated') add('renovated', ADJUSTMENTS.renovated);
  if (input.condition === 'needs_work') add('needs_work', ADJUSTMENTS.needsWork);
  if (input.condition === 'new') add('new', ADJUSTMENTS.newBuild);
  if (input.elevator && input.floor !== null && input.floor >= ELEVATOR_MIN_FLOOR) {
    add('elevator', ADJUSTMENTS.elevatorHighFloor);
  }
  if (input.sqm && input.sqm > 0) {
    const diff = input.sqm - TYPICAL_SQM[rooms];
    const pct = Math.max(-SIZE_CAP, Math.min(SIZE_CAP, diff * SIZE_PCT_PER_SQM));
    add('size', Math.round(pct * 1000) / 1000);
  }

  const totalAdjustmentPct = adjustments.reduce((sum, a) => sum + a.pct, 0);
  const modelled = baseline.monthlyRent * (1 + totalAdjustmentPct);

  const usable = comparablePrices.filter((p) => Number.isFinite(p) && p > 0);
  const comparablesMedian = usable.length >= MIN_COMPARABLES ? median(usable) : null;
  const mid = comparablesMedian !== null ? (modelled + comparablesMedian) / 2 : modelled;

  return {
    ok: true,
    low: round10(mid * (1 - RANGE_PCT)),
    high: round10(mid * (1 + RANGE_PCT)),
    mid: round10(mid),
    base: baseline.monthlyRent,
    baselineSource: baseline.source,
    baselineUpdatedAt: baseline.updatedAt,
    adjustments,
    totalAdjustmentPct: Math.round(totalAdjustmentPct * 1000) / 1000,
    comparablesUsed: comparablesMedian !== null ? usable.length : 0,
    comparablesMedian,
  };
}

/** True when an asking rent is more than 35% below the estimate — a common scam signal. */
export function isSuspiciouslyLow(price: number | null, estimate: EstimateResult | null | undefined): boolean {
  if (!price || !estimate || !estimate.ok) return false;
  return price < estimate.mid * (1 - LOW_PRICE_THRESHOLD);
}
