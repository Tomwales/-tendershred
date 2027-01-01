/**
 * /admin/analytics, the owner dashboard.
 *
 * Not linked from anywhere and noindex. The gate is enforced on the server by
 * `getOwnerAnalytics`: only the account whose email matches the OWNER_EMAIL
 * env secret receives the numbers. Not signed in goes to the normal login
 * page; signed in as anyone else gets a plain not-found page; OWNER_EMAIL
 * unset shows a locked note naming the variable.
 *
 * Aggregate numbers only: no per-user list, no emails, no document content.
 */

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { getOwnerAnalytics } from "~/lib/analytics/actions";
import type { OwnerAnalyticsResult } from "~/lib/analytics/actions";
import { OWNER_LOCKED_NOTE } from "~/lib/analytics/dashboard";
import type { AnalyticsDashboard, DailyCount } from "~/lib/analytics/dashboard";
import { EVENT_NAMES } from "~/lib/analytics/events";
import type { EventName } from "~/lib/analytics/events";
import { seoHead } from "~/lib/seo";

export const Route = createFileRoute("/admin/analytics")({
  head: () =>
    seoHead({
      path: "/admin/analytics",
      title: "Analytics | TenderShred",
      description: "Owner analytics for TenderShred.",
      noindex: true,
    }),
  component: AdminAnalyticsPage,
});

function formatPercent(ratio: number | null): string {
  if (ratio === null) return "n/a";
  return `${Math.round(ratio * 100)}%`;
}

function AdminAnalyticsPage() {
  const navigate = useNavigate();
  const [result, setResult] = useState<OwnerAnalyticsResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void getOwnerAnalytics()
      .then((response) => {
        if (!alive) return;
        if (response.state === "unauthenticated") {
          void navigate({ to: "/login" });
          return;
        }
        setResult(response);
      })
      .catch(() => {
        if (alive) setError("The analytics could not be loaded.");
      });
    return () => {
      alive = false;
    };
  }, [navigate]);

  if (error) {
    return (
      <main className="min-h-dvh bg-canvas px-5 py-16 text-heading sm:px-8">
        <p className="mx-auto max-w-5xl text-[14px] text-body">{error}</p>
      </main>
    );
  }

  if (!result) {
    return (
      <main className="min-h-dvh bg-canvas px-5 py-16 text-heading sm:px-8">
        <p className="mx-auto max-w-5xl font-mono text-[12px] uppercase tracking-[0.12em] text-meta">
          Loading analytics
        </p>
      </main>
    );
  }

  if (result.state === "forbidden") {
    return (
      <main className="min-h-dvh bg-canvas px-5 py-16 text-heading sm:px-8">
        <div className="mx-auto max-w-5xl">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-heading">Not found</h1>
          <p className="mt-2 text-[14px] text-body">There is no page at this address.</p>
        </div>
      </main>
    );
  }

  if (result.state === "locked") {
    return (
      <main className="min-h-dvh bg-canvas px-5 py-16 text-heading sm:px-8">
        <div className="mx-auto max-w-5xl">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-heading">
            Owner dashboard
          </h1>
          <p className="mt-3 text-[14px] leading-relaxed text-body">{OWNER_LOCKED_NOTE}</p>
        </div>
      </main>
    );
  }

  return <Dashboard dashboard={result.dashboard} />;
}

function Dashboard({ dashboard }: { dashboard: AnalyticsDashboard }) {
  const maxDaily = dashboard.daily.reduce((max, day) => Math.max(max, day.total), 0);

  return (
    <main className="min-h-dvh bg-canvas px-5 py-12 text-heading sm:px-8">
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <header>
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-meta">
            TenderShred · owner only
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.02em] text-heading">
            First-party analytics
          </h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-body">
            Aggregate event counts only. No per-user list, no emails, no document content.
            Events are deleted after 90 days.
          </p>
        </header>

        <section className="card-elevated p-5">
          <h2 className="text-[15px] font-semibold text-heading">Totals by event</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-line font-mono text-[11px] uppercase tracking-[0.08em] text-meta">
                  <th className="py-2 pr-4">Event</th>
                  <th className="py-2 pr-4 text-right">Last 7 days</th>
                  <th className="py-2 pr-4 text-right">Last 30 days</th>
                  <th className="py-2 text-right">Last 90 days</th>
                </tr>
              </thead>
              <tbody>
                {EVENT_NAMES.map((name) => (
                  <tr key={name} className="border-b border-line/60 last:border-b-0">
                    <td className="py-2 pr-4 font-mono text-[12.5px] text-heading">{name}</td>
                    <td className="py-2 pr-4 text-right font-mono text-[12.5px] tabular-nums text-heading">
                      {dashboard.totals.last7[name].toLocaleString()}
                    </td>
                    <td className="py-2 pr-4 text-right font-mono text-[12.5px] tabular-nums text-heading">
                      {dashboard.totals.last30[name].toLocaleString()}
                    </td>
                    <td className="py-2 text-right font-mono text-[12.5px] tabular-nums text-heading">
                      {dashboard.totals.last90[name].toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card-elevated p-5">
          <h2 className="text-[15px] font-semibold text-heading">Daily events, last 30 days</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-line font-mono text-[11px] uppercase tracking-[0.08em] text-meta">
                  <th className="py-2 pr-4">Day (UTC)</th>
                  <th className="py-2 pr-4">Events</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.daily.map((day) => (
                  <DailyRow key={day.date} day={day} maxDaily={maxDaily} />
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card-elevated p-5">
          <h2 className="text-[15px] font-semibold text-heading">
            Funnel, last {dashboard.funnel.windowDays} days
          </h2>
          <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.08em] text-meta">
            demo_shred → signup → checkout_started → payment_completed
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-line font-mono text-[11px] uppercase tracking-[0.08em] text-meta">
                  <th className="py-2 pr-4">Step</th>
                  <th className="py-2 pr-4 text-right">Count</th>
                  <th className="py-2 text-right">Of previous step</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.funnel.steps.map((step) => (
                  <tr key={step.event} className="border-b border-line/60 last:border-b-0">
                    <td className="py-2 pr-4 text-[13px] text-heading">
                      {step.label}
                      <span className="ml-2 font-mono text-[11px] text-meta">{step.event}</span>
                    </td>
                    <td className="py-2 pr-4 text-right font-mono text-[12.5px] tabular-nums text-heading">
                      {step.count.toLocaleString()}
                    </td>
                    <td className="py-2 text-right font-mono text-[12.5px] tabular-nums text-body">
                      {formatPercent(step.fromPrevious)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="grid gap-6 md:grid-cols-2">
          <section className="card-elevated p-5">
            <h2 className="text-[15px] font-semibold text-heading">Plan mix, all accounts</h2>
            <dl className="mt-4 grid grid-cols-2 gap-3">
              {(["free", "single", "solo", "bid_pro"] as const).map((plan) => (
                <div key={plan} className="rounded-lg border border-line bg-well px-3 py-2">
                  <dt className="font-mono text-[11px] uppercase tracking-[0.08em] text-meta">
                    {plan}
                  </dt>
                  <dd className="mt-1 font-mono text-[18px] tabular-nums text-heading">
                    {dashboard.planMix[plan].toLocaleString()}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="card-elevated p-5">
            <h2 className="text-[15px] font-semibold text-heading">UTM sources, last 90 days</h2>
            {dashboard.utmSources.length === 0 ? (
              <p className="mt-3 text-[13px] text-body">No UTM events recorded yet.</p>
            ) : (
              <ul className="mt-4 flex flex-col gap-2">
                {dashboard.utmSources.map((entry) => (
                  <li
                    key={entry.source}
                    className="flex items-center justify-between gap-3 border-b border-line/60 pb-2 last:border-b-0"
                  >
                    <span className="font-mono text-[12.5px] text-heading">{entry.source}</span>
                    <span className="font-mono text-[12.5px] tabular-nums text-body">
                      {entry.count.toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

function DailyRow({ day, maxDaily }: { day: DailyCount; maxDaily: number }) {
  const width = maxDaily === 0 ? 0 : Math.round((day.total / maxDaily) * 100);
  const names = EVENT_NAMES.filter((name: EventName) => day.counts[name] > 0)
    .map((name) => `${name} ${day.counts[name]}`)
    .join(" · ");
  return (
    <tr className="border-b border-line/60 last:border-b-0">
      <td className="py-1.5 pr-4 font-mono text-[12px] tabular-nums text-body">{day.date}</td>
      <td className="py-1.5 pr-4" title={names || "No events"}>
        <div className="h-2 w-full max-w-[280px] rounded-sm bg-well">
          {width > 0 ? (
            <div className="h-2 rounded-sm bg-heading" style={{ width: `${width}%` }} />
          ) : null}
        </div>
      </td>
      <td className="py-1.5 text-right font-mono text-[12px] tabular-nums text-heading">
        {day.total.toLocaleString()}
      </td>
    </tr>
  );
}
