/**
 * One-off: copy the embedded JSON store into Postgres.
 *
 *   bun scripts/migrate-json-to-pg.ts [path-to-bidpilot.json]
 *
 * Reads the JSON file, creates the schema (the same SCHEMA string the app runs
 * on boot, imported from the store), and inserts users, projects, requirements,
 * evidence, compliance facts, billing and billing events. Sessions are not
 * copied: everybody signs in again, which is the safer default after a move.
 *
 * Idempotent: every insert is ON CONFLICT DO NOTHING, so running it twice is
 * harmless and a second run never overwrites newer Postgres rows.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";

import { Pool } from "pg";

const file = process.argv[2] ?? path.join(process.cwd(), ".data", "bidpilot.json");

interface JsonStore {
  users?: Array<{ id: string; email: string; passwordHash: string; createdAt: string }>;
  projects?: Array<{
    id: string;
    userId: string;
    name: string;
    sourceText: string;
    createdAt: string;
    updatedAt: string;
  }>;
  requirements?: Array<{
    id: string;
    projectId: string;
    ordinal: number;
    ref: string;
    quote: string;
    category: string;
    obligation: string;
    wordLimit: number | null;
    deadlineRaw: string | null;
    deadlineIso: string | null;
    line: number;
    page?: number | null;
    section?: string | null;
    markers: string[];
  }>;
  evidence?: Array<{
    id: string;
    userId: string;
    title: string;
    type: string;
    body: string;
    tags: string[];
    createdAt: string;
    updatedAt: string;
  }>;
  compliance?: Array<{
    id: string;
    accountId: string;
    type: string;
    held: boolean;
    value?: string | null;
    reference?: string | null;
    issuedAt?: string | null;
    expiresAt?: string | null;
    noExpiry?: boolean;
    evidenceName?: string | null;
    updatedAt: string;
  }>;
  billing?: Record<
    string,
    {
      plan?: string;
      status?: string;
      active?: boolean;
      subscriptionId?: string | null;
      customerId?: string | null;
      priceId?: string | null;
      currentPeriodEnd?: string | null;
      updatedAt?: string;
    }
  >;
  billingEvents?: string[];
}

const run = async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");

  const raw = JSON.parse(await readFile(file, "utf8")) as JsonStore;
  const pool = new Pool({
    connectionString: url,
    max: 3,
    ssl: /sslmode=require|sslmode=verify/.test(url) ? { rejectUnauthorized: false } : undefined,
  });

  // The app's own schema, so the two can never drift apart.
  const { SCHEMA } = await import("../src/lib/store/pg.ts");
  await pool.query(SCHEMA);

  let inserted = 0;
  const tally: Record<string, number> = {};

  for (const u of raw.users ?? []) {
    const r = await pool.query(
      `INSERT INTO bidpilot_users (id, email, password_hash, created_at)
       VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
      [u.id, u.email, u.passwordHash, u.createdAt],
    );
    tally.users = (tally.users ?? 0) + (r.rowCount ?? 0);
    inserted += r.rowCount ?? 0;
  }

  for (const p of raw.projects ?? []) {
    const r = await pool.query(
      `INSERT INTO bidpilot_projects (id, user_id, name, source_text, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
      [p.id, p.userId, p.name, p.sourceText, p.createdAt, p.updatedAt],
    );
    tally.projects = (tally.projects ?? 0) + (r.rowCount ?? 0);
    inserted += r.rowCount ?? 0;
  }

  for (const q of raw.requirements ?? []) {
    const r = await pool.query(
      `INSERT INTO bidpilot_requirements
         (id, project_id, ordinal, ref, quote, category, obligation, word_limit,
          deadline_raw, deadline_iso, line, page, section, markers)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb) ON CONFLICT DO NOTHING`,
      [
        q.id,
        q.projectId,
        q.ordinal,
        q.ref,
        q.quote,
        q.category,
        q.obligation,
        q.wordLimit,
        q.deadlineRaw,
        q.deadlineIso,
        q.line,
        q.page ?? null,
        q.section ?? null,
        JSON.stringify(q.markers ?? []),
      ],
    );
    tally.requirements = (tally.requirements ?? 0) + (r.rowCount ?? 0);
    inserted += r.rowCount ?? 0;
  }

  for (const e of raw.evidence ?? []) {
    const r = await pool.query(
      `INSERT INTO bidpilot_evidence (id, user_id, title, type, body, tags, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8) ON CONFLICT DO NOTHING`,
      [e.id, e.userId, e.title, e.type, e.body, JSON.stringify(e.tags ?? []), e.createdAt, e.updatedAt],
    );
    tally.evidence = (tally.evidence ?? 0) + (r.rowCount ?? 0);
    inserted += r.rowCount ?? 0;
  }

  for (const f of raw.compliance ?? []) {
    const r = await pool.query(
      `INSERT INTO bidpilot_compliance_facts
         (id, account_id, type, held, value, reference, issued_at, expires_at, no_expiry, evidence_name, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (account_id, type) DO NOTHING`,
      [
        f.id,
        f.accountId,
        f.type,
        f.held,
        f.value ?? null,
        f.reference ?? null,
        f.issuedAt ?? null,
        f.expiresAt ?? null,
        f.noExpiry ?? false,
        f.evidenceName ?? null,
        f.updatedAt,
      ],
    );
    tally.compliance = (tally.compliance ?? 0) + (r.rowCount ?? 0);
    inserted += r.rowCount ?? 0;
  }

  for (const [userId, b] of Object.entries(raw.billing ?? {})) {
    const r = await pool.query(
      `INSERT INTO bidpilot_billing
         (user_id, plan, status, active, subscription_id, customer_id, price_id, current_period_end, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING`,
      [
        userId,
        b.plan ?? "none",
        b.status ?? "none",
        b.active ?? false,
        b.subscriptionId ?? null,
        b.customerId ?? null,
        b.priceId ?? null,
        b.currentPeriodEnd ?? null,
        b.updatedAt ?? new Date().toISOString(),
      ],
    );
    tally.billing = (tally.billing ?? 0) + (r.rowCount ?? 0);
    inserted += r.rowCount ?? 0;
  }

  for (const id of raw.billingEvents ?? []) {
    const r = await pool.query(
      `INSERT INTO bidpilot_billing_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING`,
      [id],
    );
    tally.billingEvents = (tally.billingEvents ?? 0) + (r.rowCount ?? 0);
    inserted += r.rowCount ?? 0;
  }

  const counts = await pool.query(`
    SELECT
      (SELECT count(*) FROM bidpilot_users) AS users,
      (SELECT count(*) FROM bidpilot_projects) AS projects,
      (SELECT count(*) FROM bidpilot_requirements) AS requirements,
      (SELECT count(*) FROM bidpilot_evidence) AS evidence,
      (SELECT count(*) FROM bidpilot_compliance_facts) AS compliance
  `);

  console.log("source:", file);
  console.log("inserted:", inserted, JSON.stringify(tally));
  console.log("in database now:", JSON.stringify(counts.rows[0]));
  await pool.end();
};

await run();
