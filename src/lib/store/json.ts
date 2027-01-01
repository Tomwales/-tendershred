/**
 * Embedded JSON-file driver, the fallback when DATABASE_URL is not set.
 *
 * One file holds every table. Writes are serialised through a promise queue and
 * land via write-temp-then-rename so a crash can never leave a half-written
 * store behind. Small by design: this is a single-instance store for the demo
 * and for local development, not a multi-process database.
 */

import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

import { dataDir } from "./paths";
import { FACT_TYPES } from "~/lib/compliance/types";
import { normaliseStoredPlan } from "~/lib/plans";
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

/** Tender credits held by one account. Absent means zero. */
interface CreditAccount {
  userId: string;
  balance: number;
}

/** One granted credit purchase, keyed by Paddle transaction id. */
interface CreditGrantRecord {
  transactionId: string;
  accountId: string;
  quantity: number;
  priceId: string | null;
  createdAt: string;
}

/**
 * Rows written before parser versioning carry no stamp: read them as null so
 * every caller gets the same shape.
 */
function toProject(project: Project): Project {
  return {
    ...project,
    parserVersion: project.parserVersion ?? null,
    archivedAt: project.archivedAt ?? null,
  };
}

/**
 * Rows written before the plans module say "team" for the $499 subscription:
 * they read back as Bid Pro, so a store file from before keeps working.
 */
function toBillingState(row: BillingState): BillingState {
  return { ...row, plan: normaliseStoredPlan(row.plan) };
}

interface Database {
  version: 1;
  users: User[];
  sessions: Session[];
  projects: Project[];
  requirements: StoredRequirement[];
  evidence: Evidence[];
  billing: BillingState[];
  billingEvents: string[];
  compliance: ComplianceFact[];
  shareLinks: ShareLink[];
  credits: CreditAccount[];
  creditGrants: CreditGrantRecord[];
  corrections: Correction[];
  events: AnalyticsEvent[];
}

const EMPTY: Database = {
  version: 1,
  users: [],
  sessions: [],
  projects: [],
  requirements: [],
  evidence: [],
  billing: [],
  billingEvents: [],
  compliance: [],
  shareLinks: [],
  credits: [],
  creditGrants: [],
  corrections: [],
  events: [],
};

/** Where the JSON store lives. Kept inside the site dir so it survives restarts. */
export { dataDir };

function nowIso(): string {
  return new Date().toISOString();
}

export class JsonStore implements Store {
  readonly driver = "json" as const;
  private readonly file: string;
  /** Serialises read-modify-write cycles. */
  private queue: Promise<unknown> = Promise.resolve();
  private initialised: Promise<void> | null = null;

  constructor(file?: string) {
    this.file = file ?? path.join(dataDir(), "bidpilot.json");
  }

  init(): Promise<void> {
    this.initialised ??= (async () => {
      await mkdir(path.dirname(this.file), { recursive: true });
      try {
        await readFile(this.file, "utf8");
      } catch {
        await this.save(structuredClone(EMPTY));
      }
    })();
    return this.initialised;
  }

  private async load(): Promise<Database> {
    await this.init();
    try {
      const raw = await readFile(this.file, "utf8");
      const parsed = JSON.parse(raw) as Partial<Database>;
      return {
        version: 1,
        users: parsed.users ?? [],
        sessions: parsed.sessions ?? [],
        projects: parsed.projects ?? [],
        requirements: parsed.requirements ?? [],
        evidence: parsed.evidence ?? [],
        billing: parsed.billing ?? [],
        billingEvents: parsed.billingEvents ?? [],
        compliance: parsed.compliance ?? [],
        shareLinks: parsed.shareLinks ?? [],
        credits: parsed.credits ?? [],
        creditGrants: parsed.creditGrants ?? [],
        corrections: parsed.corrections ?? [],
        events: parsed.events ?? [],
      };
    } catch {
      // A corrupt or missing file must not take the site down.
      return structuredClone(EMPTY);
    }
  }

  private async save(db: Database): Promise<void> {
    const tmp = `${this.file}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(db, null, 2), "utf8");
    await rename(tmp, this.file);
  }

  /** Read-only view of the database. */
  private async read<T>(fn: (db: Database) => T): Promise<T> {
    await this.queue;
    return fn(await this.load());
  }

  /** Read, mutate, persist, atomically with respect to other writers. */
  private write<T>(fn: (db: Database) => T): Promise<T> {
    const run = this.queue.then(async () => {
      const db = await this.load();
      const result = fn(db);
      await this.save(db);
      return result;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  users = {
    create: async (input: NewUser): Promise<User> =>
      this.write((db) => {
        const email = input.email.trim().toLowerCase();
        if (db.users.some((u) => u.email === email)) {
          throw new Error("EMAIL_TAKEN");
        }
        const user: User = {
          id: randomUUID(),
          email,
          passwordHash: input.passwordHash,
          createdAt: nowIso(),
        };
        db.users.push(user);
        return user;
      }),

    findByEmail: async (email: string): Promise<User | null> => {
      const needle = email.trim().toLowerCase();
      return this.read((db) => db.users.find((u) => u.email === needle) ?? null);
    },

    findById: async (id: string): Promise<User | null> =>
      this.read((db) => db.users.find((u) => u.id === id) ?? null),

    listAll: async (): Promise<User[]> =>
      this.read((db) => [...db.users].sort((a, b) => a.createdAt.localeCompare(b.createdAt))),
  };

  sessions = {
    create: async (userId: string, ttlMs: number): Promise<Session> =>
      this.write((db) => {
        const created = new Date();
        const session: Session = {
          token: randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, ""),
          userId,
          createdAt: created.toISOString(),
          expiresAt: new Date(created.getTime() + ttlMs).toISOString(),
        };
        db.sessions.push(session);
        return session;
      }),

    find: async (token: string): Promise<Session | null> =>
      this.read((db) => db.sessions.find((s) => s.token === token) ?? null),

    remove: async (token: string): Promise<void> => {
      await this.write((db) => {
        db.sessions = db.sessions.filter((s) => s.token !== token);
      });
    },

    removeForUser: async (userId: string): Promise<void> => {
      await this.write((db) => {
        db.sessions = db.sessions.filter((s) => s.userId !== userId);
      });
    },

    removeExpired: async (): Promise<void> => {
      const now = nowIso();
      await this.write((db) => {
        db.sessions = db.sessions.filter((s) => s.expiresAt > now);
      });
    },
  };

  projects = {
    listByUser: async (userId: string): Promise<Project[]> =>
      this.read((db) =>
        db.projects
          .filter((p) => p.userId === userId)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .map(toProject),
      ),

    create: async (userId: string, input: NewProject): Promise<Project> =>
      this.write((db) => {
        const stamp = nowIso();
        const project: Project = {
          id: randomUUID(),
          userId,
          name: input.name.trim(),
          sourceText: input.sourceText ?? "",
          parserVersion: null,
          archivedAt: null,
          createdAt: stamp,
          updatedAt: stamp,
        };
        db.projects.push(project);
        return project;
      }),

    find: async (id: string, userId: string): Promise<Project | null> =>
      this.read((db) => {
        const project = db.projects.find((p) => p.id === id && p.userId === userId);
        return project ? toProject(project) : null;
      }),

    rename: async (id: string, userId: string, name: string): Promise<Project | null> =>
      this.write((db) => {
        const project = db.projects.find((p) => p.id === id && p.userId === userId);
        if (!project) return null;
        project.name = name.trim();
        project.updatedAt = nowIso();
        return project;
      }),

    archive: async (id: string, userId: string): Promise<Project | null> =>
      this.write((db) => {
        const project = db.projects.find((p) => p.id === id && p.userId === userId);
        if (!project || project.archivedAt) return null;
        const stamp = nowIso();
        project.archivedAt = stamp;
        project.updatedAt = stamp;
        return toProject(project);
      }),

    reopen: async (id: string, userId: string): Promise<Project | null> =>
      this.write((db) => {
        const project = db.projects.find((p) => p.id === id && p.userId === userId);
        if (!project || !project.archivedAt) return null;
        project.archivedAt = null;
        project.updatedAt = nowIso();
        return toProject(project);
      }),

    countActive: async (userId: string): Promise<number> =>
      this.read(
        (db) =>
          db.projects.filter((p) => p.userId === userId && !p.archivedAt).length,
      ),

    setParserVersion: async (
      id: string,
      userId: string,
      version: number,
    ): Promise<Project | null> =>
      this.write((db) => {
        const project = db.projects.find((p) => p.id === id && p.userId === userId);
        if (!project) return null;
        project.parserVersion = version;
        return toProject(project);
      }),

    setSourceText: async (
      id: string,
      userId: string,
      sourceText: string,
    ): Promise<Project | null> =>
      this.write((db) => {
        const project = db.projects.find((p) => p.id === id && p.userId === userId);
        if (!project) return null;
        project.sourceText = sourceText;
        project.updatedAt = nowIso();
        return project;
      }),

    remove: async (id: string, userId: string): Promise<boolean> =>
      this.write((db) => {
        const project = db.projects.find((p) => p.id === id && p.userId === userId);
        if (!project) return false;
        db.projects = db.projects.filter((p) => p.id !== id);
        db.requirements = db.requirements.filter((r) => r.projectId !== id);
        db.shareLinks = db.shareLinks.filter((l) => l.projectId !== id);
        db.corrections = db.corrections.filter((c) => c.projectId !== id);
        return true;
      }),
  };

  requirements = {
    listByProject: async (projectId: string): Promise<StoredRequirement[]> =>
      this.read((db) =>
        db.requirements
          .filter((r) => r.projectId === projectId)
          .sort((a, b) => a.ordinal - b.ordinal)
          // Rows written before provenance existed have no page or section, and
          // rows written before dealbreakers have no flags: fill the gaps so a
          // reader never has to guess.
          .map((r) => ({
            ...r,
            page: r.page ?? null,
            section: r.section ?? null,
            sectionNumber: r.sectionNumber ?? null,
            potentialDealbreaker: r.potentialDealbreaker === true,
            potentialDealbreakerReason: r.potentialDealbreakerReason ?? null,
            reviewStatus: r.reviewStatus ?? "unreviewed",
            evaluationCriteria: Array.isArray(r.evaluationCriteria) ? r.evaluationCriteria : [],
            triggers: Array.isArray(r.triggers) ? r.triggers : [],
          })),
      ),

    replaceForProject: async (
      projectId: string,
      rows: RequirementWrite[],
    ): Promise<StoredRequirement[]> =>
      this.write((db) => {
        db.requirements = db.requirements.filter((r) => r.projectId !== projectId);
        const written = rows.map((row) => ({
          ...row,
          page: row.page ?? null,
          section: row.section ?? null,
          sectionNumber: row.sectionNumber ?? null,
          potentialDealbreaker: row.potentialDealbreaker === true,
          potentialDealbreakerReason: row.potentialDealbreakerReason ?? null,
          reviewStatus: row.reviewStatus ?? "unreviewed",
          evaluationCriteria: Array.isArray(row.evaluationCriteria) ? row.evaluationCriteria : [],
          triggers: Array.isArray(row.triggers) ? row.triggers : [],
          // A supplied id is kept, so re-deriving a matrix preserves row
          // identity and anything the user attached to a row.
          id: row.id ?? randomUUID(),
          projectId,
        }));
        db.requirements.push(...written);
        return written.sort((a, b) => a.ordinal - b.ordinal);
      }),
  };

  corrections = {
    listByProject: async (projectId: string): Promise<Correction[]> =>
      this.read((db) =>
        db.corrections
          .filter((c) => c.projectId === projectId)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
          .map((c) => ({ ...c, mergedFrom: [...c.mergedFrom] })),
      ),

    upsert: async (projectId: string, input: NewCorrection): Promise<Correction> =>
      this.write((db) => {
        const stamp = nowIso();
        const existing = db.corrections.find(
          (c) => c.projectId === projectId && c.requirementId === input.requirementId,
        );
        const record: Correction = {
          id: existing?.id ?? randomUUID(),
          projectId,
          requirementId: input.requirementId,
          action: input.action,
          reviewStatus: input.reviewStatus,
          category: input.category,
          obligation: input.obligation,
          requirementType: input.requirementType,
          actor: input.actor,
          responseType: input.responseType,
          potentialDealbreaker: input.potentialDealbreaker,
          note: input.note,
          addedRow: input.addedRow,
          mergedFrom: [...input.mergedFrom],
          // The first time this row was reviewed is kept when the decision changes.
          createdAt: existing?.createdAt ?? stamp,
          updatedAt: stamp,
        };
        if (existing) Object.assign(existing, record);
        else db.corrections.push(record);
        return { ...record, mergedFrom: [...record.mergedFrom] };
      }),

    remove: async (projectId: string, requirementId: string): Promise<boolean> =>
      this.write((db) => {
        const before = db.corrections.length;
        db.corrections = db.corrections.filter(
          (c) => !(c.projectId === projectId && c.requirementId === requirementId),
        );
        return db.corrections.length < before;
      }),

    removeForProject: async (projectId: string): Promise<void> => {
      await this.write((db) => {
        db.corrections = db.corrections.filter((c) => c.projectId !== projectId);
      });
    },
  };

  shareLinks = {
    create: async (input: NewShareLink): Promise<ShareLink> =>
      this.write((db) => {
        const link: ShareLink = {
          id: randomUUID(),
          projectId: input.projectId,
          accountId: input.accountId,
          token: input.token,
          createdAt: nowIso(),
          expiresAt: input.expiresAt,
        };
        db.shareLinks.push(link);
        return { ...link };
      }),

    findByToken: async (token: string): Promise<ShareLink | null> =>
      this.read((db) => {
        const link = db.shareLinks.find((l) => l.token === token);
        return link ? { ...link } : null;
      }),

    listByProject: async (projectId: string, accountId: string): Promise<ShareLink[]> =>
      this.read((db) =>
        db.shareLinks
          .filter((l) => l.projectId === projectId && l.accountId === accountId)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map((l) => ({ ...l })),
      ),

    remove: async (id: string, accountId: string): Promise<boolean> =>
      this.write((db) => {
        const exists = db.shareLinks.some((l) => l.id === id && l.accountId === accountId);
        if (!exists) return false;
        db.shareLinks = db.shareLinks.filter((l) => !(l.id === id && l.accountId === accountId));
        return true;
      }),

    removeExpired: async (before: Date): Promise<void> => {
      const cutoff = before.getTime();
      await this.write((db) => {
        db.shareLinks = db.shareLinks.filter((l) => {
          const expires = Date.parse(l.expiresAt);
          return !Number.isFinite(expires) || expires > cutoff;
        });
      });
    },
  };

  billing = {
    find: async (userId: string): Promise<BillingState | null> =>
      this.read((db) => {
        const row = db.billing.find((b) => b.userId === userId);
        return row ? toBillingState(row) : null;
      }),

    findBySubscription: async (subscriptionId: string): Promise<BillingState | null> =>
      this.read((db) => {
        const row = db.billing.find((b) => b.subscriptionId === subscriptionId);
        return row ? toBillingState(row) : null;
      }),

    upsert: async (userId: string, update: BillingUpdate): Promise<BillingState> =>
      this.write((db) => {
        let row = db.billing.find((b) => b.userId === userId);
        if (!row) {
          row = {
            userId,
            plan: "none",
            status: "none",
            active: false,
            subscriptionId: null,
            customerId: null,
            priceId: null,
            currentPeriodEnd: null,
            updatedAt: nowIso(),
          };
          db.billing.push(row);
        }
        row.plan = update.plan;
        row.status = update.status;
        row.active = update.active;
        if (update.subscriptionId !== undefined) row.subscriptionId = update.subscriptionId;
        if (update.customerId !== undefined) row.customerId = update.customerId;
        if (update.priceId !== undefined) row.priceId = update.priceId;
        if (update.currentPeriodEnd !== undefined) row.currentPeriodEnd = update.currentPeriodEnd;
        row.updatedAt = nowIso();
        return toBillingState(row);
      }),

    claimEvent: async (eventId: string): Promise<boolean> =>
      this.write((db) => {
        if (db.billingEvents.includes(eventId)) return false;
        db.billingEvents.push(eventId);
        // Only recent ids matter for retry detection; keep the file small.
        if (db.billingEvents.length > 500) db.billingEvents = db.billingEvents.slice(-500);
        return true;
      }),
  };

  evidence = {
    listByUser: async (userId: string): Promise<Evidence[]> =>
      this.read((db) =>
        db.evidence
          .filter((e) => e.userId === userId)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      ),

    find: async (id: string, userId: string): Promise<Evidence | null> =>
      this.read((db) => db.evidence.find((e) => e.id === id && e.userId === userId) ?? null),

    create: async (userId: string, input: NewEvidence): Promise<Evidence> =>
      this.write((db) => {
        const stamp = nowIso();
        const item: Evidence = {
          id: randomUUID(),
          userId,
          title: input.title.trim(),
          type: input.type,
          body: input.body,
          tags: input.tags,
          createdAt: stamp,
          updatedAt: stamp,
        };
        db.evidence.push(item);
        return item;
      }),

    update: async (id: string, userId: string, input: NewEvidence): Promise<Evidence | null> =>
      this.write((db) => {
        const item = db.evidence.find((e) => e.id === id && e.userId === userId);
        if (!item) return null;
        item.title = input.title.trim();
        item.type = input.type;
        item.body = input.body;
        item.tags = input.tags;
        item.updatedAt = nowIso();
        return item;
      }),

    remove: async (id: string, userId: string): Promise<boolean> =>
      this.write((db) => {
        const exists = db.evidence.some((e) => e.id === id && e.userId === userId);
        if (!exists) return false;
        db.evidence = db.evidence.filter((e) => e.id !== id);
        return true;
      }),
  };

  credits = {
    balance: async (userId: string): Promise<number> =>
      this.read((db) => db.credits.find((c) => c.userId === userId)?.balance ?? 0),

    totalGranted: async (userId: string): Promise<number> =>
      this.read((db) =>
        db.creditGrants
          .filter((g) => g.accountId === userId)
          .reduce((sum, g) => sum + g.quantity, 0),
      ),

    grant: async (userId: string, grant: CreditGrant): Promise<CreditGrantResult> =>
      this.write((db) => {
        const quantity = Number.isFinite(grant.quantity) ? Math.max(1, Math.floor(grant.quantity)) : 1;
        const account = db.credits.find((c) => c.userId === userId);
        // The transaction id is the key: a retry grants nothing.
        if (db.creditGrants.some((g) => g.transactionId === grant.transactionId)) {
          return { granted: false, quantity: 0, balance: account?.balance ?? 0 };
        }
        db.creditGrants.push({
          transactionId: grant.transactionId,
          accountId: userId,
          quantity,
          priceId: grant.priceId,
          createdAt: nowIso(),
        });
        if (account) {
          account.balance += quantity;
          return { granted: true, quantity, balance: account.balance };
        }
        db.credits.push({ userId, balance: quantity });
        return { granted: true, quantity, balance: quantity };
      }),

    spend: async (userId: string, count = 1): Promise<CreditSpendResult> =>
      this.write((db) => {
        const amount = Number.isFinite(count) ? Math.max(1, Math.floor(count)) : 1;
        const account = db.credits.find((c) => c.userId === userId);
        if (!account || account.balance < amount) {
          return { ok: false, balance: account?.balance ?? 0 };
        }
        account.balance -= amount;
        return { ok: true, balance: account.balance };
      }),
  };

  compliance = {
    listByAccount: async (accountId: string): Promise<ComplianceFact[]> =>
      this.read((db) =>
        db.compliance
          .filter((f) => f.accountId === accountId)
          .sort((a, b) => FACT_TYPES.indexOf(a.type) - FACT_TYPES.indexOf(b.type)),
      ),

    find: async (accountId: string, type: FactType): Promise<ComplianceFact | null> =>
      this.read(
        (db) => db.compliance.find((f) => f.accountId === accountId && f.type === type) ?? null,
      ),

    upsert: async (
      accountId: string,
      type: FactType,
      input: ComplianceFactInput,
    ): Promise<ComplianceFact> =>
      this.write((db) => {
        const existing = db.compliance.find((f) => f.accountId === accountId && f.type === type);
        const fact: ComplianceFact = {
          id: existing?.id ?? randomUUID(),
          accountId,
          type,
          held: input.held,
          value: input.value,
          reference: input.reference,
          issuedAt: input.issuedAt,
          expiresAt: input.expiresAt,
          noExpiry: input.noExpiry === true,
          evidenceName: input.evidenceName,
          evidenceKey: input.evidenceKey,
          evidenceFileName: input.evidenceFileName,
          evidenceContentType: input.evidenceContentType,
          evidenceSize: input.evidenceSize,
          updatedAt: nowIso(),
        };
        if (existing) {
          Object.assign(existing, fact);
          return existing;
        }
        db.compliance.push(fact);
        return fact;
      }),

    setEvidence: async (
      accountId: string,
      type: FactType,
      file: FactEvidenceFile | null,
    ): Promise<ComplianceFact | null> =>
      this.write((db) => {
        const existing = db.compliance.find((f) => f.accountId === accountId && f.type === type);
        if (!existing) return null;
        existing.evidenceKey = file?.key;
        existing.evidenceFileName = file?.fileName;
        existing.evidenceContentType = file?.contentType;
        existing.evidenceSize = file?.size;
        existing.updatedAt = nowIso();
        return existing;
      }),

    remove: async (accountId: string, type: FactType): Promise<boolean> =>
      this.write((db) => {
        const before = db.compliance.length;
        db.compliance = db.compliance.filter(
          (f) => !(f.accountId === accountId && f.type === type),
        );
        return db.compliance.length < before;
      }),
  };

  analytics = {
    record: async (input: NewAnalyticsEvent): Promise<AnalyticsEvent> =>
      this.write((db) => {
        // The JSON store keeps a numeric sequence like Postgres's bigserial.
        const nextId =
          db.events.reduce((max, event) => Math.max(max, Number(event.id) || 0), 0) + 1;
        const event: AnalyticsEvent = {
          id: String(nextId),
          name: input.name,
          createdAt: input.createdAt ?? nowIso(),
          anonId: input.anonId ?? null,
          userId: input.userId ?? null,
          props: input.props ?? null,
        };
        db.events.push(event);
        return event;
      }),

    listSince: async (since: Date): Promise<AnalyticsEvent[]> =>
      this.read((db) => {
        const cutoff = since.toISOString();
        return db.events
          .filter((event) => event.createdAt >= cutoff)
          .sort((a, b) =>
            a.createdAt === b.createdAt
              ? (Number(a.id) || 0) - (Number(b.id) || 0)
              : a.createdAt.localeCompare(b.createdAt),
          );
      }),

    purgeOlderThan: async (days: number): Promise<number> =>
      this.write((db) => {
        const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
        const before = db.events.length;
        db.events = db.events.filter((event) => event.createdAt >= cutoff);
        return before - db.events.length;
      }),
  };
}
