/**
 * Persistence contract for TenderShred.
 *
 * One interface, two drivers:
 *   - `pg`, PostgreSQL, used whenever `DATABASE_URL` is set.
 *   - `json`, an embedded JSON-file store, used otherwise.
 *
 * Every read and write in the app goes through this interface so the rest of
 * the code never knows (or cares) which driver is live.
 */

import type {
  ComplianceFact,
  ComplianceFactInput,
  FactEvidenceFile,
  FactType,
} from "~/lib/compliance/types";
import type {
  Actor,
  Category,
  EvaluationCriterion,
  ExtractionReason,
  Obligation,
  Polarity,
  RequirementType,
  ResponseType,
  ReviewStatus,
  TriggerKeyword,
} from "~/lib/parser/types";
import type { StoredPlan } from "~/lib/plans";
import type { Correction, NewCorrection } from "~/lib/review/types";

export type { Correction, NewCorrection };

export type DriverName = "postgres" | "json";

export interface User {
  id: string;
  email: string;
  /** scrypt hash, never leaves the server. */
  passwordHash: string;
  createdAt: string;
}

export interface Session {
  /** Random opaque token; also the signed value inside the cookie. */
  token: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

export interface Project {
  id: string;
  userId: string;
  name: string;
  /** Raw tender text the matrix was built from (may be empty). */
  sourceText: string;
  /**
   * The parser version this project's matrix was built with, or null when it
   * was saved before versioning existed. A project whose stamp is behind the
   * current version is re-derived from `sourceText` when it is next opened.
   */
  parserVersion: number | null;
  /**
   * When the project was archived, or null while it is active. An archived
   * project does not count against the plan's active tender limit; reopening
   * takes a slot again. Deleted projects are gone from the store entirely.
   */
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredRequirement {
  id: string;
  projectId: string;
  /** 1-based position inside the project, in document order. */
  ordinal: number;
  /** Display id: REQ-001, REQ-002, … */
  ref: string;
  quote: string;
  category: Category;
  obligation: Obligation;
  wordLimit: number | null;
  deadlineRaw: string | null;
  deadlineIso: string | null;
  /** 1-based line in the source text. */
  line: number;
  /** 1-based page in the uploaded document, or null when it had no pages. */
  page: number | null;
  /** Nearest heading above the quote, or null when the text had none. */
  section: string | null;
  /**
   * The numbering that heading carries ("2.3"), or null. Optional because rows
   * saved before section numbering existed have none.
   */
  sectionNumber?: string | null;
  /** True when a potential-dealbreaker rule fired on this row's own quote. */
  potentialDealbreaker?: boolean;
  /** Which phrase fired, e.g. `Certification or standard: "ISO 27001"`. */
  potentialDealbreakerReason?: string | null;
  /**
   * Requirement typing. Optional because rows saved before typing existed
   * carry none of these; a re-derive fills them in.
   */
  requirementType?: RequirementType;
  actor?: Actor;
  polarity?: Polarity;
  responseType?: ResponseType;
  /** Human review state; "unreviewed" until someone accepts or rejects the row. */
  reviewStatus?: ReviewStatus;
  extractionReason?: ExtractionReason | null;
  evaluationCriteria?: EvaluationCriterion[];
  /** Trigger phrases with character offsets into `quote`; the text is untouched. */
  triggers?: TriggerKeyword[];
  markers: string[];
}

/**
 * A matrix row about to be written.
 *
 * `id` is optional but kept when supplied: re-deriving a saved matrix must keep
 * row identity, because anything the user attached to a row, their compliance
 * answer, notes, status, is keyed on it, and a re-derive is not allowed to
 * lose it.
 */
export type RequirementWrite = Omit<StoredRequirement, "id" | "projectId"> & { id?: string };

export const EVIDENCE_TYPES = ["case-study", "certification", "policy", "other"] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

/** A reusable proof point in the user's evidence library. */
export interface Evidence {
  id: string;
  userId: string;
  title: string;
  type: EvidenceType;
  body: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

/** What a caller supplies when creating or editing an evidence item. */
export interface NewEvidence {
  title: string;
  type: EvidenceType;
  body: string;
  tags: string[];
}

/** What a caller supplies when creating a project. */
export interface NewProject {
  name: string;
  sourceText?: string;
}

/** What a caller supplies when creating a user. */
export interface NewUser {
  email: string;
  passwordHash: string;
}

/**
 * One expiring read-only link to a saved project's matrix.
 *
 * The token is the whole credential: whoever holds it sees that one project,
 * read-only, until `expiresAt`. Revoking deletes the row, so a revoked token is
 * indistinguishable from one that never existed.
 */
export interface ShareLink {
  id: string;
  projectId: string;
  /** The owning account, the same value the other tables call `userId`. */
  accountId: string;
  /** 32 random bytes, base64url. Never sequential, never reused. */
  token: string;
  createdAt: string;
  expiresAt: string;
}

/** What a caller supplies when minting a share link. */
export interface NewShareLink {
  projectId: string;
  accountId: string;
  token: string;
  expiresAt: string;
}

/** Billing state for one account, written only by the Paddle webhook. */
export interface BillingState {
  userId: string;
  /** The paid plan on the billing row; "none" when there is none. */
  plan: StoredPlan;
  /** Paddle's status word: active, trialing, past_due, paused, canceled, none. */
  status: string;
  /** True when the account's subscription is active. */
  active: boolean;
  subscriptionId: string | null;
  customerId: string | null;
  priceId: string | null;
  /** End of the paid period, ISO 8601, when Paddle reports one. */
  currentPeriodEnd: string | null;
  updatedAt: string;
}

/**
 * One one-time credit purchase, recorded so the same Paddle payment can never
 * be granted twice (Paddle retries a delivery, and a transaction can be
 * reported more than once with different event ids).
 */
export interface CreditGrant {
  /** Paddle transaction id, the idempotency key. */
  transactionId: string;
  /** Credits to add: the line-item quantity the buyer paid for. */
  quantity: number;
  /** The Paddle price the payment was for, kept for the record. */
  priceId: string | null;
}

export interface CreditGrantResult {
  /** False when this transaction had already been granted. */
  granted: boolean;
  quantity: number;
  /** The account's balance after the call. */
  balance: number;
}

export interface CreditSpendResult {
  /** False when the account had fewer credits than asked for. */
  ok: boolean;
  balance: number;
}

/**
 * One first-party analytics event. `props` holds only the short enum values
 * and integers the analytics allowlist permits; it never holds document text,
 * quotes, filenames, evidence, hashes, emails, card data or IP addresses.
 */
export interface AnalyticsEvent {
  id: string;
  name: string;
  createdAt: string;
  /** First-party random id from the browser's local storage, or null. */
  anonId: string | null;
  /** The signed-in account, set server-side from the session, or null. */
  userId: string | null;
  props: Record<string, string | number> | null;
}

/** What a caller supplies when recording an analytics event. */
export interface NewAnalyticsEvent {
  name: string;
  anonId?: string | null;
  userId?: string | null;
  props?: Record<string, string | number> | null;
  /** Defaults to now. Only tests backdate an event to exercise retention. */
  createdAt?: string;
}

/** What a webhook delivery writes. Omitted fields keep their stored value. */
export interface BillingUpdate {
  plan: StoredPlan;
  status: string;
  active: boolean;
  subscriptionId?: string | null;
  customerId?: string | null;
  priceId?: string | null;
  currentPeriodEnd?: string | null;
}

export interface Store {
  readonly driver: DriverName;
  /** Create tables / files. Safe to call repeatedly. */
  init(): Promise<void>;

  users: {
    create(input: NewUser): Promise<User>;
    findByEmail(email: string): Promise<User | null>;
    findById(id: string): Promise<User | null>;
    /** Every account, oldest first. Used for the owner dashboard's plan mix. */
    listAll(): Promise<User[]>;
  };

  sessions: {
    create(userId: string, ttlMs: number): Promise<Session>;
    find(token: string): Promise<Session | null>;
    remove(token: string): Promise<void>;
    removeForUser(userId: string): Promise<void>;
    removeExpired(): Promise<void>;
  };

  projects: {
    /** Newest first, archived ones included. Always scoped to the owner. */
    listByUser(userId: string): Promise<Project[]>;
    create(userId: string, input: NewProject): Promise<Project>;
    /** Returns null when the project does not exist *or* belongs to someone else. */
    find(id: string, userId: string): Promise<Project | null>;
    rename(id: string, userId: string, name: string): Promise<Project | null>;
    /**
     * Archive a project: it stops counting against the active tender limit.
     * Returns null when it does not exist, is not the caller's, or was archived.
     */
    archive(id: string, userId: string): Promise<Project | null>;
    /**
     * Reopen an archived project. Returns null when it does not exist, is not
     * the caller's, or was not archived. The active limit is the caller's to
     * check before reopening.
     */
    reopen(id: string, userId: string): Promise<Project | null>;
    /** Active projects (not archived, not deleted) belonging to the account. */
    countActive(userId: string): Promise<number>;
    /** Stamp the parser version the project's matrix was built with. */
    setParserVersion(id: string, userId: string, version: number): Promise<Project | null>;
    /** Replaces the stored tender text and its requirement rows together. */
    setSourceText(
      id: string,
      userId: string,
      sourceText: string,
    ): Promise<Project | null>;
    remove(id: string, userId: string): Promise<boolean>;
  };

  requirements: {
    listByProject(projectId: string): Promise<StoredRequirement[]>;
    /**
     * Delete-then-insert in one transaction; returns the rows written. A row
     * that carries an `id` keeps it, so re-deriving a matrix preserves row
     * identity; rows without one get a fresh id.
     */
    replaceForProject(projectId: string, rows: RequirementWrite[]): Promise<StoredRequirement[]>;
  };

  /**
   * Review corrections: one record per (project, row), stored alongside the
   * parsed rows so the verbatim quote and source location are never overwritten.
   * Deleting a project deletes its corrections.
   */
  corrections: {
    /** Every correction on a project, oldest first. */
    listByProject(projectId: string): Promise<Correction[]>;
    /** Insert or replace the correction for one row; returns the stored record. */
    upsert(projectId: string, input: NewCorrection): Promise<Correction>;
    /** Delete one row's correction. False when the row had none. */
    remove(projectId: string, requirementId: string): Promise<boolean>;
    /** Delete every correction on a project, e.g. when new tender text replaces the matrix. */
    removeForProject(projectId: string): Promise<void>;
  };

  /** Expiring read-only links. Deleting a project deletes its links. */
  shareLinks: {
    create(input: NewShareLink): Promise<ShareLink>;
    /** Raw lookup, expiry is decided by the caller, on the server, per request. */
    findByToken(token: string): Promise<ShareLink | null>;
    /** Newest first, scoped to the owning account. */
    listByProject(projectId: string, accountId: string): Promise<ShareLink[]>;
    /** Revoke: the row is deleted, never flagged. False when it is not yours. */
    remove(id: string, accountId: string): Promise<boolean>;
    /** Delete every link whose expiry is at or before `before`. */
    removeExpired(before: Date): Promise<void>;
  };

  billing: {
    /** Plan state for one account, or null when it has never paid. */
    find(userId: string): Promise<BillingState | null>;
    /** Plan state found by Paddle subscription id (for events without custom data). */
    findBySubscription(subscriptionId: string): Promise<BillingState | null>;
    /** Insert or merge, always scoped to the account. */
    upsert(userId: string, update: BillingUpdate): Promise<BillingState>;
    /** True the first time an event id is seen, false on a Paddle retry. */
    claimEvent(eventId: string): Promise<boolean>;
  };

  /**
   * The tender-credit ledger: one credit buys one tender shred. Credits are
   * bought with the one-time $49 pack and never expire, so nothing here carries
   * an expiry date. `userId` is the account id.
   */
  credits: {
    /** Credits on the account; 0 for an account that has never bought any. */
    balance(userId: string): Promise<number>;
    /**
     * Credits ever granted to the account (paid quantities, spent or not). A
     * Single Tender Pack still counts after its credit has been spent.
     */
    totalGranted(userId: string): Promise<number>;
    /** Add credits for a paid transaction. Idempotent per transaction id. */
    grant(userId: string, grant: CreditGrant): Promise<CreditGrantResult>;
    /** Take credits atomically; refuses (`ok: false`) when the account is short. */
    spend(userId: string, count?: number): Promise<CreditSpendResult>;
  };

  evidence: {
    /** Newest first. Always scoped to the owner. */
    listByUser(userId: string): Promise<Evidence[]>;
    /** Null when the item does not exist *or* belongs to someone else. */
    find(id: string, userId: string): Promise<Evidence | null>;
    create(userId: string, input: NewEvidence): Promise<Evidence>;
    update(id: string, userId: string, input: NewEvidence): Promise<Evidence | null>;
    remove(id: string, userId: string): Promise<boolean>;
  };

  /**
   * First-party usage events, kept 90 days. Aggregate counts only; no document
   * content or personal data is ever written here.
   */
  analytics: {
    record(input: NewAnalyticsEvent): Promise<AnalyticsEvent>;
    /** Events created at or after `since`, oldest first. */
    listSince(since: Date): Promise<AnalyticsEvent[]>;
    /** Delete events older than `days` days. Returns how many were deleted. */
    purgeOlderThan(days: number): Promise<number>;
  };

  /**
   * The compliance profile: one fact per (account, type).
   * `accountId` is the account id, the same value the other tables call `userId`.
   */
  compliance: {
    /** Every fact the account has recorded, in catalogue order. */
    listByAccount(accountId: string): Promise<ComplianceFact[]>;
    /** Null when the account has recorded nothing for this type. */
    find(accountId: string, type: FactType): Promise<ComplianceFact | null>;
    /** Insert or replace. Omitted optional fields are cleared. */
    upsert(
      accountId: string,
      type: FactType,
      input: ComplianceFactInput,
    ): Promise<ComplianceFact>;
    /**
     * Set or clear the uploaded document on a fact without touching its other
     * fields. Null clears it. Null when the account has no fact of this type.
     */
    setEvidence(
      accountId: string,
      type: FactType,
      file: FactEvidenceFile | null,
    ): Promise<ComplianceFact | null>;
    remove(accountId: string, type: FactType): Promise<boolean>;
  };
}
