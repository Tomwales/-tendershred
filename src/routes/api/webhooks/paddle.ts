/**
 * POST /api/webhooks/paddle, Paddle Billing notifications.
 *
 * Every delivery is verified against Paddle-Signature before a single byte is
 * trusted. With PADDLE_WEBHOOK_SECRET (or the rest of the Paddle config)
 * missing, the route answers 503 and records nothing: fail closed.
 */

import { createFileRoute } from "@tanstack/react-router";

interface WebhookResponse {
  ok: boolean;
  handled?: string;
  duplicate?: boolean;
  ignored?: boolean;
  unmatched?: boolean;
  /** The account's credit balance after a one-time credit purchase. */
  credits?: number;
  error?: string;
}

function reply(body: WebhookResponse, status = 200): Response {
  return Response.json(body, { status });
}

export const Route = createFileRoute("/api/webhooks/paddle")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Loaded inside the handler so the node-only modules never reach the
        // browser bundle.
        const [
          { readCreditPriceId, readPaddleConfig },
          { mapPaddleEvent, verifyPaddleSignature },
          { getStore },
          { planForSubscription },
          { recordEvent },
        ] = await Promise.all([
          import("~/lib/billing/config"),
          import("~/lib/billing/webhook"),
          import("~/lib/store"),
          import("~/lib/plans"),
          import("~/lib/analytics/server"),
        ]);

        const { config, missing } = readPaddleConfig();
        if (!config) {
          console.warn(
            `[paddle] webhook refused: billing is not configured (missing ${missing.join(", ") || "PADDLE_ENV"})`,
          );
          return reply({ ok: false, error: "billing is not configured" }, 503);
        }

        // The signature covers the exact bytes Paddle sent, so read the body as
        // text before any parsing.
        const rawBody = await request.text();
        const check = verifyPaddleSignature(
          rawBody,
          request.headers.get("paddle-signature"),
          config.webhookSecret,
        );
        if (!check.ok) {
          console.warn(`[paddle] webhook refused: ${check.reason}`);
          return reply({ ok: false, error: "invalid signature" }, 401);
        }

        let payload: unknown;
        try {
          payload = JSON.parse(rawBody);
        } catch {
          console.warn("[paddle] webhook refused: body is not JSON");
          return reply({ ok: false, error: "invalid body" }, 400);
        }

        const mapped = mapPaddleEvent(payload, { creditPriceId: readCreditPriceId() });
        if (!mapped) {
          return reply({ ok: true, ignored: true });
        }

        const store = getStore();

        // Paddle retries; the same event id must not be applied twice. A credit
        // purchase is the exception: its grant is idempotent on the transaction
        // id, so it is applied below even on a repeat rather than skipped, a
        // buyer must never pay and end up with nothing.
        const fresh = await store.billing.claimEvent(mapped.eventId);
        if (!fresh && mapped.kind !== "credit") {
          return reply({ ok: true, duplicate: true, handled: mapped.eventType });
        }

        const { record } = mapped;
        let userId = record.userId;
        if (!userId && record.subscriptionId) {
          const existing = await store.billing.findBySubscription(record.subscriptionId);
          userId = existing?.userId ?? null;
        }

        if (!userId) {
          console.warn(
            `[paddle] ${mapped.eventType} ${mapped.eventId}: no account matched (subscription ${record.subscriptionId ?? "none"})`,
          );
          return reply({ ok: true, unmatched: true, handled: mapped.eventType });
        }

        const user = await store.users.findById(userId);
        if (!user) {
          console.warn(
            `[paddle] ${mapped.eventType} ${mapped.eventId}: account ${userId} does not exist`,
          );
          return reply({ ok: true, unmatched: true, handled: mapped.eventType });
        }

        // One-time Single Tender Pack: credits, never a plan. The grant is keyed
        // on the Paddle transaction id, so a repeated delivery of the same
        // payment adds nothing. It must never be keyed on the notification id:
        // a replay is delivered under a fresh notification id, which is exactly
        // how one payment used to end up as two credits.
        if (mapped.kind === "credit") {
          const transactionId = mapped.transactionId;
          if (!transactionId) {
            console.warn(
              `[paddle] ${mapped.eventType} ${mapped.eventId}: no transaction id, so no credit was granted (a key that changes per delivery would double-grant)`,
            );
            return reply({ ok: true, unmatched: true, handled: mapped.eventType });
          }
          const grant = await store.credits.grant(userId, {
            transactionId,
            quantity: mapped.quantity,
            priceId: record.priceId,
          });
          console.info(
            `[paddle] ${mapped.eventType} ${mapped.transactionId}: ${
              grant.granted ? `granted ${grant.quantity} credit(s)` : "already granted"
            } to account ${userId} → balance ${grant.balance}`,
          );
          // One payment completed: recorded once, on the first grant only.
          if (grant.granted) {
            await recordEvent(store, {
              name: "payment_completed",
              props: { kind: "credit" },
              userId,
            });
          }
          return reply({ ok: true, handled: mapped.eventType, credits: grant.balance });
        }

        const before = await store.billing.find(userId);
        const previousPlan = before?.active === true ? before.plan : "none";

        const state = await store.billing.upsert(userId, {
          // The plan module owns the plan names: Bid Pro ($499 a month) today,
          // Solo when PADDLE_SOLO_PRICE_ID is set.
          plan: planForSubscription(record.priceId),
          status: record.status,
          active: record.active,
          subscriptionId: record.subscriptionId,
          customerId: record.customerId,
          priceId: record.priceId,
          currentPeriodEnd: record.currentPeriodEnd,
        });

        console.info(
          `[paddle] ${mapped.eventType}: account ${userId} → plan ${state.plan}, status ${state.status}, active ${state.active}`,
        );

        // Subscription payment: a completed checkout for a monthly plan.
        if (mapped.eventType === "transaction.completed") {
          await recordEvent(store, {
            name: "payment_completed",
            props: { kind: "subscription" },
            userId,
          });
        }
        // Plan change: an active subscription that moved to Solo or Bid Pro.
        if (
          state.active &&
          state.plan !== previousPlan &&
          (state.plan === "solo" || state.plan === "bid_pro")
        ) {
          await recordEvent(store, {
            name: "plan_changed",
            props: { to: state.plan },
            userId,
          });
        }
        if (mapped.eventType === "subscription.canceled") {
          await recordEvent(store, { name: "subscription_canceled", userId });
        }
        return reply({ ok: true, handled: mapped.eventType });
      },
    },
  },
});
