/**
 * Billing server functions.
 *
 * Both read the environment at request time, so switching Paddle on is a secret
 * change and not a deploy. When any Paddle value is missing the answer is
 * "billing is off" and the UI keeps its pre-billing behaviour.
 */

import { createServerFn } from "@tanstack/react-start";

import { currentUser } from "~/lib/auth/session";
import { readCreditPriceId, readPaddleConfig, readSoloPriceId } from "~/lib/billing/config";
import type { PaddleEnvironment } from "~/lib/billing/config";
import { activeTenderLimit, resolvePlan } from "~/lib/plans";
import type { PlanId, StoredPlan } from "~/lib/plans";

/** Log the missing variables once per process, not once per page view. */
let warnedMissing = false;

function noteMissing(missing: string[], where: string): void {
  if (warnedMissing) return;
  warnedMissing = true;
  console.warn(
    `[paddle] billing is off: ${where} has no checkout because ${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} not set.`,
  );
}

export interface CheckoutSession {
  /** False until the Paddle env vars are set, the page must not offer checkout. */
  configured: boolean;
  clientToken: string | null;
  priceId: string | null;
  /** One-time Single Tender Pack price; null until PADDLE_CREDIT_PRICE_ID is set. */
  creditPriceId: string | null;
  /**
   * True only when a paid $49 transaction would actually land as a credit: the
   * checkout is configured and the one-time price is known to the webhook.
   */
  creditReady: boolean;
  /** Solo monthly price; null until PADDLE_SOLO_PRICE_ID is set. */
  soloPriceId: string | null;
  /** Paddle.js spelling: "sandbox" | "production". */
  environment: "sandbox" | "production";
  paddleEnv: PaddleEnvironment;
  userId: string | null;
  email: string | null;
  planActive: boolean;
  /** The plan the account is on right now, from the plans module. */
  planId: PlanId;
  /** Tender credits on this account; 0 when signed out or none bought. */
  credits: number;
}

const OFF: CheckoutSession = {
  configured: false,
  clientToken: null,
  priceId: null,
  creditPriceId: null,
  creditReady: false,
  soloPriceId: null,
  environment: "sandbox",
  paddleEnv: "sandbox",
  userId: null,
  email: null,
  planActive: false,
  planId: "free",
  credits: 0,
};

/**
 * What the browser needs to open Paddle's overlay checkout. The client token is
 * public by design (Paddle embeds it in the page), but the account id is only
 * returned to that signed-in account.
 */
export const getCheckoutSession = createServerFn({ method: "GET" }).handler(
  async (): Promise<CheckoutSession> => {
    const { config, missing } = readPaddleConfig();
    // The one-time credit price and the Solo price are optional, and only
    // useful with a client token.
    const creditPriceId = config ? readCreditPriceId() : null;
    const creditReady = Boolean(config && creditPriceId);
    const soloPriceId = config ? readSoloPriceId() : null;

    const user = await currentUser();
    if (!user) return { ...OFF, creditPriceId, creditReady, soloPriceId };

    if (!config) {
      noteMissing(missing, "pricing");
      return {
        ...OFF,
        creditPriceId,
        creditReady,
        soloPriceId,
        userId: user.id,
        email: user.email,
      };
    }

    const { getStore } = await import("~/lib/store");
    const store = getStore();
    const [billing, credits, creditsGranted] = await Promise.all([
      store.billing.find(user.id),
      store.credits.balance(user.id),
      store.credits.totalGranted(user.id),
    ]);

    return {
      configured: true,
      clientToken: config.clientToken,
      priceId: config.priceId,
      creditPriceId,
      creditReady,
      soloPriceId,
      environment: config.env === "live" ? "production" : "sandbox",
      paddleEnv: config.env,
      userId: user.id,
      email: user.email,
      planActive: billing?.active === true,
      planId: resolvePlan(billing, creditsGranted),
      credits,
    };
  },
);

export interface BillingStatus {
  configured: boolean;
  active: boolean;
  plan: StoredPlan;
  /** The plan the account is on right now, from the plans module. */
  planId: PlanId;
  /** Active tender slots the plan allows right now. */
  activeLimit: number;
  status: string;
  currentPeriodEnd: string | null;
  /** Tender credits on the account, they never expire. */
  credits: number;
}

/** Plan state and credit balance for the signed-in account, for the dashboard. */
export const getBillingStatus = createServerFn({ method: "GET" }).handler(
  async (): Promise<BillingStatus> => {
    const user = await currentUser();
    const idle: BillingStatus = {
      configured: false,
      active: false,
      plan: "none",
      planId: "free",
      activeLimit: 0,
      status: "none",
      currentPeriodEnd: null,
      credits: 0,
    };
    if (!user) return idle;

    const { getStore } = await import("~/lib/store");
    const store = getStore();
    // The balance is ours to report whether or not Paddle is configured.
    const [credits, creditsGranted] = await Promise.all([
      store.credits.balance(user.id),
      store.credits.totalGranted(user.id),
    ]);

    const { config, missing } = readPaddleConfig();
    if (!config) {
      noteMissing(missing, "dashboard");
      const planId = resolvePlan(null, creditsGranted);
      return { ...idle, planId, activeLimit: activeTenderLimit(planId, creditsGranted), credits };
    }

    const billing = await store.billing.find(user.id);
    const planId = resolvePlan(billing, creditsGranted);
    return {
      configured: true,
      active: billing?.active === true,
      plan: billing?.plan ?? "none",
      planId,
      activeLimit: activeTenderLimit(planId, creditsGranted),
      status: billing?.status ?? "none",
      currentPeriodEnd: billing?.currentPeriodEnd ?? null,
      credits,
    };
  },
);
