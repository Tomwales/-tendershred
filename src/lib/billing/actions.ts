/**
 * Billing server functions.
 *
 * Both read the environment at request time, so switching Paddle on is a secret
 * change and not a deploy. When any Paddle value is missing the answer is
 * "billing is off" and the UI keeps its pre-billing behaviour.
 */

import { createServerFn } from "@tanstack/react-start";

import { currentUser, requireUser } from "~/lib/auth/session";
import {
  paddleApiBase,
  readCreditPriceId,
  readPaddleApiKey,
  readPaddleConfig,
  readSoloPriceId,
} from "~/lib/billing/config";
import type { PaddleEnvironment } from "~/lib/billing/config";
import { buildChangePlanRequest, changeDirection, readChangePlanTarget } from "~/lib/billing/change-plan";
import type { ChangePlanTarget } from "~/lib/billing/change-plan";
import { PLANS, activeTenderLimit, resolvePlan } from "~/lib/plans";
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
  /** True when PADDLE_API_KEY is set, so the plan card may offer Change plan. */
  canChangePlan: boolean;
  /** True when the billing record carries a Paddle subscription id to change. */
  hasSubscription: boolean;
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
      canChangePlan: false,
      hasSubscription: false,
    };
    if (!user) return idle;

    const { getStore } = await import("~/lib/store");
    const store = getStore();
    // The balance is ours to report whether or not Paddle is configured.
    const [credits, creditsGranted, billing] = await Promise.all([
      store.credits.balance(user.id),
      store.credits.totalGranted(user.id),
      store.billing.find(user.id),
    ]);
    const canChangePlan = readPaddleApiKey() !== null;
    const hasSubscription = Boolean(billing?.subscriptionId);

    const { config, missing } = readPaddleConfig();
    if (!config) {
      noteMissing(missing, "dashboard");
      const planId = resolvePlan(null, creditsGranted);
      return {
        ...idle,
        planId,
        activeLimit: activeTenderLimit(planId, creditsGranted),
        credits,
        canChangePlan,
        hasSubscription,
      };
    }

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
      canChangePlan,
      hasSubscription,
    };
  },
);

export interface ChangePlanResult {
  ok: boolean;
  error?: string;
  /** Plain note when Paddle accepted the request; the plan updates on the webhook. */
  message?: string;
}

/**
 * Ask Paddle to move the account's subscription to Solo or Bid Pro.
 *
 * The plan shown to the account is written only by the webhook from Paddle's
 * own event, so this never touches the billing record. Refuses, with no
 * network call, when PADDLE_API_KEY is unset or the account has no subscription.
 */
export const changePlan = createServerFn({ method: "POST" })
  .validator((input: unknown): { plan: ChangePlanTarget | null } => {
    const raw = (typeof input === "object" && input !== null ? input : {}) as { plan?: unknown };
    return { plan: readChangePlanTarget(raw.plan) };
  })
  .handler(async ({ data }): Promise<ChangePlanResult> => {
    const user = await requireUser();
    if (!data.plan) return { ok: false, error: "Choose Solo or Bid Pro." };

    const apiKey = readPaddleApiKey();
    if (!apiKey) {
      return {
        ok: false,
        error:
          "Changing plan from the dashboard is not switched on yet. Choose the plan you want on the pricing page.",
      };
    }

    const { getStore } = await import("~/lib/store");
    const store = getStore();
    const [billing, creditsGranted] = await Promise.all([
      store.billing.find(user.id),
      store.credits.totalGranted(user.id),
    ]);
    if (!billing?.subscriptionId) {
      return {
        ok: false,
        error: "This account has no subscription to change. Start a plan on the pricing page.",
      };
    }

    const current = resolvePlan(billing, creditsGranted);
    const direction = changeDirection(current, data.plan);
    if (direction === null) {
      if (current === data.plan) {
        return { ok: false, error: `This account is already on ${PLANS[data.plan].name}.` };
      }
      return {
        ok: false,
        error:
          "Changing plan from the dashboard needs an active Solo or Bid Pro subscription. Choose a plan on the pricing page.",
      };
    }

    const { config } = readPaddleConfig();
    const targetPriceId =
      data.plan === "solo" ? readSoloPriceId() : (config?.priceId ?? null);
    if (!targetPriceId) {
      return {
        ok: false,
        error: `The ${PLANS[data.plan].name} price is not set up yet. Nothing was changed.`,
      };
    }

    const request = buildChangePlanRequest(
      paddleApiBase(apiKey),
      billing.subscriptionId,
      targetPriceId,
      direction,
    );
    let response: Response;
    try {
      response = await fetch(request.url, {
        method: request.method,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(request.body),
      });
    } catch {
      return { ok: false, error: "Paddle could not be reached. Nothing was changed on this account." };
    }
    if (!response.ok) {
      return {
        ok: false,
        error: "Paddle did not accept the plan change. Nothing was changed on this account.",
      };
    }

    return {
      ok: true,
      message:
        direction === "upgrade"
          ? `Upgrade to ${PLANS[data.plan].name} requested. Your plan updates here once Paddle confirms the payment, usually within a minute.`
          : `Downgrade to ${PLANS[data.plan].name} requested. Your plan updates here once Paddle confirms it; the prorated difference is applied at the next renewal.`,
    };
  });
