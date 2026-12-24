import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { Info } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { LimitIconChip, limitCardClass } from "~/components/limit-card";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { getViewer } from "~/lib/auth/actions";
import type { Viewer } from "~/lib/auth/actions";
import { getBillingStatus, getCheckoutSession } from "~/lib/billing/actions";
import type { CheckoutSession } from "~/lib/billing/actions";
import { openPaddleCheckout } from "~/lib/billing/checkout";
import { breadcrumbJsonLd, seoHead } from "~/lib/seo";

export const Route = createFileRoute("/pricing")({
  head: () =>
    seoHead({
      path: "/pricing",
      title: "Pricing: $49 per tender or $499 per month | TenderShred",
      description:
        "One tender credit for $49, or the Bid Pro Workspace at $499 per month for up to 15 active tenders. Single-user workspace, prices in USD, sold through Paddle.",
      og: true,
      jsonLd: [breadcrumbJsonLd("/pricing", "Pricing")],
    }),
  component: PricingPage,
});

/**
 * The $49 confirmation. Kept apart from `notice`, which carries the $499 plan
 * wording and checkout errors, so the one-time pack is never described as
 * starting the Bid Pro plan.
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

function PricingPage() {
  const navigate = useNavigate();
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [session, setSession] = useState<CheckoutSession | null>(null);
  const [busyFor, setBusyFor] = useState<"credit" | "pro" | null>(null);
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
  async function waitForPlan(): Promise<void> {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      try {
        const status = await getBillingStatus();
        if (status.active) {
          setSession((current) => (current ? { ...current, planActive: true } : current));
          setNotice("Bid Pro plan active. Billing is now attached to this account.");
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

  async function onSubscribe(): Promise<void> {
    if (busyFor || !session?.configured) return;
    if (!session.clientToken || !session.priceId || !session.userId) return;
    setBusyFor("pro");
    setNotice(null);
    try {
      await openPaddleCheckout({
        clientToken: session.clientToken,
        priceId: session.priceId,
        environment: session.environment,
        userId: session.userId,
        email: session.email,
        onCompleted: () => {
          setNotice("Payment received. Activating your Bid Pro plan…");
          void waitForPlan();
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

  const canSubscribe = Boolean(viewer && session?.configured && !session.planActive);
  const planActive = session?.planActive === true;
  // The button stays disabled until a paid $49 transaction would really become a
  // credit on the account: Paddle configured and the one-time price known.
  const creditOpen = session?.creditReady === true;
  const canBuyCredit = Boolean(viewer && creditOpen);
  const credits = session?.credits ?? 0;

  return (
    <div className="min-h-dvh bg-paper text-ink selection:bg-brand/20">
      <SiteHeader viewer={viewer} active="pricing" />

      <main className="mx-auto max-w-5xl px-5 pb-24 pt-14 sm:px-8">
        <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
          Pricing // two ways in
        </p>
        <h1 className="mt-4 text-balance text-4xl font-semibold leading-[1.05] tracking-tight text-ink sm:text-5xl">
          One tender, or the
          <br />
          whole pipeline.
        </h1>
        <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-body">
          Pay once for a single tender, or run a steady pipeline in a workspace. Both use the same
          deterministic engine: no AI, no per-seat maths.
        </p>

        <div className="mt-10 grid gap-4 md:grid-cols-2">
          {/* Card 1: Single Tender Pack */}
          <section className="flex flex-col rounded-[2px] border border-ink bg-paper p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-mono text-[12px] uppercase tracking-[0.24em] text-strong">
                Single Tender Pack
              </h2>
              <span className="rounded-[2px] border border-rule px-2 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-body">
                One-time credit
              </span>
            </div>

            <p className="mt-5 flex items-baseline gap-2">
              <span className="font-mono text-4xl font-semibold tracking-tight text-ink">
                $49
              </span>
              <span className="font-mono text-[12px] uppercase tracking-[0.16em] text-soft">
                one-time
              </span>
            </p>

            <p className="mt-3 max-w-md text-[13px] leading-relaxed text-body">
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
                <span>Evidence library matching, coverage scoring and gap list</span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>Response outline export and executive summary</span>
              </li>
              <li className="flex gap-2">
                <span aria-hidden className="text-brand">
                  ·
                </span>
                <span>
                  Processed via Paddle, USD, one-time payment, no recurring charge
                </span>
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
                  {busyFor === "credit" ? "Opening checkout…" : "Buy 1 Tender Credit · $49"}
                </button>
              ) : creditOpen ? (
                <Link
                  to="/signup"
                  className="btn btn-tint btn-md"
                >
                  Buy 1 Tender Credit · $49
                </Link>
              ) : (
                <button
                  type="button"
                  disabled
                  className="btn btn-primary btn-md"
                >
                  Buy 1 Tender Credit · $49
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

          {/* Card 2: Bid Pro Workspace */}
          <section className="flex flex-col rounded-[2px] border border-brand bg-paper p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-mono text-[12px] uppercase tracking-[0.24em] text-strong">
                Bid Pro Workspace
              </h2>
              <span className="rounded-full border border-brand bg-tint px-2 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-brand">
                Most popular · Full pipeline
              </span>
            </div>

            <p className="mt-5 flex items-baseline gap-2">
              <span className="font-mono text-4xl font-semibold tracking-tight text-ink">
                $499
              </span>
              <span className="font-mono text-[12px] uppercase tracking-[0.16em] text-soft">
                / month
              </span>
            </p>

            <p className="mt-3 max-w-md text-[13px] leading-relaxed text-body">
              Best for a dedicated bid lead or solo consultant running a steady pipeline of up to
              15 active tenders at once.
            </p>

            <p className="mt-3 font-mono text-[11px] leading-relaxed tracking-[0.06em] text-soft">
              $5,988/year: about $33 per active tender per month when all 15 slots are in use.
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
                <span>Up to 15 active tenders in the workspace</span>
              </li>
            </ul>

            <div className="mt-6">
              {canSubscribe ? (
                <>
                  <button
                    type="button"
                    onClick={() => void onSubscribe()}
                    disabled={busyFor !== null}
                    className="btn btn-primary btn-md"
                  >
                    {busyFor === "pro" ? "Opening checkout…" : "Start Bid Pro · $499/mo"}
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
              ) : planActive ? (
                <p className="mt-1 inline-flex items-center gap-2 rounded-full border border-brand bg-tint px-3 py-2 font-mono text-[11px] uppercase tracking-[0.16em] text-brand">
                  <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-brand" />
                  Bid Pro active
                </p>
              ) : (
                <Link
                  to={viewer ? "/dashboard" : "/signup"}
                  className="btn btn-primary btn-md"
                >
                  {viewer ? "Open dashboard" : "Create an account"}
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
                  Your $49 Single Tender Pack added{" "}
                  {creditConfirm.gained === 1
                    ? "one tender credit"
                    : `${creditConfirm.gained} tender credits`}
                  . One credit shreds one tender saved to a project, and credits never expire.
                </p>
                <p className="mt-2 font-mono text-[10px] uppercase leading-relaxed tracking-[0.14em] text-soft">
                  One-time payment · this does not start or change a Bid Pro subscription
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
            SSO yet), which is why Bid Pro suits a lead bid manager or a specialist rather than a
            multi-seat enterprise suite.
          </p>
        </section>

        <p className="mt-8 max-w-2xl font-mono text-[11px] leading-relaxed tracking-[0.06em] text-soft">
          Prices are in US dollars: $49 once for a Single Tender Pack, or $499 billed
          monthly per workspace. The active tender count for a workspace is shown on its dashboard.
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
