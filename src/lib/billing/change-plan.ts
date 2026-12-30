/**
 * Changing an account's subscription plan through Paddle's REST API.
 *
 * Only the request shape lives here; the server function in actions.ts does
 * the account checks and the network call. The plan an account is shown always
 * comes from the billing record the webhook writes, never from this request.
 *
 * Paddle's "Update a subscription" (PATCH /subscriptions/{id}) takes the full
 * item list plus `proration_billing_mode`. Its `scheduled_change` field may
 * only be set to null on update, so Paddle has no scheduled price change:
 *   - upgrade (Solo -> Bid Pro): prorated_immediately, Paddle collects the
 *     prorated difference right away;
 *   - downgrade (Bid Pro -> Solo): prorated_next_billing_period, the prorated
 *     credit is applied at the next renewal instead of charging now.
 */

import { PLANS } from "~/lib/plans";
import type { PlanId } from "~/lib/plans";

export const CHANGE_PLAN_TARGETS = ["solo", "bid_pro"] as const;
export type ChangePlanTarget = (typeof CHANGE_PLAN_TARGETS)[number];

export type ChangeDirection = "upgrade" | "downgrade";

export function readChangePlanTarget(value: unknown): ChangePlanTarget | null {
  if (value === "solo" || value === "bid_pro") return value;
  return null;
}

/**
 * Which way a change goes from the plan the billing record shows. Null when
 * the account is not on a subscription plan or already on the target.
 */
export function changeDirection(current: PlanId, target: ChangePlanTarget): ChangeDirection | null {
  if (current === target) return null;
  if (current !== "solo" && current !== "bid_pro") return null;
  return PLANS[target].priceUsd > PLANS[current].priceUsd ? "upgrade" : "downgrade";
}

export interface ChangePlanRequest {
  url: string;
  method: "PATCH";
  body: {
    items: { price_id: string; quantity: number }[];
    proration_billing_mode: "prorated_immediately" | "prorated_next_billing_period";
  };
}

export function buildChangePlanRequest(
  apiBase: string,
  subscriptionId: string,
  targetPriceId: string,
  direction: ChangeDirection,
): ChangePlanRequest {
  return {
    url: `${apiBase}/subscriptions/${encodeURIComponent(subscriptionId)}`,
    method: "PATCH",
    body: {
      items: [{ price_id: targetPriceId, quantity: 1 }],
      proration_billing_mode:
        direction === "upgrade" ? "prorated_immediately" : "prorated_next_billing_period",
    },
  };
}
