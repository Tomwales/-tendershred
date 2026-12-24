/**
 * Types for the compliance profile and its verdict engine.
 *
 * Pure TypeScript: no I/O, no network, no model. Every verdict is a function of
 * (requirement, facts, today) and nothing else.
 */

/** The fixed catalogue of fact types. Never free text, matching must be testable. */
export const FACT_TYPES = [
  "insurance.professional_indemnity",
  "insurance.public_liability",
  "insurance.employers_liability",
  "insurance.cyber",
  "cert.iso_27001",
  "cert.iso_9001",
  "cert.iso_14001",
  "cert.cyber_essentials",
  "cert.soc2",
  "policy.gdpr",
  "policy.information_security",
  "policy.health_safety",
  "policy.environmental",
  "policy.anti_bribery",
  "policy.equality",
  "policy.modern_slavery",
  "policy.business_continuity",
  "policy.safeguarding",
  "reg.companies_house",
  "reg.vat",
  "reg.duns",
  "reg.ico",
  "fin.turnover",
  "fin.years_trading",
  "fin.audited_accounts",
  "refs.references",
  "refs.case_studies",
  "refs.public_sector",
] as const;

export type FactType = (typeof FACT_TYPES)[number];

/** The five groups the profile page (phase 2) lays the catalogue out in. */
export const FACT_GROUPS = [
  "Insurance",
  "Certifications",
  "Policies",
  "Registrations",
  "Financial",
  "References",
] as const;

export type FactGroup = (typeof FACT_GROUPS)[number];

/**
 * One fact the account holder recorded about their own company.
 * There is one fact per (accountId, type). `accountId` is the account (user) id.
 */
export interface ComplianceFact {
  id: string;
  accountId: string;
  type: FactType;
  /** false = the company explicitly does not hold it. */
  held: boolean;
  /** Free text: "£5m", "Certificate 12345", "2.4m". */
  value?: string;
  /** Issuer, certificate number, policy number. */
  reference?: string;
  /** ISO date (YYYY-MM-DD). */
  issuedAt?: string;
  /** ISO date (YYYY-MM-DD); absent = no expiry date on file. */
  expiresAt?: string;
  /** true = the holder declared this never expires. */
  noExpiry?: boolean;
  /** Typed evidence file name, the fallback when no document is uploaded. */
  evidenceName?: string;
  /** Storage key of the uploaded document (`${accountId}/${uuid}`), never a URL. */
  evidenceKey?: string;
  /** The uploaded document's own name, for the row's link label. */
  evidenceFileName?: string;
  /** MIME type of the uploaded document: application/pdf, image/jpeg, image/png. */
  evidenceContentType?: string;
  /** Size in bytes of the uploaded document. */
  evidenceSize?: number;
  updatedAt: string;
}

/** What a caller supplies when saving a fact. Omitted optional fields are cleared. */
export interface ComplianceFactInput {
  held: boolean;
  value?: string;
  reference?: string;
  issuedAt?: string;
  expiresAt?: string;
  /** true = the holder declared this never expires; the save is refused without this or a date. */
  noExpiry?: boolean;
  evidenceName?: string;
  evidenceKey?: string;
  evidenceFileName?: string;
  evidenceContentType?: string;
  evidenceSize?: number;
}

/** The uploaded document attached to one fact. `key` is a storage key, not a URL. */
export interface FactEvidenceFile {
  key: string;
  fileName: string;
  contentType: string;
  size: number;
}

export const VERDICTS = [
  "met",
  "expiring_soon",
  "expired",
  "not_met",
  "needs_answer",
] as const;

export type Verdict = (typeof VERDICTS)[number];

/** The minimum a requirement must expose for a verdict. */
export interface RequirementLike {
  /** Verbatim quote from the tender, the only text the matcher reads. */
  quote: string;
  /** Display id (REQ-001), used in nothing but the caller's own bookkeeping. */
  ref?: string;
}

export interface VerdictResult {
  verdict: Verdict;
  factType?: FactType;
  factId?: string;
  /** One plain sentence, shown to the user as-is. */
  reason: string;
  /** The threshold parsed out of the requirement, e.g. "£5m". */
  amountRequired?: string;
  /** The fact's own value, e.g. "£4.2m". */
  amountHeld?: string;
}

/** Money as integer minor units (pence / cents). */
export type Currency = "GBP" | "EUR" | "USD";

export interface MoneyAmount {
  /** Minor units: £5m is 500_000_000. */
  minorUnits: number;
  /** Null when the text named no currency at all ("5000000"). */
  currency: Currency | null;
  /** The matched text, trimmed, e.g. "£2.4 million". */
  raw: string;
}
