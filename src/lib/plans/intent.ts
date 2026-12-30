/**
 * Plan intent carried through the URL: `/pricing?plan=solo` highlights the
 * Solo card, and the sign-up links pass it along so a new account lands back
 * on pricing with that plan in view.
 *
 * Intent is a view preference only. Nothing on the server reads it to grant a
 * plan: the plan an account is on always comes from the billing record written
 * by the Paddle webhook.
 */

import type { PlanId } from "./index";

export type PlanIntent = "single" | "solo" | "bid_pro";

const INTENTS: readonly PlanIntent[] = ["single", "solo", "bid_pro"];

/** Read a plan from an untrusted search parameter. Unknown values are ignored. */
export function readPlanIntent(value: unknown): PlanIntent | null {
  if (typeof value !== "string") return null;
  return (INTENTS as readonly string[]).includes(value) ? (value as PlanIntent) : null;
}

/** Search object for a link or redirect that keeps the intent, or undefined for none. */
export function planIntentSearch(value: unknown): { plan: PlanIntent } | undefined {
  const plan = readPlanIntent(value);
  return plan ? { plan } : undefined;
}

/** The plan a card click should carry, for a plan id from the plans module. */
export function intentForPlan(planId: PlanId): PlanIntent | null {
  return planId === "single" || planId === "solo" || planId === "bid_pro" ? planId : null;
}
