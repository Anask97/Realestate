export type Lang = 'ar' | 'he';
export type Bi = { ar: string; he: string };

export type ListingType = 'rent' | 'sale';
export type ListingStatus = 'pending' | 'active' | 'rejected' | 'archived';
export type MortgageCheck = 'not_checked' | 'eligible' | 'needs_regularization';
export type Condition = 'new' | 'renovated' | 'regular' | 'needs_work';

export interface ListingFields {
  type: ListingType;
  town: string | null;
  price: number | null;
  rooms: number | null;
  sqm: number | null;
  floor: number | null;
  mamad: boolean;
  parking: boolean;
  elevator: boolean;
  furnished: boolean;
  balcony: boolean;
  condition: Condition;
  /** ISO date (YYYY-MM-DD), the literal "immediate", or null when unknown. */
  entryDate: string | null;
}

export interface ListingDraft extends ListingFields {
  titleAr: string;
  titleHe: string;
  descAr: string;
  descHe: string;
  /** Which engine wrote the draft: Claude, or the built-in rule-based writer when no API key is set. */
  engine: 'claude' | 'basic';
  /** Discriminatory wording that was found in the user's text and removed from the ad. */
  removedPhrases: string[];
  /** Required fields the AI could not find. */
  missing: Array<'price' | 'town' | 'rooms'>;
}

export interface EstimateAdjustment {
  key: string;
  pct: number;
}

export type EstimateResult =
  | {
      ok: true;
      low: number;
      high: number;
      mid: number;
      base: number;
      baselineSource: string;
      baselineUpdatedAt: string | null;
      adjustments: EstimateAdjustment[];
      totalAdjustmentPct: number;
      comparablesUsed: number;
      comparablesMedian: number | null;
    }
  | { ok: false; reason: 'no_baseline' | 'bad_input' };

export interface Listing extends ListingFields {
  id: string;
  status: ListingStatus;
  titleAr: string;
  titleHe: string;
  descAr: string;
  descHe: string;
  photos: Array<{ url: string; thumb: string }>;
  verifiedByLawyer: boolean;
  mortgageCheck: MortgageCheck;
  demo: boolean;
  createdAt: string;
  /** Digits-only international number for wa.me, or null when the platform number should be used. */
  contactWhatsapp: string | null;
  estimate?: EstimateResult | null;
  isOwner?: boolean;
}

export interface AdminListing extends Listing {
  ownerPhone: string | null;
  rawText: string;
  source: string;
  rejectReason: string;
  flags: {
    discrimination: string[];
    duplicateOf: string[];
    lowPrice: boolean;
  };
}

export type LeadRole = 'landlord' | 'tenant' | 'buyer' | 'agent' | 'developer';
export type LeadStatus = 'new' | 'contacted' | 'won' | 'lost';

export interface Lead {
  id: string;
  name: string;
  phone: string;
  role: LeadRole | '';
  town: string;
  note: string;
  source: string;
  channel: string;
  status: LeadStatus;
  extra: Record<string, string>;
  lang: Lang;
  createdAt: string;
}

export interface PriceItem {
  id: string;
  name: Bi;
  note: Bi;
  /** Price in ₪; null for "contact us"; 0 for free. */
  price: number | null;
  per: 'once' | 'month';
}

export interface RentBaselineRow {
  town: string;
  rooms: number;
  monthlyRent: number | null;
  source: string;
  updatedAt: string | null;
}

export interface PublicConfig {
  brand: Bi;
  whatsappNumber: string;
  prices: PriceItem[];
  otpDemo: boolean;
  aiEngine: 'claude' | 'basic';
}

export type PassportStatus = 'draft' | 'submitted' | 'verified' | 'rejected';
export const INCOME_RANGES = ['lt6', '6to9', '9to13', '13to18', 'gt18'] as const;
export type IncomeRange = (typeof INCOME_RANGES)[number];

export interface TenantProfile {
  id: string;
  name: string;
  idLast4: string;
  job: string;
  incomeRange: IncomeRange | '';
  familySize: number | null;
  references: Array<{ name: string; phone: string; relation: string }>;
  documents: Array<{ id: string; name: string; size: number }>;
  status: PassportStatus;
  shareToken: string | null;
  reviewNote: string;
  reviewedAt: string | null;
}

/** What a verified passport exposes publicly. No documents, no phone numbers, no full ID. */
export interface PublicPassport {
  name: string;
  idLast4: string;
  job: string;
  incomeRange: IncomeRange | '';
  familySize: number | null;
  referencesCount: number;
  verifiedAt: string;
}

export interface Payment {
  id: string;
  scheduleId: string;
  period: string; // YYYY-MM
  amount: number;
  dueDate: string; // YYYY-MM-DD
  status: 'unpaid' | 'paid';
  paidAt: string | null;
  method: string;
  receiptNo: string | null;
  reminderSentAt: string | null;
}

export interface ReminderSchedule {
  id: string;
  tenantName: string;
  tenantPhone: string;
  tenantEmail: string;
  propertyLabel: string;
  rentAmount: number;
  dueDay: number;
  lang: Lang;
  active: boolean;
  startPeriod: string;
  payments: Payment[];
}

export interface Report {
  id: string;
  listingId: string;
  listingTitle: string;
  reason: string;
  details: string;
  reporterPhone: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
}
