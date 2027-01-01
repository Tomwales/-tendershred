import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { Info } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { LimitIconChip, limitCardClass } from "~/components/limit-card";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { track } from "~/lib/analytics/client";
import { getViewer } from "~/lib/auth/actions";
import type { Viewer } from "~/lib/auth/actions";
import { getBillingStatus, getCheckoutSession } from "~/lib/billing/actions";
import type { CheckoutSession } from "~/lib/billing/actions";
import { openPaddleCheckout } from "~/lib/billing/checkout";
import { PLANS } from "~/lib/plans";
import type { PlanId } from "~/lib/plans";
import { readPlanIntent } from "~/lib/plans/intent";
import type { PlanIntent } from "~/lib/plans/intent";
import { breadcrumbJsonLd, seoHead } from "~/lib/seo";

export const Route = createFileRoute("/pricing")({
  // `?plan=solo` highlights a card and rides along to sign-up. It never grants a
  // plan: the plan an account is on comes only from the billing record.
  validateSearch: (search: Record<string, unknown>): { plan?: PlanIntent } => {
    const plan = readPlanIntent(search.plan);
    return plan ? { plan } : {};
  },
  head: () =>
    seoHead({
      path: "/pricing",
      title: "Pricing: Free, $49 once, $199 or $499 a month | TenderShred",
      description:
        "Free to try in the demo, $49 once for one tender, $199 a month for Solo with up to 5 active tenders, or $499 a month for the Bid Pro Workspace with up to 15. Single-user workspace, prices in USD.",
      og: true,
      jsonLd: [breadcrumbJsonLd("/pricing", "Pricing")],
    }),
  component: PricingPage,
});

/**
 * The $49 confirmation. Kept apart from `notice`, which carries the plan
 * wording and checkout errors, so the one-time pack is never described as
 * starting a subscription.
 */
type CreditConfirm =
  | { phase: "waiting"; completed: boolean }
  | { phase: "granted"; balance: number; gained: number }
  | { phase: "stalled"; completed: boolean };

/** The webhook lands a moment after checkout closes: watch for it for 30s. */
const CREDIT_POLL_MS = 2000;
const CREDIT_POLL_TRIES = 15;
/** How long the granted credit panel stays up before the buyer is moved on. */
const GRANTED_HOLD_MS = 1500;

/** Short plan labels for buttons and notices. */
const PLAN_LABEL: Record<PlanId, string> = {
  free: "Free",
  single: "Single Tender Pack",
  solo: "Solo",
  bid_pro: "Bid Pro",
};

/** Yearly and per-active-tender figures, derived from the plans module. */
function yearlyLine(plan: "solo" | "bid_pro"): string {
  const price = PLANS[plan].priceUsd;
  const slots = PLANS[plan].activeTenders;
  const yearly = (price * 12).toLocaleString("en-US");
  const perSlot = Math.round(price / slots);
  return `$${yearly}/year: about $${perSlot} per active tender per month when all ${slots} slots are in use.`;
}

function PricingPage() {
  const navigate = useNavigate();
  const { plan: planIntent } = Route.useSearch();
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [session, setSession] = useState<CheckoutSession | null>(null);
  const [busyFor, setBusyFor] = useState<"credit" | "solo" | "pro" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creditConfirm, setCreditConfirm] = useState<CreditConfirm | null>(null);
  const confirmRef = useRef<HTMLElement | null>(null);
  // `checkout.completed` and `checkout.closed` can both arrive for one payment,
  // so the 30s credit poll is started once per checkout attempt.
  const creditWatchStarted = useRef(false);
  // The granted-credit hold timer, cleared if the page goes away first.
  const redirectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimer.current) clearTimeout(redirectTimer.current);
    };
  }, []);

  // Bring the confirmation into view the moment checkout closes.
  useEffect(() => {
    if (!creditConfirm) return;
    confirmRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [creditConfirm]);

  useEffect(() => {
    let alive = true;
    void getViewer().then((result) => {
      if (alive) setViewer(result.user);
    });
    void getCheckoutSession().then((result) => {
      if (alive) setSession(result);
    });
    return () => {
      alive = false;
    };
  }, []);

  /** The webhook lands a moment after checkout closes; watch for it briefly. */
  async function waitForPlan(label: string): Promise<void> {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      try {
        const status = await getBillingStatus();
        if (status.active) {
          setSession((current) => (current ? { ...current, planActive: true } : current));
          setNotice(`${label} active. Billing is now attached to this account.`);
          // The plan is live: land the buyer on their dashboard with the receipt line.
          void navigate({ to: "/dashboard", search: { paid: "plan" } });
          return;
        }
      } catch {
        // Keep waiting; the webhook may still be in flight.
      }
    }
    setNotice("Payment received. The plan badge appears on your dashboard within a minute.");
  }

  /** Start a monthly subscription: Solo ($199) or Bid Pro ($499). */
  async function onSubscribe(which: "solo" | "pro"): Promise<void> {
    if (busyFor || !session?.configured) return;
    const priceId = which === "solo" ? session.soloPriceId : session.priceId;
    if (!session.clientToken || !priceId || !session.userId) return;
    const label = PLAN_LABEL[which === "solo" ? "solo" : "bid_pro"];
    setBusyFor(which);
    setNotice(null);
    track("checkout_started", { plan: which === "solo" ? "solo" : "bid_pro" });
    try {
      await openPaddleCheckout({
        clientToken: session.clientToken,
        priceId,
        environment: session.environment,
        userId: session.userId,
        email: session.email,
        onCompleted: () => {
          setNotice(`Payment received. Activating your ${label} plan…`);
          void waitForPlan(label);
        },
      });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Checkout could not be opened.");
    } finally {
      setBusyFor(null);
    }
  }

  /** The webhook grants the credit a moment after checkout closes. */
  async function waitForCredit(before: number, completed: boolean): Promise<void> {
    setCreditConfirm({ phase: "waiting", completed });
    for (let attempt = 0; attempt < CREDIT_POLL_TRIES; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, CREDIT_POLL_MS));
      try {
        const next = await getCheckoutSession();
        if (next.credits > before) {
          setSession(next);
          setCreditConfirm({
            phase: "granted",
            balance: next.credits,
            gained: next.credits - before,
          });
          // Let the buyer read the confirmation, then move them to the dashboard.
          if (redirectTimer.current) clearTimeout(redirectTimer.current);
          redirectTimer.current = setTimeout(() => {
            redirectTimer.current = null;
            void navigate({ to: "/dashboard", search: { paid: "credit" } });
          }, GRANTED_HOLD_MS);
          return;
        }
      } catch {
        // Keep waiting; the webhook may still be in flight.
      }
    }
    setCreditConfirm({ phase: "stalled", completed });
  }

  /** Start the credit watch once per checkout, whichever event arrives first. */
  function startCreditWatch(before: number, completed: boolean): void {
    if (creditWatchStarted.current) return;
    creditWatchStarted.current = true;
    void waitForCredit(before, completed);
  }

  async function onBuyCredit(): Promise<void> {
    if (busyFor || !session?.configured || !session.creditPriceId) return;
    if (!session.clientToken || !session.userId) return;
    const before = session.credits;
    creditWatchStarted.current = false;
    setBusyFor("credit");
    setNotice(null);
    setCreditConfirm(null);
    track("checkout_started", { plan: "single" });
    try {
      await openPaddleCheckout({
        clientToken: session.clientToken,
        priceId: session.creditPriceId,
        environment: session.environment,
        userId: session.userId,
        email: session.email,
        onCompleted: () => {
          startCreditWatch(before, true);
        },
        // The overlay can close without `checkout.completed` reaching the page;
        // watch for the credit anyway rather than leaving the buyer with silence.
        onClosed: () => {
          startCreditWatch(before, false);
        },
      });
    } catch (error) {
      creditWatchStarted.current = false;
      setCreditConfirm(null);
      setNotice(error instanceof Error ? error.message : "Checkout could not be opened.");
    } finally {
      setBusyFor(null);
    }
  }

  const planActive = session?.planActive === true;
  const activePlan: PlanId = session?.planId ?? "free";
  // The button stays disabled until a paid $49 transaction would really become a
  // credit on the account: Paddle configured and the one-time price known.
  const creditOpen = session?.creditReady === true;
  const canBuyCredit = Boolean(viewer && creditOpen);
  const credits = session?.credits ?? 0;
  // Solo is only buyable once its Paddle price is set (PADDLE_SOLO_PRICE_ID).
  const soloPriceId = session?.soloPriceId ?? null;
  // soloPriceId is only returned when Paddle is configured, so it alone says
  // whether Solo can be bought; `configured` is false for signed-out visitors
  // and must not hide the "Create an account" path.
  const soloOpen = Boolean(soloPriceId);
  const canSubscribe = Boolean(viewer && session?.configured && !planActive);

  const single = PLANS.single;
  const solo = PLANS.solo;
  const bidPro = PLANS.bid_pro;

  return (
    <div className="min-h-dvh bg-paper text-ink selection:bg-brand/20">
      <SiteHeader viewer={viewer} active="pricing" />

      <main className="mx-auto max-w-7xl px-5 pb-24 pt-14 sm:px-8">
        <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
          Pricing // four plans
        </p>
        <h1 className="mt-4 text-balance text-4xl font-semibold leading-[1.05] tracking-tight text-ink sm:text-5xl">
          Start free, then pay for the tenders you run.
        </h1>
        <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-body">
          The demo and the sample export are free. Buy one tender for ${single.priceUsd} once, or
          run a pipeline on Solo (${solo.priceUsd} a month, up to {solo.activeTenders} active
          tenders) or Bid Pro Workspace (${bidPro.priceUsd} a month, up to {bidPro.activeTenders}).
          Every plan uses the same deterministic engine: no per-seat maths.
        </p>

        <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {/* Card 1: Free */}
          <section className="flex flex-col rounded-[2px] border border-ink bg-paper p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-mono text-[12px] uppercase tracking-[0.24em] text-strong">
                {PLANS.free.name}
              </h2>
              <span className="rounded-[2px] border border-rule px-2 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-body">
                No card needed
              </span>
            </div>

            <p className="mt-5 flex items-baseline gap-2">
              <span className="font-mono text-4xl font-semibold tracking-tight text-ink">$0</span>
              <span className="font-mono text-[12px] uppercase tracking-[0.16em] text-soft">
                free
              </span>
            </p>

            <p className="mt-3 text-[13px] leading-relaxed text-body">
              Best for trying TenderShred on a real tender before you buy anything: paste a tender
              or drop a PDF and read the matrix in the demo.
            </p>

            <ul className="mt-5 flex-1 space-y-2 text-[13px] leading-relaxed text-body">
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>Full compliance matrix in the live demo, no account needed</span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>Sample export straight from the demo</span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>No saved projects and no full exports on this plan</span>
              </li>
            </ul>

            <div className="mt-6">
              <Link
                to="/"
                className="btn btn-primary btn-md"
              >
                Open the free demo
              </Link>
              <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-soft">
                No account, no email address
              </p>
            </div>
          </section>

          {/* Card 2: Single Tender Pack */}
          <section
            className={`flex flex-col rounded-[2px] border bg-paper p-5 ${
              planIntent === "single" ? "border-brand ring-1 ring-brand" : "border-ink"
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-mono text-[12px] uppercase tracking-[0.24em] text-strong">
                {single.name}
              </h2>
              <span className="rounded-[2px] border border-rule px-2 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-body">
                One-time credit
              </span>
            </div>

            <p className="mt-5 flex items-baseline gap-2">
              <span className="font-mono text-4xl font-semibold tracking-tight text-ink">
                ${single.priceUsd}
              </span>
              <span className="font-mono text-[12px] uppercase tracking-[0.16em] text-soft">
                one-time
              </span>
            </p>

            <p className="mt-3 text-[13px] leading-relaxed text-body">
              Best for testing TenderShred on a real tender, or bidding on an occasional
              opportunity without a monthly commitment.
            </p>

            <ul className="mt-5 flex-1 space-y-2 text-[13px] leading-relaxed text-body">
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>
                  One full tender shred and compliance matrix (verbatim quotes, deterministic
                  parsing)
                </span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>One active tender per credit</span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>Evidence library matching, coverage scoring and gap list</span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>Excel, Word and Markdown exports, and the executive summary</span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>Processed via Paddle, USD, one-time payment, no recurring charge</span>
              </li>
            </ul>

            {viewer ? (
              <p className="mt-5 flex flex-wrap items-baseline gap-x-2 rounded-[2px] border border-ink bg-paper px-3 py-2 font-mono text-[11px] uppercase tracking-[0.14em] text-body">
                Credits on this account:
                <span className="text-brand">{session ? credits : "…"}</span>
                <span className="normal-case tracking-normal text-soft">
                  one credit = one tender saved to a project · they never expire
                </span>
              </p>
            ) : null}

            <div className="mt-6">
              {canBuyCredit ? (
                <button
                  type="button"
                  onClick={() => void onBuyCredit()}
                  disabled={busyFor !== null}
                  className="btn btn-primary btn-md"
                >
                  {busyFor === "credit"
                    ? "Opening checkout…"
                    : `Buy 1 Tender Credit · $${single.priceUsd}`}
                </button>
              ) : creditOpen ? (
                <Link
                  to="/signup"
                  search={{ plan: "single" }}
                  className="btn btn-tint btn-md"
                >
                  Buy 1 Tender Credit · ${single.priceUsd}
                </Link>
              ) : (
                <button
                  type="button"
                  disabled
                  className="btn btn-primary btn-md"
                >
                  Buy 1 Tender Credit · ${single.priceUsd}
                </button>
              )}
              {creditOpen ? (
                <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-soft">
                  Secure checkout by Paddle · one payment, no renewal
                </p>
              ) : (
                <p className="mt-2 text-[12px] leading-relaxed text-soft">
                  Credit checkout is not open yet.
                </p>
              )}
            </div>
          </section>

          {/* Card 3: Solo */}
          <section
            className={`flex flex-col rounded-[2px] border bg-paper p-5 ${
              planIntent === "solo" ? "border-brand ring-1 ring-brand" : "border-ink"
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-mono text-[12px] uppercase tracking-[0.24em] text-strong">
                {solo.name}
              </h2>
              <span className="rounded-[2px] border border-rule px-2 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-body">
                Small pipeline
              </span>
            </div>

            <p className="mt-5 flex items-baseline gap-2">
              <span className="font-mono text-4xl font-semibold tracking-tight text-ink">
                ${solo.priceUsd}
              </span>
              <span className="font-mono text-[12px] uppercase tracking-[0.16em] text-soft">
                / month
              </span>
            </p>

            <p className="mt-3 text-[13px] leading-relaxed text-body">
              Best for a bid manager running a handful of tenders at once without a full pipeline.
            </p>

            <p className="mt-3 font-mono text-[11px] leading-relaxed tracking-[0.06em] text-soft">
              {yearlyLine("solo")}
            </p>

            <ul className="mt-5 flex-1 space-y-2 text-[13px] leading-relaxed text-body">
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>
                  Deterministic parsing on PDF, DOCX and TXT (same tender = same matrix)
                </span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>Full compliance matrix with verbatim quotes</span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>Evidence library and 0–100% coverage scoring</span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>Risk-ranked gap list and response outline export</span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>Executive summary on every project</span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>Up to {solo.activeTenders} active tenders in the workspace</span>
              </li>
            </ul>

            <div className="mt-6">
              {!soloOpen ? (
                <>
                  <button
                    type="button"
                    disabled
                    className="btn btn-primary btn-md"
                  >
                    Start Solo · ${solo.priceUsd}/mo
                  </button>
                  <p className="mt-2 text-[12px] leading-relaxed text-soft">
                    Solo checkout is not open yet. Solo cannot be bought until its Paddle price is
                    set up.
                  </p>
                </>
              ) : canSubscribe ? (
                <>
                  <button
                    type="button"
                    onClick={() => void onSubscribe("solo")}
                    disabled={busyFor !== null}
                    className="btn btn-primary btn-md"
                  >
                    {busyFor === "solo" ? "Opening checkout…" : `Start Solo · $${solo.priceUsd}/mo`}
                  </button>
                  <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-soft">
                    Secure checkout by Paddle · cancel anytime
                  </p>
                </>
              ) : activePlan === "solo" ? (
                <p className="mt-1 inline-flex items-center gap-2 rounded-full border border-brand bg-tint px-3 py-2 font-mono text-[11px] uppercase tracking-[0.16em] text-brand">
                  <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-brand" />
                  Solo active
                </p>
              ) : viewer ? (
                <Link
                  to="/dashboard"
                  className="btn btn-primary btn-md"
                >
                  Open dashboard
                </Link>
              ) : (
                <Link
                  to="/signup"
                  search={{ plan: "solo" }}
                  className="btn btn-primary btn-md"
                >
                  Create an account
                </Link>
              )}
            </div>
          </section>

          {/* Card 4: Bid Pro Workspace */}
          <section
            className={`flex flex-col rounded-[2px] border bg-paper p-5 ${
              planIntent === "bid_pro" ? "border-brand ring-2 ring-brand" : "border-brand"
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-mono text-[12px] uppercase tracking-[0.24em] text-strong">
                {bidPro.name}
              </h2>
              <span className="rounded-full border border-brand bg-tint px-2 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-brand">
                Most popular · Full pipeline
              </span>
            </div>

            <p className="mt-5 flex items-baseline gap-2">
              <span className="font-mono text-4xl font-semibold tracking-tight text-ink">
                ${bidPro.priceUsd}
              </span>
              <span className="font-mono text-[12px] uppercase tracking-[0.16em] text-soft">
                / month
              </span>
            </p>

            <p className="mt-3 text-[13px] leading-relaxed text-body">
              Best for a dedicated bid lead or solo consultant running a steady pipeline of up to{" "}
              {bidPro.activeTenders} active tenders at once.
            </p>

            <p className="mt-3 font-mono text-[11px] leading-relaxed tracking-[0.06em] text-soft">
              {yearlyLine("bid_pro")}
            </p>

            <ul className="mt-5 flex-1 space-y-2 text-[13px] leading-relaxed text-body">
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>
                  Deterministic parsing on PDF, DOCX and TXT (same tender = same matrix)
                </span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>Full compliance matrix with verbatim quotes</span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>Evidence library and 0–100% coverage scoring</span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>Risk-ranked gap list and response outline export</span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>Executive summary on every project</span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>Up to {bidPro.activeTenders} active tenders in the workspace</span>
              </li>
            </ul>

            <div className="mt-6">
              {canSubscribe ? (
                <>
                  <button
                    type="button"
                    onClick={() => void onSubscribe("pro")}
                    disabled={busyFor !== null}
                    className="btn btn-primary btn-md"
                  >
                    {busyFor === "pro"
                      ? "Opening checkout…"
                      : `Start Bid Pro · $${bidPro.priceUsd}/mo`}
                  </button>
                  <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-soft">
                    Secure checkout by Paddle · cancel anytime
                  </p>
                  <p className="mt-3">
                    <Link
                      to="/dashboard"
                      className="font-mono text-[11px] uppercase tracking-[0.14em] text-soft underline decoration-rule underline-offset-4 transition hover:text-ink"
                    >
                      Open dashboard
                    </Link>
                  </p>
                </>
              ) : activePlan === "bid_pro" ? (
                <p className="mt-1 inline-flex items-center gap-2 rounded-full border border-brand bg-tint px-3 py-2 font-mono text-[11px] uppercase tracking-[0.16em] text-brand">
                  <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-brand" />
                  Bid Pro active
                </p>
              ) : viewer ? (
                <Link
                  to="/dashboard"
                  className="btn btn-primary btn-md"
                >
                  Open dashboard
                </Link>
              ) : (
                <Link
                  to="/signup"
                  search={{ plan: "bid_pro" }}
                  className="btn btn-primary btn-md"
                >
                  Create an account
                </Link>
              )}
            </div>
          </section>
        </div>

        {creditConfirm ? (
          <section
            ref={confirmRef}
            role="status"
            aria-live="polite"
            className="mt-6 max-w-2xl rounded-[2px] border border-brand bg-tint p-5"
          >
            <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.24em] text-brand">
              <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-brand" />
              {creditConfirm.phase === "stalled" && !creditConfirm.completed
                ? "Checking your payment"
                : "Payment received"}
            </p>

            {creditConfirm.phase === "granted" ? (
              <>
                <p className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-mono text-4xl font-semibold tracking-tight text-ink">
                    {creditConfirm.balance}
                  </span>
                  <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-brand">
                    tender credit{creditConfirm.balance === 1 ? "" : "s"} on this account
                  </span>
                </p>
                <p className="mt-3 text-[13px] leading-relaxed text-strong">
                  Your ${single.priceUsd} {single.name} added{" "}
                  {creditConfirm.gained === 1
                    ? "one tender credit"
                    : `${creditConfirm.gained} tender credits`}
                  . One credit shreds one tender saved to a project, and credits never expire.
                </p>
                <p className="mt-2 font-mono text-[10px] uppercase leading-relaxed tracking-[0.14em] text-soft">
                  One-time payment · this does not start or change a Solo or Bid Pro subscription
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link
                    to="/"
                    className="btn btn-primary btn-md"
                  >
                    Shred a tender
                  </Link>
                  <Link
                    to="/dashboard"
                    className="btn btn-tint btn-md"
                  >
                    Go to dashboard
                  </Link>
                </div>
              </>
            ) : creditConfirm.phase === "waiting" ? (
              <>
                <p className="mt-3 text-[13px] leading-relaxed text-strong">
                  {creditConfirm.completed
                    ? "Adding your tender credit to this account…"
                    : "Checking this account for a new tender credit…"}
                </p>
                <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-soft">
                  Checking for the credit · up to 30 seconds
                </p>
              </>
            ) : (
              <>
                <p className="mt-3 text-[13px] leading-relaxed text-strong">
                  {creditConfirm.completed
                    ? "Your payment went through, but no new tender credit has appeared on this account yet. The credit is tied to your Paddle transaction, so it is not lost. The confirmation can take a minute to arrive."
                    : "No new tender credit has appeared on this account yet. If you completed a payment it can take a minute to land; if you closed the checkout without paying, nothing was added."}
                </p>
                <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.14em]">
                  <a
                    href="/pricing"
                    className="text-brand underline decoration-brand underline-offset-4 transition hover:text-brand-hover"
                  >
                    Refresh this page
                  </a>
                  <span className="ml-2 normal-case tracking-normal text-soft">
                    to check the balance again
                  </span>
                </p>
              </>
            )}
          </section>
        ) : null}

        <section className={`mt-10 max-w-2xl ${limitCardClass}`}>
          <div className="flex items-center gap-3">
            <LimitIconChip icon={Info} />
            <h2 className="font-mono text-[12px] uppercase tracking-[0.24em] text-strong">
              What TenderShred is not
            </h2>
          </div>
          <p className="mt-4 text-[14px] leading-relaxed text-body">
            Not a tender discovery service: you bring the document. Not an authoring tool: it
            gives you the matrix, coverage and gap analysis and an outline; you write the bid. And
            each account is a single-user workspace (one seat, with no shared multi-user seats or
            SSO yet), which is why Solo and Bid Pro suit a lead bid manager or a specialist rather
            than a multi-seat enterprise suite.
          </p>
        </section>

        <p className="mt-8 max-w-2xl font-mono text-[11px] leading-relaxed tracking-[0.06em] text-soft">
          Prices are in US dollars: Free covers the demo and the sample export, ${single.priceUsd}{" "}
          once buys a Single Tender Pack, ${solo.priceUsd} a month is Solo (up to{" "}
          {solo.activeTenders} active tenders), and ${bidPro.priceUsd} a month is the Bid Pro
          Workspace (up to {bidPro.activeTenders}). The active tender count for a workspace is shown
          on its dashboard.
        </p>

        {notice ? (
          <p
            role="status"
            className="mt-3 max-w-2xl rounded-[2px] border border-tint-border bg-tint px-3 py-2 font-mono text-[11px] leading-relaxed text-brand"
          >
            {notice}
          </p>
        ) : null}
      </main>

      <SiteFooter maxWidth="max-w-7xl" />
    </div>
  );
}
