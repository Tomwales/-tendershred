/**
 * The one place plans are defined.
 *
 * Free, Single ($49 once), Solo ($199 a month) and Bid Pro ($499 a month).
 * Every limit and entitlement the server enforces is read from here, so the
 * pricing page, the store and the export gate cannot drift apart.
 *
 * AI question allowances are deferred: the field exists but no number is set
 * until the AI advisor ships.
 */

export const PLAN_IDS = ["free", "single", "solo", "bid_pro"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

/** The plan value stored on an account's billing row. "none" means no paid plan. */
export const STORED_PLANS = ["none", "single", "solo", "bid_pro"] as const;
export type StoredPlan = (typeof STORED_PLANS)[number];

export interface PlanDefinition {
  id: PlanId;
  name: string;
  /** Price in USD. */
  priceUsd: number;
  /** "none" for Free, "once" for the one-time pack, "month" for a subscription. */
  billing: "none" | "once" | "month";
  /**
   * How many tenders can be active (saved and not archived or deleted) at once.
   * Single is one per credit bought; see `activeTenderLimit`.
   */
  activeTenders: number;
  /** Excel, Word and Markdown exports of a saved project. Sample exports stay free. */
  fullExports: boolean;
  /** Monthly AI question allowance. Deferred: null until the AI advisor ships. */
  aiQuestionsPerMonth: number | null;
}

export const PLANS: Record<PlanId, PlanDefinition> = {
  free: {
    id: "free",
    name: "Free",
    priceUsd: 0,
    billing: "none",
    activeTenders: 0,
    fullExports: false,
    aiQuestionsPerMonth: null,
  },
  single: {
    id: "single",
    name: "Single Tender Pack",
    priceUsd: 49,
    billing: "once",
    activeTenders: 1,
    fullExports: true,
    aiQuestionsPerMonth: null,
  },
  solo: {
    id: "solo",
    name: "Solo",
    priceUsd: 199,
    billing: "month",
    activeTenders: 5,
    fullExports: true,
    aiQuestionsPerMonth: null,
  },
  bid_pro: {
    id: "bid_pro",
    name: "Bid Pro Workspace",
    priceUsd: 499,
    billing: "month",
    activeTenders: 15,
    fullExports: true,
    aiQuestionsPerMonth: null,
  },
};

/**
 * Read a plan value off a stored billing row. Rows written before the plans
 * module existed say "team" for the $499 subscription: those are Bid Pro, so
 * existing live accounts keep working without a migration.
 */
export function normaliseStoredPlan(value: string | null | undefined): StoredPlan {
  if (value === "single" || value === "solo" || value === "bid_pro" || value === "none") {
    return value;
  }
  if (value === "team") return "bid_pro";
  return "none";
}

export interface BillingLike {
  plan: string;
  active: boolean;
}

/**
 * Which plan an account is on right now. An active subscription decides;
 * otherwise a Single Tender Pack is recognised by the credits the account has
 * bought, so it still counts after the credit has been spent on a project.
 */
export function resolvePlan(billing: BillingLike | null, creditsGranted: number): PlanId {
  if (billing?.active === true) {
    const stored = normaliseStoredPlan(billing.plan);
    if (stored !== "none") return stored;
  }
  if (creditsGranted > 0) return "single";
  return "free";
}

/**
 * Active tender slots for an account. Archived and deleted tenders do not
 * count, so archiving frees a slot and reopening takes one back. Single is one
 * tender per credit bought: one $49 pack is one project.
 */
export function activeTenderLimit(plan: PlanId, creditsGranted = 0): number {
  if (plan === "single") return Math.max(0, Math.floor(creditsGranted));
  return PLANS[plan].activeTenders;
}

/** Full exports (Excel, Word, Markdown) need a paid plan. Sample exports stay free. */
export function canUseFullExports(plan: PlanId): boolean {
  return PLANS[plan].fullExports;
}

/**
 * The plan a subscription payment buys. Only Bid Pro ($499 a month) has a live
 * Paddle price today; set PADDLE_SOLO_PRICE_ID when Solo gets one.
 */
export function planForSubscription(
  priceId: string | null,
  env: Record<string, string | undefined> = process.env,
): StoredPlan {
  const solo = env.PADDLE_SOLO_PRICE_ID;
  if (priceId && solo && priceId === solo) return "solo";
  return "bid_pro";
}

/** Plain explanation when an account has no active tender slot left. */
export function activeLimitMessage(plan: PlanId, limit: number): string {
  if (limit <= 0) {
    return "A Free account can analyse a tender and export the sample, but saved projects need a paid plan. Buy a Single Tender Pack ($49 once) or start Bid Pro ($499 a month) on the pricing page.";
  }
  const noun = limit === 1 ? "active tender" : "active tenders";
  return `The ${PLANS[plan].name} plan covers ${limit} ${noun}. Archive a project or upgrade on the pricing page to add another.`;
}

/** Plain explanation when a Free account asks for a full export. */
export const EXPORT_LOCKED_MESSAGE =
  "Full exports need a paid plan. Buy a Single Tender Pack ($49 once) or start Bid Pro ($499 a month) on the pricing page. The sample export on the demo page is free.";
