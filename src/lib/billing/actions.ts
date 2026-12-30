/**
 * Billing server functions.
 *
 * Both read the environment at request time, so switching Paddle on is a secret
 * change and not a deploy. When any Paddle value is missing the answer is
 * "billing is off" and the UI keeps its pre-billing behaviour.
 */

import { createServerFn } from "@tanstack/react-start";

import { currentUser } from "~/lib/auth/session";
import { readCreditPriceId, readPaddleConfig } from "~/lib/billing/config";
import type { PaddleEnvironment } from "~/lib/billing/config";
import type { StoredPlan } from "~/lib/plans";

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
  /** Paddle.js spelling: "sandbox" | "production". */
  environment: "sandbox" | "production";
  paddleEnv: PaddleEnvironment;
  userId: string | null;
  email: string | null;
  planActive: boolean;
  /** Tender credits on this account; 0 when signed out or none bought. */
  credits: number;
}

const OFF: CheckoutSession = {
  configured: false,
  clientToken: null,
  priceId: null,
  creditPriceId: null,
  creditReady: false,
  environment: "sandbox",
  paddleEnv: "sandbox",
  userId: null,
  email: null,
  planActive: false,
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
    // The one-time credit price is optional, and only useful with a client token.
    const creditPriceId = config ? readCreditPriceId() : null;
    const creditReady = Boolean(config && creditPriceId);

    const user = await currentUser();
    if (!user) return { ...OFF, creditPriceId, creditReady };

    if (!config) {
      noteMissing(missing, "pricing");
      return { ...OFF, creditPriceId, creditReady, userId: user.id, email: user.email };
    }

    const { getStore } = await import("~/lib/store");
    const store = getStore();
    const [billing, credits] = await Promise.all([
      store.billing.find(user.id),
      store.credits.balance(user.id),
    ]);

    return {
      configured: true,
      clientToken: config.clientToken,
      priceId: config.priceId,
      creditPriceId,
      creditReady,
      environment: config.env === "live" ? "production" : "sandbox",
      paddleEnv: config.env,
      userId: user.id,
      email: user.email,
      planActive: billing?.active === true,
      credits,
    };
  },
);

export interface BillingStatus {
  configured: boolean;
  active: boolean;
  plan: StoredPlan;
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
      status: "none",
      currentPeriodEnd: null,
      credits: 0,
    };
    if (!user) return idle;

    const { getStore } = await import("~/lib/store");
    const store = getStore();
    // The balance is ours to report whether or not Paddle is configured.
    const credits = await store.credits.balance(user.id);

    const { config, missing } = readPaddleConfig();
    if (!config) {
      noteMissing(missing, "dashboard");
      return { ...idle, credits };
    }

    const billing = await store.billing.find(user.id);
    return {
      configured: true,
      active: billing?.active === true,
      plan: billing?.plan ?? "none",
      status: billing?.status ?? "none",
      currentPeriodEnd: billing?.currentPeriodEnd ?? null,
      credits,
    };
  },
);
