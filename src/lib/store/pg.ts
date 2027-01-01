/**
 * PostgreSQL driver, used whenever DATABASE_URL is set.
 *
 * `pg` is imported lazily so the module can be bundled for the browser-safe
 * side of the app and so a deployment without DATABASE_URL never loads it.
 */

import { randomUUID } from "node:crypto";

import type { Pool, PoolClient, QueryResultRow } from "pg";

import { FACT_TYPES } from "~/lib/compliance/types";
import { normaliseStoredPlan } from "~/lib/plans";
import type { TriggerKeyword } from "~/lib/parser/types";
import type {
  ComplianceFact,
  ComplianceFactInput,
  FactEvidenceFile,
  FactType,
} from "~/lib/compliance/types";

import type {
  AnalyticsEvent,
  BillingState,
  BillingUpdate,
  Correction,
  CreditGrant,
  CreditGrantResult,
  CreditSpendResult,
  Evidence,
  NewAnalyticsEvent,
  NewCorrection,
  NewEvidence,
  NewProject,
  NewShareLink,
  RequirementWrite,
  NewUser,
  Project,
  Session,
  ShareLink,
  Store,
  StoredRequirement,
  User,
} from "./types";
import type { CorrectionRowInput } from "~/lib/review/types";
import type { EvaluationCriterion, ExtractionReason } from "~/lib/parser/types";

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  created_at: Date;
}

interface SessionRow {
  token: string;
  user_id: string;
  created_at: Date;
  expires_at: Date;
}

interface ProjectRow {
  id: string;
  user_id: string;
  name: string;
  source_text: string;
  parser_version: number | null;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface RequirementRow {
  id: string;
  project_id: string;
  ordinal: number;
  ref: string;
  quote: string;
  category: string;
  obligation: string;
  word_limit: number | null;
  deadline_raw: string | null;
  deadline_iso: string | null;
  line: number;
  page: number | null;
  section: string | null;
  section_number: string | null;
  is_dealbreaker: boolean | null;
  dealbreaker_reason: string | null;
  requirement_type: string | null;
  actor: string | null;
  polarity: string | null;
  response_type: string | null;
  review_status: string | null;
  extraction_reason: ExtractionReason | null;
  evaluation_criteria: EvaluationCriterion[] | null;
  triggers: TriggerKeyword[] | null;
  markers: string[];
}

interface CorrectionRow {
  id: string;
  project_id: string;
  requirement_id: string;
  action: string;
  review_status: string;
  category: string | null;
  obligation: string | null;
  requirement_type: string | null;
  actor: string | null;
  response_type: string | null;
  potential_dealbreaker: boolean | null;
  note: string | null;
  added_row: CorrectionRowInput | null;
  merged_from: string[] | null;
  created_at: Date;
  updated_at: Date;
}

interface BillingRow {
  user_id: string;
  plan: string;
  status: string;
  active: boolean;
  subscription_id: string | null;
  customer_id: string | null;
  price_id: string | null;
  current_period_end: Date | null;
  updated_at: Date;
}

interface ComplianceRow {
  id: string;
  account_id: string;
  type: string;
  held: boolean;
  value: string | null;
  reference: string | null;
  issued_at: string | null;
  expires_at: string | null;
  no_expiry: boolean | null;
  evidence_name: string | null;
  evidence_key: string | null;
  evidence_file_name: string | null;
  evidence_content_type: string | null;
  evidence_size: number | null;
  updated_at: Date;
}

interface ShareLinkRow {
  id: string;
  project_id: string;
  account_id: string;
  token: string;
  created_at: Date;
  expires_at: Date;
}

interface EvidenceRow {
  id: string;
  user_id: string;
  title: string;
  type: string;
  body: string;
  tags: string[];
  created_at: Date;
  updated_at: Date;
}

interface AnalyticsRow {
  id: string;
  name: string;
  created_at: Date;
  anon_id: string | null;
  user_id: string | null;
  props: Record<string, string | number> | null;
}

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS bidpilot_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS bidpilot_sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES bidpilot_users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS bidpilot_projects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES bidpilot_users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  source_text TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS bidpilot_requirements (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES bidpilot_projects(id) ON DELETE CASCADE,
  ordinal INTEGER NOT NULL,
  ref TEXT NOT NULL,
  quote TEXT NOT NULL,
  category TEXT NOT NULL,
  obligation TEXT NOT NULL,
  word_limit INTEGER,
  deadline_raw TEXT,
  deadline_iso TEXT,
  line INTEGER NOT NULL,
  page INTEGER,
  section TEXT,
  section_number TEXT,
  is_dealbreaker BOOLEAN NOT NULL DEFAULT false,
  dealbreaker_reason TEXT,
  triggers JSONB NOT NULL DEFAULT '[]'::jsonb,
  markers JSONB NOT NULL DEFAULT '[]'::jsonb
);
CREATE TABLE IF NOT EXISTS bidpilot_evidence (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES bidpilot_users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  type TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS bidpilot_compliance_facts (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES bidpilot_users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  held BOOLEAN NOT NULL DEFAULT true,
  value TEXT,
  reference TEXT,
  -- Plain ISO dates (YYYY-MM-DD), not DATE: a DATE column comes back as a
  -- JS Date and can shift a day across timezones. The engine compares strings.
  issued_at TEXT,
  expires_at TEXT,
  -- true = the holder declared the fact never expires. An expiry needs a date or
  -- this flag; the save handler refuses a fact with neither.
  no_expiry BOOLEAN NOT NULL DEFAULT false,
  -- Typed file name: the fallback shown when no document is uploaded.
  evidence_name TEXT,
  -- The uploaded document's storage key (account id / uuid), never a URL:
  -- links expire, so the server mints a fresh one each time it is needed.
  evidence_key TEXT,
  evidence_file_name TEXT,
  evidence_content_type TEXT,
  evidence_size INTEGER,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, type)
);
CREATE TABLE IF NOT EXISTS bidpilot_share_links (
  id TEXT PRIMARY KEY,
  -- Deleting a project deletes its links.
  project_id TEXT NOT NULL REFERENCES bidpilot_projects(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES bidpilot_users(id) ON DELETE CASCADE,
  token TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS bidpilot_billing (
  user_id TEXT PRIMARY KEY REFERENCES bidpilot_users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT 'none',
  status TEXT NOT NULL DEFAULT 'none',
  active BOOLEAN NOT NULL DEFAULT false,
  subscription_id TEXT,
  customer_id TEXT,
  price_id TEXT,
  current_period_end TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS bidpilot_billing_events (
  event_id TEXT PRIMARY KEY,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS bidpilot_share_links_token_idx
  ON bidpilot_share_links(token);
CREATE INDEX IF NOT EXISTS bidpilot_share_links_project_idx
  ON bidpilot_share_links(project_id);
CREATE UNIQUE INDEX IF NOT EXISTS bidpilot_billing_subscription_idx
  ON bidpilot_billing(subscription_id) WHERE subscription_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS bidpilot_projects_user_idx ON bidpilot_projects(user_id);
CREATE INDEX IF NOT EXISTS bidpilot_sessions_user_idx ON bidpilot_sessions(user_id);
CREATE INDEX IF NOT EXISTS bidpilot_requirements_project_idx ON bidpilot_requirements(project_id);
CREATE INDEX IF NOT EXISTS bidpilot_evidence_user_idx ON bidpilot_evidence(user_id);
-- Provenance columns added after the first release: existing databases get them
-- on the next boot, and rows written before them keep NULL.
ALTER TABLE bidpilot_requirements ADD COLUMN IF NOT EXISTS page INTEGER;
ALTER TABLE bidpilot_requirements ADD COLUMN IF NOT EXISTS section TEXT;
-- Dealbreaker and trigger-keyword columns: same rule, older rows keep NULL.
ALTER TABLE bidpilot_requirements ADD COLUMN IF NOT EXISTS section_number TEXT;
ALTER TABLE bidpilot_requirements ADD COLUMN IF NOT EXISTS is_dealbreaker BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE bidpilot_requirements ADD COLUMN IF NOT EXISTS dealbreaker_reason TEXT;
ALTER TABLE bidpilot_requirements ADD COLUMN IF NOT EXISTS triggers JSONB NOT NULL DEFAULT '[]'::jsonb;
-- Requirement typing: type, actor, polarity, response type, review state,
-- the reason the rule fired and any evaluation weights stated in the quote.
-- The flag columns keep their original names; the code calls the flag
-- potentialDealbreaker, and the values are the same booleans.
ALTER TABLE bidpilot_requirements ADD COLUMN IF NOT EXISTS requirement_type TEXT;
ALTER TABLE bidpilot_requirements ADD COLUMN IF NOT EXISTS actor TEXT;
ALTER TABLE bidpilot_requirements ADD COLUMN IF NOT EXISTS polarity TEXT;
ALTER TABLE bidpilot_requirements ADD COLUMN IF NOT EXISTS response_type TEXT;
ALTER TABLE bidpilot_requirements ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'unreviewed';
ALTER TABLE bidpilot_requirements ADD COLUMN IF NOT EXISTS extraction_reason JSONB;
ALTER TABLE bidpilot_requirements ADD COLUMN IF NOT EXISTS evaluation_criteria JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE bidpilot_compliance_facts ADD COLUMN IF NOT EXISTS no_expiry BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE bidpilot_compliance_facts ADD COLUMN IF NOT EXISTS evidence_key TEXT;
ALTER TABLE bidpilot_compliance_facts ADD COLUMN IF NOT EXISTS evidence_file_name TEXT;
ALTER TABLE bidpilot_compliance_facts ADD COLUMN IF NOT EXISTS evidence_content_type TEXT;
ALTER TABLE bidpilot_compliance_facts ADD COLUMN IF NOT EXISTS evidence_size INTEGER;
-- Tender credits: a balance on the account (existing accounts start at zero),
-- and one row per paid Paddle transaction so a retried webhook cannot grant
-- the same payment twice.
-- The parser version a project's matrix was built with: NULL for rows written
-- before versioning, so every existing project is re-derived once on open.
ALTER TABLE bidpilot_projects ADD COLUMN IF NOT EXISTS parser_version INTEGER;
-- Archiving: an archived project does not count against the plan's active
-- tender limit. Existing rows stay active (NULL).
ALTER TABLE bidpilot_projects ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
ALTER TABLE bidpilot_users ADD COLUMN IF NOT EXISTS credit_balance INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS bidpilot_credit_grants (
  transaction_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES bidpilot_users(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL,
  price_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Review corrections: one record per (project, row), stored alongside the
-- parsed rows so the verbatim quote and its source location are never overwritten.
CREATE TABLE IF NOT EXISTS bidpilot_corrections (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES bidpilot_projects(id) ON DELETE CASCADE,
  requirement_id TEXT NOT NULL,
  action TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'unreviewed',
  category TEXT,
  obligation TEXT,
  requirement_type TEXT,
  actor TEXT,
  response_type TEXT,
  -- NULL means "as parsed"; true confirmed, false removed.
  potential_dealbreaker BOOLEAN,
  note TEXT,
  -- The row a reviewer introduced (a missed requirement, or half of a split).
  added_row JSONB,
  merged_from JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, requirement_id)
);
CREATE INDEX IF NOT EXISTS bidpilot_corrections_project_idx
  ON bidpilot_corrections(project_id);
-- First-party analytics: anonymous usage events, purged after 90 days. No
-- document content, filenames, emails, hashes, card data or IP addresses.
CREATE TABLE IF NOT EXISTS bidpilot_events (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  anon_id TEXT,
  user_id TEXT,
  props JSONB
);
CREATE INDEX IF NOT EXISTS bidpilot_events_created_idx
  ON bidpilot_events(created_at);
CREATE INDEX IF NOT EXISTS bidpilot_events_name_idx
  ON bidpilot_events(name);
`;

function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function toSession(row: SessionRow): Session {
  return {
    token: row.token,
    userId: row.user_id,
    createdAt: new Date(row.created_at).toISOString(),
    expiresAt: new Date(row.expires_at).toISOString(),
  };
}

function toProject(row: ProjectRow): Project {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    sourceText: row.source_text,
    parserVersion: row.parser_version ?? null,
    archivedAt: row.archived_at ? new Date(row.archived_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function toRequirement(row: RequirementRow): StoredRequirement {
  return {
    id: row.id,
    projectId: row.project_id,
    ordinal: row.ordinal,
    ref: row.ref,
    quote: row.quote,
    category: row.category as StoredRequirement["category"],
    obligation: row.obligation as StoredRequirement["obligation"],
    wordLimit: row.word_limit,
    deadlineRaw: row.deadline_raw,
    deadlineIso: row.deadline_iso,
    line: row.line,
    page: row.page ?? null,
    section: row.section ?? null,
    sectionNumber: row.section_number ?? null,
    potentialDealbreaker: row.is_dealbreaker === true,
    potentialDealbreakerReason: row.dealbreaker_reason ?? null,
    requirementType: (row.requirement_type ?? undefined) as StoredRequirement["requirementType"],
    actor: (row.actor ?? undefined) as StoredRequirement["actor"],
    polarity: (row.polarity ?? undefined) as StoredRequirement["polarity"],
    responseType: (row.response_type ?? undefined) as StoredRequirement["responseType"],
    reviewStatus: (row.review_status ?? "unreviewed") as StoredRequirement["reviewStatus"],
    extractionReason: row.extraction_reason ?? null,
    evaluationCriteria: Array.isArray(row.evaluation_criteria) ? row.evaluation_criteria : [],
    triggers: Array.isArray(row.triggers) ? row.triggers : [],
    markers: Array.isArray(row.markers) ? row.markers : [],
  };
}

function toBilling(row: BillingRow): BillingState {
  return {
    userId: row.user_id,
    // Rows written before the plans module say "team" for the $499
    // subscription: they read back as Bid Pro, so live accounts keep working.
    plan: normaliseStoredPlan(row.plan),
    status: row.status,
    active: row.active,
    subscriptionId: row.subscription_id,
    customerId: row.customer_id,
    priceId: row.price_id,
    currentPeriodEnd: row.current_period_end
      ? new Date(row.current_period_end).toISOString()
      : null,
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function toComplianceFact(row: ComplianceRow): ComplianceFact {
  return {
    id: row.id,
    accountId: row.account_id,
    type: row.type as FactType,
    held: row.held,
    value: row.value ?? undefined,
    reference: row.reference ?? undefined,
    issuedAt: row.issued_at ?? undefined,
    expiresAt: row.expires_at ?? undefined,
    noExpiry: row.no_expiry === true,
    evidenceName: row.evidence_name ?? undefined,
    evidenceKey: row.evidence_key ?? undefined,
    evidenceFileName: row.evidence_file_name ?? undefined,
    evidenceContentType: row.evidence_content_type ?? undefined,
    evidenceSize: row.evidence_size ?? undefined,
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function toShareLink(row: ShareLinkRow): ShareLink {
  return {
    id: row.id,
    projectId: row.project_id,
    accountId: row.account_id,
    token: row.token,
    createdAt: new Date(row.created_at).toISOString(),
    expiresAt: new Date(row.expires_at).toISOString(),
  };
}

function toEvidence(row: EvidenceRow): Evidence {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    type: row.type as Evidence["type"],
    body: row.body,
    tags: Array.isArray(row.tags) ? row.tags : [],
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function toAnalyticsEvent(row: AnalyticsRow): AnalyticsEvent {
  return {
    id: String(row.id),
    name: row.name,
    createdAt: new Date(row.created_at).toISOString(),
    anonId: row.anon_id ?? null,
    userId: row.user_id ?? null,
    props: row.props ?? null,
  };
}

function toCorrection(row: CorrectionRow): Correction {
  return {
    id: row.id,
    projectId: row.project_id,
    requirementId: row.requirement_id,
    action: row.action as Correction["action"],
    reviewStatus: row.review_status as Correction["reviewStatus"],
    category: (row.category ?? null) as Correction["category"],
    obligation: (row.obligation ?? null) as Correction["obligation"],
    requirementType: (row.requirement_type ?? null) as Correction["requirementType"],
    actor: (row.actor ?? null) as Correction["actor"],
    responseType: (row.response_type ?? null) as Correction["responseType"],
    potentialDealbreaker: row.potential_dealbreaker ?? null,
    note: row.note ?? null,
    addedRow: row.added_row ?? null,
    mergedFrom: Array.isArray(row.merged_from) ? row.merged_from : [],
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export class PgStore implements Store {
  readonly driver = "postgres" as const;
  private pool: Pool | null = null;
  private poolPromise: Promise<Pool> | null = null;
  private initialised: Promise<void> | null = null;

  private async getPool(): Promise<Pool> {
    this.poolPromise ??= (async () => {
      const connectionString = process.env.DATABASE_URL;
      if (!connectionString) throw new Error("DATABASE_URL is not set");
      const pg = await import("pg");
      const pool = new pg.Pool({
        connectionString,
        max: 5,
        // Hosted Postgres (Neon, Supabase, RDS) terminates TLS with a chain Node
        // may not have locally; sslmode in the URL still wins where provided.
        ssl: /sslmode=require|sslmode=verify/.test(connectionString)
          ? { rejectUnauthorized: false }
          : undefined,
      });
      this.pool = pool;
      return pool;
    })();
    return this.poolPromise;
  }

  init(): Promise<void> {
    this.initialised ??= (async () => {
      const pool = await this.getPool();
      await pool.query(SCHEMA);
    })();
    return this.initialised;
  }

  /** Exposed so tests and scripts can shut the pool down. */
  async close(): Promise<void> {
    await this.pool?.end();
    this.pool = null;
    this.poolPromise = null;
    this.initialised = null;
  }

  private async query<T extends QueryResultRow>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    await this.init();
    const pool = await this.getPool();
    const result = await pool.query<T>(sql, params);
    return result.rows;
  }

  private async tx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    await this.init();
    const pool = await this.getPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await fn(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  users = {
    create: async (input: NewUser): Promise<User> => {
      const email = input.email.trim().toLowerCase();
      try {
        const rows = await this.query<UserRow>(
          `INSERT INTO bidpilot_users (id, email, password_hash)
           VALUES ($1, $2, $3)
           RETURNING *`,
          [randomUUID(), email, input.passwordHash],
        );
        return toUser(rows[0]);
      } catch (error) {
        if ((error as { code?: string }).code === "23505") throw new Error("EMAIL_TAKEN");
        throw error;
      }
    },

    findByEmail: async (email: string): Promise<User | null> => {
      const rows = await this.query<UserRow>(
        "SELECT * FROM bidpilot_users WHERE email = $1",
        [email.trim().toLowerCase()],
      );
      return rows[0] ? toUser(rows[0]) : null;
    },

    findById: async (id: string): Promise<User | null> => {
      const rows = await this.query<UserRow>("SELECT * FROM bidpilot_users WHERE id = $1", [id]);
      return rows[0] ? toUser(rows[0]) : null;
    },

    listAll: async (): Promise<User[]> => {
      const rows = await this.query<UserRow>(
        "SELECT * FROM bidpilot_users ORDER BY created_at ASC",
      );
      return rows.map(toUser);
    },
  };

  sessions = {
    create: async (userId: string, ttlMs: number): Promise<Session> => {
      const rows = await this.query<SessionRow>(
        `INSERT INTO bidpilot_sessions (token, user_id, expires_at)
         VALUES ($1, $2, now() + ($3::bigint * INTERVAL '1 millisecond'))
         RETURNING *`,
        [randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, ""), userId, ttlMs],
      );
      return toSession(rows[0]);
    },

    find: async (token: string): Promise<Session | null> => {
      const rows = await this.query<SessionRow>(
        "SELECT * FROM bidpilot_sessions WHERE token = $1 AND expires_at > now()",
        [token],
      );
      return rows[0] ? toSession(rows[0]) : null;
    },

    remove: async (token: string): Promise<void> => {
      await this.query("DELETE FROM bidpilot_sessions WHERE token = $1", [token]);
    },

    removeForUser: async (userId: string): Promise<void> => {
      await this.query("DELETE FROM bidpilot_sessions WHERE user_id = $1", [userId]);
    },

    removeExpired: async (): Promise<void> => {
      await this.query("DELETE FROM bidpilot_sessions WHERE expires_at <= now()");
    },
  };

  projects = {
    listByUser: async (userId: string): Promise<Project[]> => {
      const rows = await this.query<ProjectRow>(
        "SELECT * FROM bidpilot_projects WHERE user_id = $1 ORDER BY updated_at DESC",
        [userId],
      );
      return rows.map(toProject);
    },

    create: async (userId: string, input: NewProject): Promise<Project> => {
      const rows = await this.query<ProjectRow>(
        `INSERT INTO bidpilot_projects (id, user_id, name, source_text)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [randomUUID(), userId, input.name.trim(), input.sourceText ?? ""],
      );
      return toProject(rows[0]);
    },

    find: async (id: string, userId: string): Promise<Project | null> => {
      const rows = await this.query<ProjectRow>(
        "SELECT * FROM bidpilot_projects WHERE id = $1 AND user_id = $2",
        [id, userId],
      );
      return rows[0] ? toProject(rows[0]) : null;
    },

    rename: async (id: string, userId: string, name: string): Promise<Project | null> => {
      const rows = await this.query<ProjectRow>(
        `UPDATE bidpilot_projects SET name = $3, updated_at = now()
         WHERE id = $1 AND user_id = $2
         RETURNING *`,
        [id, userId, name.trim()],
      );
      return rows[0] ? toProject(rows[0]) : null;
    },

    archive: async (id: string, userId: string): Promise<Project | null> => {
      const rows = await this.query<ProjectRow>(
        `UPDATE bidpilot_projects SET archived_at = now(), updated_at = now()
         WHERE id = $1 AND user_id = $2 AND archived_at IS NULL
         RETURNING *`,
        [id, userId],
      );
      return rows[0] ? toProject(rows[0]) : null;
    },

    reopen: async (id: string, userId: string): Promise<Project | null> => {
      const rows = await this.query<ProjectRow>(
        `UPDATE bidpilot_projects SET archived_at = NULL, updated_at = now()
         WHERE id = $1 AND user_id = $2 AND archived_at IS NOT NULL
         RETURNING *`,
        [id, userId],
      );
      return rows[0] ? toProject(rows[0]) : null;
    },

    countActive: async (userId: string): Promise<number> => {
      const rows = await this.query<{ count: number }>(
        "SELECT COUNT(*)::int AS count FROM bidpilot_projects WHERE user_id = $1 AND archived_at IS NULL",
        [userId],
      );
      return rows[0]?.count ?? 0;
    },

    setParserVersion: async (
      id: string,
      userId: string,
      version: number,
    ): Promise<Project | null> => {
      const rows = await this.query<ProjectRow>(
        `UPDATE bidpilot_projects SET parser_version = $3
         WHERE id = $1 AND user_id = $2
         RETURNING *`,
        [id, userId, version],
      );
      return rows[0] ? toProject(rows[0]) : null;
    },

    setSourceText: async (
      id: string,
      userId: string,
      sourceText: string,
    ): Promise<Project | null> => {
      const rows = await this.query<ProjectRow>(
        `UPDATE bidpilot_projects SET source_text = $3, updated_at = now()
         WHERE id = $1 AND user_id = $2
         RETURNING *`,
        [id, userId, sourceText],
      );
      return rows[0] ? toProject(rows[0]) : null;
    },

    remove: async (id: string, userId: string): Promise<boolean> => {
      const rows = await this.query<{ id: string }>(
        "DELETE FROM bidpilot_projects WHERE id = $1 AND user_id = $2 RETURNING id",
        [id, userId],
      );
      return rows.length > 0;
    },
  };

  requirements = {
    listByProject: async (projectId: string): Promise<StoredRequirement[]> => {
      const rows = await this.query<RequirementRow>(
        "SELECT * FROM bidpilot_requirements WHERE project_id = $1 ORDER BY ordinal ASC",
        [projectId],
      );
      return rows.map(toRequirement);
    },

    replaceForProject: async (
      projectId: string,
      rows: RequirementWrite[],
    ): Promise<StoredRequirement[]> =>
      this.tx(async (client) => {
        await client.query("DELETE FROM bidpilot_requirements WHERE project_id = $1", [projectId]);
        const written: StoredRequirement[] = [];
        for (const row of rows) {
          const result = await client.query<RequirementRow>(
            `INSERT INTO bidpilot_requirements
               (id, project_id, ordinal, ref, quote, category, obligation,
                word_limit, deadline_raw, deadline_iso, line, page, section,
                section_number, is_dealbreaker, dealbreaker_reason, triggers, markers,
                requirement_type, actor, polarity, response_type, review_status,
                extraction_reason, evaluation_criteria)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
                     $14, $15, $16, $17::jsonb, $18::jsonb,
                     $19, $20, $21, $22, $23, $24::jsonb, $25::jsonb)
             RETURNING *`,
            [
              // A supplied id is kept: re-deriving a matrix must not orphan
              // anything the user attached to a row.
              row.id ?? randomUUID(),
              projectId,
              row.ordinal,
              row.ref,
              row.quote,
              row.category,
              row.obligation,
              row.wordLimit,
              row.deadlineRaw,
              row.deadlineIso,
              row.line,
              row.page ?? null,
              row.section ?? null,
              row.sectionNumber ?? null,
              row.potentialDealbreaker === true,
              row.potentialDealbreakerReason ?? null,
              JSON.stringify(row.triggers ?? []),
              JSON.stringify(row.markers),
              row.requirementType ?? null,
              row.actor ?? null,
              row.polarity ?? null,
              row.responseType ?? null,
              row.reviewStatus ?? "unreviewed",
              row.extractionReason ? JSON.stringify(row.extractionReason) : null,
              JSON.stringify(row.evaluationCriteria ?? []),
            ],
          );
          written.push(toRequirement(result.rows[0]));
        }
        return written;
      }),
  };

  corrections = {
    listByProject: async (projectId: string): Promise<Correction[]> => {
      const rows = await this.query<CorrectionRow>(
        `SELECT * FROM bidpilot_corrections
          WHERE project_id = $1
          ORDER BY created_at ASC, id ASC`,
        [projectId],
      );
      return rows.map(toCorrection);
    },

    upsert: async (projectId: string, input: NewCorrection): Promise<Correction> => {
      const rows = await this.query<CorrectionRow>(
        `INSERT INTO bidpilot_corrections
           (id, project_id, requirement_id, action, review_status, category, obligation,
            requirement_type, actor, response_type, potential_dealbreaker, note,
            added_row, merged_from)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
                 $13::jsonb, $14::jsonb)
         ON CONFLICT (project_id, requirement_id) DO UPDATE SET
           action = EXCLUDED.action,
           review_status = EXCLUDED.review_status,
           category = EXCLUDED.category,
           obligation = EXCLUDED.obligation,
           requirement_type = EXCLUDED.requirement_type,
           actor = EXCLUDED.actor,
           response_type = EXCLUDED.response_type,
           potential_dealbreaker = EXCLUDED.potential_dealbreaker,
           note = EXCLUDED.note,
           added_row = EXCLUDED.added_row,
           merged_from = EXCLUDED.merged_from,
           updated_at = now()
         RETURNING *`,
        [
          randomUUID(),
          projectId,
          input.requirementId,
          input.action,
          input.reviewStatus,
          input.category,
          input.obligation,
          input.requirementType,
          input.actor,
          input.responseType,
          input.potentialDealbreaker,
          input.note,
          input.addedRow === null ? null : JSON.stringify(input.addedRow),
          JSON.stringify(input.mergedFrom),
        ],
      );
      return toCorrection(rows[0]);
    },

    remove: async (projectId: string, requirementId: string): Promise<boolean> => {
      const rows = await this.query<{ id: string }>(
        `DELETE FROM bidpilot_corrections
          WHERE project_id = $1 AND requirement_id = $2
          RETURNING id`,
        [projectId, requirementId],
      );
      return rows.length > 0;
    },

    removeForProject: async (projectId: string): Promise<void> => {
      await this.query("DELETE FROM bidpilot_corrections WHERE project_id = $1", [projectId]);
    },
  };

  shareLinks = {
    create: async (input: NewShareLink): Promise<ShareLink> => {
      const rows = await this.query<ShareLinkRow>(
        `INSERT INTO bidpilot_share_links (id, project_id, account_id, token, expires_at)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [randomUUID(), input.projectId, input.accountId, input.token, input.expiresAt],
      );
      return toShareLink(rows[0]);
    },

    findByToken: async (token: string): Promise<ShareLink | null> => {
      const rows = await this.query<ShareLinkRow>(
        "SELECT * FROM bidpilot_share_links WHERE token = $1",
        [token],
      );
      return rows[0] ? toShareLink(rows[0]) : null;
    },

    listByProject: async (projectId: string, accountId: string): Promise<ShareLink[]> => {
      const rows = await this.query<ShareLinkRow>(
        `SELECT * FROM bidpilot_share_links
          WHERE project_id = $1 AND account_id = $2
          ORDER BY created_at DESC`,
        [projectId, accountId],
      );
      return rows.map(toShareLink);
    },

    remove: async (id: string, accountId: string): Promise<boolean> => {
      const rows = await this.query<{ id: string }>(
        `DELETE FROM bidpilot_share_links WHERE id = $1 AND account_id = $2 RETURNING id`,
        [id, accountId],
      );
      return rows.length > 0;
    },

    removeExpired: async (before: Date): Promise<void> => {
      await this.query("DELETE FROM bidpilot_share_links WHERE expires_at <= $1", [
        before.toISOString(),
      ]);
    },
  };

  billing = {
    find: async (userId: string): Promise<BillingState | null> => {
      const rows = await this.query<BillingRow>("SELECT * FROM bidpilot_billing WHERE user_id = $1", [
        userId,
      ]);
      return rows[0] ? toBilling(rows[0]) : null;
    },

    findBySubscription: async (subscriptionId: string): Promise<BillingState | null> => {
      const rows = await this.query<BillingRow>(
        "SELECT * FROM bidpilot_billing WHERE subscription_id = $1",
        [subscriptionId],
      );
      return rows[0] ? toBilling(rows[0]) : null;
    },

    upsert: async (userId: string, update: BillingUpdate): Promise<BillingState> => {
      const rows = await this.query<BillingRow>(
        `INSERT INTO bidpilot_billing
           (user_id, plan, status, active, subscription_id, customer_id, price_id, current_period_end)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (user_id) DO UPDATE SET
           plan = EXCLUDED.plan,
           status = EXCLUDED.status,
           active = EXCLUDED.active,
           subscription_id = COALESCE(EXCLUDED.subscription_id, bidpilot_billing.subscription_id),
           customer_id = COALESCE(EXCLUDED.customer_id, bidpilot_billing.customer_id),
           price_id = COALESCE(EXCLUDED.price_id, bidpilot_billing.price_id),
           current_period_end = COALESCE(EXCLUDED.current_period_end, bidpilot_billing.current_period_end),
           updated_at = now()
         RETURNING *`,
        [
          userId,
          update.plan,
          update.status,
          update.active,
          update.subscriptionId ?? null,
          update.customerId ?? null,
          update.priceId ?? null,
          update.currentPeriodEnd ?? null,
        ],
      );
      return toBilling(rows[0]);
    },

    claimEvent: async (eventId: string): Promise<boolean> => {
      const rows = await this.query<{ event_id: string }>(
        `INSERT INTO bidpilot_billing_events (event_id) VALUES ($1)
         ON CONFLICT (event_id) DO NOTHING
         RETURNING event_id`,
        [eventId],
      );
      return rows.length > 0;
    },
  };

  credits = {
    balance: async (userId: string): Promise<number> => {
      const rows = await this.query<{ credit_balance: number }>(
        "SELECT credit_balance FROM bidpilot_users WHERE id = $1",
        [userId],
      );
      return rows[0]?.credit_balance ?? 0;
    },

    totalGranted: async (userId: string): Promise<number> => {
      const rows = await this.query<{ total: number }>(
        "SELECT COALESCE(SUM(quantity), 0)::int AS total FROM bidpilot_credit_grants WHERE account_id = $1",
        [userId],
      );
      return rows[0]?.total ?? 0;
    },

    grant: async (userId: string, grant: CreditGrant): Promise<CreditGrantResult> =>
      this.tx(async (client) => {
        const quantity = Number.isFinite(grant.quantity) ? Math.max(1, Math.floor(grant.quantity)) : 1;
        // The transaction id is the primary key: a retry inserts nothing, so the
        // same payment can never be granted twice.
        const inserted = await client.query<{ transaction_id: string }>(
          `INSERT INTO bidpilot_credit_grants (transaction_id, account_id, quantity, price_id)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (transaction_id) DO NOTHING
           RETURNING transaction_id`,
          [grant.transactionId, userId, quantity, grant.priceId],
        );

        if (inserted.rows.length === 0) {
          const current = await client.query<{ credit_balance: number }>(
            "SELECT credit_balance FROM bidpilot_users WHERE id = $1",
            [userId],
          );
          return { granted: false, quantity: 0, balance: current.rows[0]?.credit_balance ?? 0 };
        }

        const updated = await client.query<{ credit_balance: number }>(
          `UPDATE bidpilot_users SET credit_balance = credit_balance + $2
           WHERE id = $1
           RETURNING credit_balance`,
          [userId, quantity],
        );
        return { granted: true, quantity, balance: updated.rows[0]?.credit_balance ?? 0 };
      }),

    spend: async (userId: string, count = 1): Promise<CreditSpendResult> => {
      const amount = Number.isFinite(count) ? Math.max(1, Math.floor(count)) : 1;
      // One statement, so two saves at once can never spend the same credit.
      const rows = await this.query<{ credit_balance: number }>(
        `UPDATE bidpilot_users SET credit_balance = credit_balance - $2
         WHERE id = $1 AND credit_balance >= $2
         RETURNING credit_balance`,
        [userId, amount],
      );
      if (rows.length > 0) return { ok: true, balance: rows[0].credit_balance };
      return { ok: false, balance: await this.credits.balance(userId) };
    },
  };

  compliance = {
    listByAccount: async (accountId: string): Promise<ComplianceFact[]> => {
      const rows = await this.query<ComplianceRow>(
        "SELECT * FROM bidpilot_compliance_facts WHERE account_id = $1",
        [accountId],
      );
      return rows
        .map(toComplianceFact)
        .sort((a, b) => FACT_TYPES.indexOf(a.type) - FACT_TYPES.indexOf(b.type));
    },

    find: async (accountId: string, type: FactType): Promise<ComplianceFact | null> => {
      const rows = await this.query<ComplianceRow>(
        "SELECT * FROM bidpilot_compliance_facts WHERE account_id = $1 AND type = $2",
        [accountId, type],
      );
      return rows[0] ? toComplianceFact(rows[0]) : null;
    },

    upsert: async (
      accountId: string,
      type: FactType,
      input: ComplianceFactInput,
    ): Promise<ComplianceFact> => {
      const rows = await this.query<ComplianceRow>(
        `INSERT INTO bidpilot_compliance_facts
           (id, account_id, type, held, value, reference, issued_at, expires_at, no_expiry,
            evidence_name, evidence_key, evidence_file_name, evidence_content_type, evidence_size)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         ON CONFLICT (account_id, type) DO UPDATE SET
           held = EXCLUDED.held,
           value = EXCLUDED.value,
           reference = EXCLUDED.reference,
           issued_at = EXCLUDED.issued_at,
           expires_at = EXCLUDED.expires_at,
           no_expiry = EXCLUDED.no_expiry,
           evidence_name = EXCLUDED.evidence_name,
           evidence_key = EXCLUDED.evidence_key,
           evidence_file_name = EXCLUDED.evidence_file_name,
           evidence_content_type = EXCLUDED.evidence_content_type,
           evidence_size = EXCLUDED.evidence_size,
           updated_at = now()
         RETURNING *`,
        [
          randomUUID(),
          accountId,
          type,
          input.held,
          input.value ?? null,
          input.reference ?? null,
          input.issuedAt ?? null,
          input.expiresAt ?? null,
          input.noExpiry === true,
          input.evidenceName ?? null,
          input.evidenceKey ?? null,
          input.evidenceFileName ?? null,
          input.evidenceContentType ?? null,
          input.evidenceSize ?? null,
        ],
      );
      return toComplianceFact(rows[0]);
    },

    setEvidence: async (
      accountId: string,
      type: FactType,
      file: FactEvidenceFile | null,
    ): Promise<ComplianceFact | null> => {
      const rows = await this.query<ComplianceRow>(
        `UPDATE bidpilot_compliance_facts
            SET evidence_key = $3,
                evidence_file_name = $4,
                evidence_content_type = $5,
                evidence_size = $6,
                updated_at = now()
          WHERE account_id = $1 AND type = $2
          RETURNING *`,
        [
          accountId,
          type,
          file?.key ?? null,
          file?.fileName ?? null,
          file?.contentType ?? null,
          file?.size ?? null,
        ],
      );
      return rows[0] ? toComplianceFact(rows[0]) : null;
    },

    remove: async (accountId: string, type: FactType): Promise<boolean> => {
      const rows = await this.query<{ id: string }>(
        `DELETE FROM bidpilot_compliance_facts
          WHERE account_id = $1 AND type = $2
          RETURNING id`,
        [accountId, type],
      );
      return rows.length > 0;
    },
  };

  evidence = {
    listByUser: async (userId: string): Promise<Evidence[]> => {
      const rows = await this.query<EvidenceRow>(
        "SELECT * FROM bidpilot_evidence WHERE user_id = $1 ORDER BY updated_at DESC",
        [userId],
      );
      return rows.map(toEvidence);
    },

    find: async (id: string, userId: string): Promise<Evidence | null> => {
      const rows = await this.query<EvidenceRow>(
        "SELECT * FROM bidpilot_evidence WHERE id = $1 AND user_id = $2",
        [id, userId],
      );
      return rows[0] ? toEvidence(rows[0]) : null;
    },

    create: async (userId: string, input: NewEvidence): Promise<Evidence> => {
      const rows = await this.query<EvidenceRow>(
        `INSERT INTO bidpilot_evidence (id, user_id, title, type, body, tags)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         RETURNING *`,
        [
          randomUUID(),
          userId,
          input.title.trim(),
          input.type,
          input.body,
          JSON.stringify(input.tags),
        ],
      );
      return toEvidence(rows[0]);
    },

    update: async (id: string, userId: string, input: NewEvidence): Promise<Evidence | null> => {
      const rows = await this.query<EvidenceRow>(
        `UPDATE bidpilot_evidence
            SET title = $3, type = $4, body = $5, tags = $6::jsonb, updated_at = now()
          WHERE id = $1 AND user_id = $2
          RETURNING *`,
        [
          id,
          userId,
          input.title.trim(),
          input.type,
          input.body,
          JSON.stringify(input.tags),
        ],
      );
      return rows[0] ? toEvidence(rows[0]) : null;
    },

    remove: async (id: string, userId: string): Promise<boolean> => {
      const rows = await this.query<{ id: string }>(
        "DELETE FROM bidpilot_evidence WHERE id = $1 AND user_id = $2 RETURNING id",
        [id, userId],
      );
      return rows.length > 0;
    },
  };

  analytics = {
    record: async (input: NewAnalyticsEvent): Promise<AnalyticsEvent> => {
      const rows = await this.query<AnalyticsRow>(
        `INSERT INTO bidpilot_events (name, anon_id, user_id, props, created_at)
         VALUES ($1, $2, $3, $4::jsonb, COALESCE($5::timestamptz, now()))
         RETURNING *`,
        [
          input.name,
          input.anonId ?? null,
          input.userId ?? null,
          input.props ? JSON.stringify(input.props) : null,
          input.createdAt ?? null,
        ],
      );
      return toAnalyticsEvent(rows[0]);
    },

    listSince: async (since: Date): Promise<AnalyticsEvent[]> => {
      const rows = await this.query<AnalyticsRow>(
        "SELECT * FROM bidpilot_events WHERE created_at >= $1 ORDER BY created_at ASC, id ASC",
        [since.toISOString()],
      );
      return rows.map(toAnalyticsEvent);
    },

    purgeOlderThan: async (days: number): Promise<number> => {
      return this.tx(async (client) => {
        const result = await client.query(
          "DELETE FROM bidpilot_events WHERE created_at < now() - ($1::double precision * INTERVAL '1 day')",
          [days],
        );
        return result.rowCount ?? 0;
      });
    },
  };
}
