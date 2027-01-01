/**
 * The owner dashboard: the server-side gate and the aggregate maths.
 *
 * Everything here is pure: the gate reads an email and the OWNER_EMAIL value it
 * is given, and `buildDashboard` turns a list of events and the account list
 * into counts. No per-user list and no email ever leaves this module; the
 * dashboard shows aggregate numbers only.
 */

import { resolvePlan } from "~/lib/plans";
import type { BillingLike, PlanId } from "~/lib/plans";
import type { AnalyticsEvent } from "~/lib/store/types";
import { EVENT_NAMES } from "./events";
import type { EventName } from "./events";

/** The env secret holding the owner's email address. */
export const OWNER_EMAIL_ENV = "OWNER_EMAIL";

/** Shown when OWNER_EMAIL is not set. Names the variable, never a value. */
export const OWNER_LOCKED_NOTE = `The owner dashboard is locked until ${OWNER_EMAIL_ENV} is saved in Settings → Secrets.`;

export type OwnerGate = "ok" | "unauthenticated" | "forbidden" | "locked";

/**
 * Who may see /admin/analytics:
 *   - not signed in            → the normal login page
 *   - signed in, OWNER_EMAIL unset → a plain locked note naming the variable
 *   - signed in as anyone else → not found
 *   - signed in as the owner   → allowed
 * The email comparison is trimmed and case-insensitive.
 */
export function ownerGate(
  user: { email: string } | null | undefined,
  ownerEmail: string | null | undefined,
): OwnerGate {
  if (!user) return "unauthenticated";
  const owner = (ownerEmail ?? "").trim().toLowerCase();
  if (owner.length === 0) return "locked";
  const email = user.email.trim().toLowerCase();
  return email === owner ? "ok" : "forbidden";
}

export const DAY_MS = 24 * 60 * 60 * 1000;

export const FUNNEL_STEPS: readonly { event: EventName; label: string }[] = [
  { event: "demo_shred", label: "Demo shred" },
  { event: "signup", label: "Sign-up" },
  { event: "checkout_started", label: "Checkout started" },
  { event: "payment_completed", label: "Payment completed" },
];

export interface DailyCount {
  /** UTC day, YYYY-MM-DD. */
  date: string;
  counts: Record<EventName, number>;
  total: number;
}

export interface FunnelStep {
  event: EventName;
  label: string;
  count: number;
  /** count / previous step count, or null for the first step or a zero base. */
  fromPrevious: number | null;
}

export interface DashboardAccount {
  billing: BillingLike | null;
  creditsGranted: number;
}

export interface AnalyticsDashboard {
  totals: {
    last7: Record<EventName, number>;
    last30: Record<EventName, number>;
    last90: Record<EventName, number>;
  };
  /** One row per UTC day for the last 30 days, oldest first. */
  daily: DailyCount[];
  /** Last 30 days, demo_shred → signup → checkout_started → payment_completed. */
  funnel: { windowDays: number; steps: FunnelStep[] };
  /** Every account counted once, from its billing row and credits bought. */
  planMix: Record<PlanId, number>;
  /** utm event counts by source over the last 90 days, most frequent first. */
  utmSources: Array<{ source: string; count: number }>;
}

function zeroCounts(): Record<EventName, number> {
  const counts = {} as Record<EventName, number>;
  for (const name of EVENT_NAMES) counts[name] = 0;
  return counts;
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function isEventName(value: string): value is EventName {
  return (EVENT_NAMES as string[]).includes(value);
}

/**
 * Aggregate events (which may span up to 90 days) and the account list into
 * the dashboard's numbers. Events older than 90 days are ignored.
 */
export function buildDashboard(
  events: AnalyticsEvent[],
  accounts: DashboardAccount[],
  now: Date = new Date(),
): AnalyticsDashboard {
  const nowMs = now.getTime();
  const cut7 = new Date(nowMs - 7 * DAY_MS).toISOString();
  const cut30 = new Date(nowMs - 30 * DAY_MS).toISOString();
  const cut90 = new Date(nowMs - 90 * DAY_MS).toISOString();

  const last7 = zeroCounts();
  const last30 = zeroCounts();
  const last90 = zeroCounts();
  const dailyMap = new Map<string, Record<EventName, number>>();
  const utmCounts = new Map<string, number>();

  // The 30 daily buckets, oldest first, ending today (UTC).
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  for (let offset = 29; offset >= 0; offset -= 1) {
    dailyMap.set(dayKey(new Date(todayUtc - offset * DAY_MS)), zeroCounts());
  }

  for (const event of events) {
    if (event.createdAt < cut90) continue;
    if (!isEventName(event.name)) continue;
    last90[event.name] += 1;
    if (event.createdAt >= cut30) last30[event.name] += 1;
    if (event.createdAt >= cut7) last7[event.name] += 1;

    const bucket = dailyMap.get(event.createdAt.slice(0, 10));
    if (bucket) bucket[event.name] += 1;

    if (event.name === "utm") {
      const source = event.props?.source;
      if (typeof source === "string" && source.length > 0) {
        utmCounts.set(source, (utmCounts.get(source) ?? 0) + 1);
      }
    }
  }

  const daily: DailyCount[] = Array.from(dailyMap, ([date, counts]) => ({
    date,
    counts,
    total: Object.values(counts).reduce((sum, n) => sum + n, 0),
  }));

  const steps: FunnelStep[] = [];
  let previous: number | null = null;
  for (const step of FUNNEL_STEPS) {
    const count = last30[step.event];
    steps.push({
      event: step.event,
      label: step.label,
      count,
      fromPrevious: previous === null || previous === 0 ? null : count / previous,
    });
    previous = count;
  }

  const planMix: Record<PlanId, number> = { free: 0, single: 0, solo: 0, bid_pro: 0 };
  for (const account of accounts) {
    planMix[resolvePlan(account.billing, account.creditsGranted)] += 1;
  }

  const utmSources = Array.from(utmCounts, ([source, count]) => ({ source, count })).sort(
    (a, b) => b.count - a.count || a.source.localeCompare(b.source),
  );

  return {
    totals: { last7, last30, last90 },
    daily,
    funnel: { windowDays: 30, steps },
    planMix,
    utmSources,
  };
}
