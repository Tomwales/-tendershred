import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

import { PageShell } from "~/components/page-shell";
import { getViewer, logOut } from "~/lib/auth/actions";
import type { Viewer } from "~/lib/auth/actions";
import { changePlan, getBillingStatus } from "~/lib/billing/actions";
import type { BillingStatus } from "~/lib/billing/actions";
import { getComplianceAlerts } from "~/lib/compliance/alerts";
import type { ComplianceAlert } from "~/lib/compliance/alerts";
import { PLANS } from "~/lib/plans";
import type { PlanId } from "~/lib/plans";
import {
  archiveProject,
  createProject,
  deleteProject,
  listProjects,
  renameProject,
  reopenProject,
} from "~/lib/projects";
import type { ProjectSummary } from "~/lib/projects";
import { seoHead } from "~/lib/seo";

export const Route = createFileRoute("/dashboard")({
  head: () =>
    seoHead({
      path: "/dashboard",
      title: "Dashboard | TenderShred",
      description: "Your TenderShred projects, tender credits and compliance expiry alerts.",
      noindex: true,
    }),
  // `?paid=credit` / `?paid=plan` is set by /pricing once a purchase lands, and is
  // stripped again on arrival so a refresh does not repeat the confirmation.
  validateSearch: (search: Record<string, unknown>): { paid?: "credit" | "plan" } => ({
    paid: search.paid === "credit" || search.paid === "plan" ? search.paid : undefined,
  }),
  component: DashboardPage,
});

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toISOString().slice(0, 10);
}

/** "14 Feb 2027" for an ISO day, so an alert reads like a sentence. */
function formatDay(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** "3 days ago" / "in 12 days" / "today". */
function whenLabel(alert: ComplianceAlert): string {
  const days = Math.abs(alert.daysUntil);
  if (alert.expired) return days === 0 ? "expired today" : `expired ${days} day${days === 1 ? "" : "s"} ago`;
  if (days === 0) return "expires today";
  return `in ${days} day${days === 1 ? "" : "s"}`;
}

/** The plan badge: the plan's name from the plans module, plus "active" on a live subscription. */
function planBadgeLabel(planId: PlanId, active: boolean): string {
  if (planId === "bid_pro") return active ? "Bid Pro Workspace active" : "Bid Pro Workspace";
  if (planId === "solo") return active ? "Solo plan active" : "Solo plan";
  if (planId === "single") return PLANS.single.name;
  return "Free plan";
}

function DashboardPage() {
  const navigate = useNavigate();
  const { paid } = Route.useSearch();
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [alerts, setAlerts] = useState<ComplianceAlert[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  // What was just bought, kept in state so the line survives the URL being cleaned.
  const [paidNotice, setPaidNotice] = useState<"credit" | "plan" | null>(null);
  const paidStripped = useRef(false);
  // The plain result of a Change plan request (never a plan decision itself:
  // the plan shown always comes from the billing record the webhook writes).
  const [planNotice, setPlanNotice] = useState<string | null>(null);
  const [changingPlan, setChangingPlan] = useState(false);
  // Plan, active tender limit and credit balance all come from the plans module
  // via getBillingStatus, so the dashboard cannot drift from the pricing page.
  const planId: PlanId = billing?.planId ?? "free";
  const activeLimit = billing?.activeLimit ?? 0;
  const activeProjects =
    projects === null ? null : projects.filter((project) => project.archivedAt === null);
  const archivedProjects =
    projects === null ? null : projects.filter((project) => project.archivedAt !== null);
  const activeCount = activeProjects === null ? null : activeProjects.length;

  // Show the receipt line, then take the param out of the address bar so a
  // refresh does not bring it back.
  useEffect(() => {
    if (!paid) return;
    setPaidNotice(paid);
    if (paidStripped.current) return;
    paidStripped.current = true;
    void navigate({ to: "/dashboard", search: {}, replace: true });
  }, [paid, navigate]);

  const refresh = useCallback(async () => {
    try {
      const result = await listProjects();
      setProjects(result.projects);
      setError(null);
    } catch {
      setError("Your projects could not be loaded. Sign in again.");
    }
  }, []);

  useEffect(() => {
    let alive = true;
    void getViewer().then(async (result) => {
      if (!alive) return;
      if (!result.user) {
        void navigate({ to: "/login" });
        return;
      }
      setViewer(result.user);
      void getComplianceAlerts()
        .then((view) => {
          if (alive) setAlerts(view.alerts);
        })
        .catch(() => undefined);
      void getBillingStatus()
        .then((status) => {
          if (alive) setBilling(status);
        })
        .catch(() => undefined);
      await refresh();
    });
    return () => {
      alive = false;
    };
  }, [navigate, refresh]);

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newName.trim().length === 0 || busy) return;
    setBusy(true);
    try {
      const result = await createProject({ data: { name: newName } });
      if (!result.ok) {
        setError(result.error ?? "Could not create the project.");
        return;
      }
      setNewName("");
      await refresh();
    } catch {
      setError("Could not create the project.");
    } finally {
      setBusy(false);
    }
  }

  async function onRename(id: string) {
    if (editName.trim().length === 0) return;
    setBusy(true);
    try {
      const result = await renameProject({ data: { id, name: editName } });
      if (!result.ok) {
        setError(result.error ?? "Could not rename the project.");
        return;
      }
      setEditingId(null);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(project: ProjectSummary) {
    const sure = window.confirm(`Delete “${project.name}”? Its saved matrix goes with it.`);
    if (!sure) return;
    setBusy(true);
    try {
      const result = await deleteProject({ data: { id: project.id } });
      if (!result.ok) {
        setError(result.error ?? "Could not delete the project.");
        return;
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function onArchive(project: ProjectSummary) {
    setBusy(true);
    try {
      const result = await archiveProject({ data: { id: project.id } });
      if (!result.ok) {
        setError(result.error ?? "Could not archive the project.");
        return;
      }
      setError(null);
      await refresh();
    } catch {
      setError("Could not archive the project.");
    } finally {
      setBusy(false);
    }
  }

  async function onReopen(project: ProjectSummary) {
    setBusy(true);
    try {
      const result = await reopenProject({ data: { id: project.id } });
      if (!result.ok) {
        setError(result.error ?? "Could not reopen the project.");
        return;
      }
      setError(null);
      await refresh();
    } catch {
      setError("Could not reopen the project.");
    } finally {
      setBusy(false);
    }
  }

  /** Ask Paddle to switch Solo and Bid Pro, then watch for the webhook's record. */
  async function onChangePlan(target: "solo" | "bid_pro") {
    if (changingPlan) return;
    setChangingPlan(true);
    setPlanNotice(null);
    try {
      const result = await changePlan({ data: { plan: target } });
      if (!result.ok) {
        setPlanNotice(result.error ?? "The plan could not be changed.");
        return;
      }
      setPlanNotice(result.message ?? "Plan change requested.");
      // The plan shown comes from the billing record the webhook writes, so
      // poll for it rather than assuming the change landed.
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        const status = await getBillingStatus();
        setBilling(status);
        if (status.planId === target) break;
      }
    } catch {
      setPlanNotice("The plan could not be changed.");
    } finally {
      setChangingPlan(false);
    }
  }

  async function onLogout() {
    await logOut();
    await navigate({ to: "/login" });
  }

  // The other subscription plan, when the account is on one.
  const otherPlan: "solo" | "bid_pro" | null =
    billing?.active === true && planId === "solo"
      ? "bid_pro"
      : billing?.active === true && planId === "bid_pro"
        ? "solo"
        : null;
  const planChangeBlockedNote =
    billing === null
      ? null
      : !billing.canChangePlan
        ? "Changing plan from the dashboard is not switched on yet. Choose the plan you want on the pricing page."
        : otherPlan !== null && !billing.hasSubscription
          ? "This account has no Paddle subscription to change. Choose a plan on the pricing page."
          : otherPlan === null
            ? "Changing plan from the dashboard needs an active Solo or Bid Pro subscription. Choose a plan on the pricing page."
            : null;

  return (
    <PageShell
      actions={
        <>
          <Link
            to="/profile"
            className="btn btn-secondary btn-sm"
          >
            Compliance profile
          </Link>
          <Link
            to="/evidence"
            className="btn btn-secondary btn-sm"
          >
            Evidence
          </Link>
          <Link
            to="/"
            className="btn btn-secondary btn-sm"
          >
            Demo
          </Link>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="btn btn-secondary btn-sm"
          >
            Log out
          </button>
        </>
      }
    >
      {paidNotice ? (
        <div
          role="status"
          className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-full border border-brand bg-tint px-3.5 py-2.5"
        >
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-brand">
            {paidNotice === "credit"
              ? `$${PLANS.single.priceUsd} ${PLANS.single.name} received`
              : billing
                ? planBadgeLabel(billing.planId, true)
                : "Plan active"}
            <span className="ml-2 normal-case tracking-normal text-body">
              tender credits:{" "}
              <span className="text-brand">{billing === null ? "…" : billing.credits}</span>
            </span>
          </p>
          <button
            type="button"
            onClick={() => setPaidNotice(null)}
            aria-label="Dismiss purchase confirmation"
            className="btn btn-secondary btn-xs"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
            Workspace
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Tender projects
          </h1>
          <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.16em] text-soft">
            {viewer ? viewer.email : "checking session…"}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <p className="inline-flex items-center gap-2 rounded-[2px] border border-ink px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-body">
              <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-brand" />
              {billing === null ? (
                <>
                  active tenders: <span className="text-brand">…</span>
                </>
              ) : activeLimit === 0 ? (
                <>
                  active tenders: <span className="text-brand">none</span> on the Free plan
                </>
              ) : (
                <>
                  active tenders:{" "}
                  <span className="text-brand">{activeCount === null ? "…" : activeCount}</span> of{" "}
                  <span>{activeLimit}</span>
                </>
              )}
              <Link
                to="/pricing"
                className="ml-1 normal-case tracking-normal text-soft underline decoration-rule underline-offset-4 transition hover:text-ink"
              >
                plans
              </Link>
            </p>
            {billing !== null && activeLimit === 0 ? null : (
              <p className="basis-full font-mono text-[10px] uppercase tracking-[0.14em] text-soft">
                Archiving a project frees a slot; reopening an archived project needs a free slot.
              </p>
            )}
            {billing === null ? null : billing.active ? (
              <p className="inline-flex items-center gap-2 rounded-full border border-brand bg-tint px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-brand">
                <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-brand" />
                {planBadgeLabel(planId, true)}
                {billing.currentPeriodEnd ? (
                  <span className="normal-case tracking-normal text-brand">
                    renews {formatDate(billing.currentPeriodEnd)}
                  </span>
                ) : null}
              </p>
            ) : (
              <p className="inline-flex items-center gap-2 rounded-[2px] border border-ink px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-body">
                <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-brand" />
                plan: <span className="text-brand">{planBadgeLabel(planId, false)}</span>
              </p>
            )}
            <p className="inline-flex items-center gap-2 rounded-[2px] border border-ink px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-body">
              <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-brand" />
              tender credits:{" "}
              <span className="text-brand">{billing === null ? "…" : billing.credits}</span>
              <span className="normal-case tracking-normal text-soft">
                {billing?.active ? "plan covers every shred" : "never expire"}
              </span>
              <Link
                to="/pricing"
                className="ml-1 normal-case tracking-normal text-soft underline decoration-rule underline-offset-4 transition hover:text-ink"
              >
                {billing?.active ? "plans" : "buy a credit"}
              </Link>
            </p>
          </div>
        </div>

        <form onSubmit={onCreate} className="flex items-end gap-2">
          <label className="block">
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-soft">
              New project
            </span>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. NHS case management RFP"
              className="mt-1.5 w-64 rounded-[2px] border border-ink bg-paper px-3 py-2 text-[13px] text-ink outline-none placeholder:text-muted focus:border-brand focus:ring-1 focus:ring-brand/20"
            />
          </label>
          <button
            type="submit"
            disabled={busy || newName.trim().length === 0}
            className="btn btn-primary btn-md"
          >
            Create
          </button>
        </form>
      </div>

      {error ? (
        <p role="alert" className="mt-6 font-mono text-[11px] text-brand">
          {error}
        </p>
      ) : null}

      {alerts.length > 0 ? (
        <section
          aria-label="Compliance expiry alerts"
          className="mt-8 rounded-[2px] border border-warn-border bg-warn-bg p-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-warn">
              Compliance expiry: next 60 days
            </p>
            <Link
              to="/profile"
              className="font-mono text-[10px] uppercase tracking-[0.14em] text-body transition hover:text-ink"
            >
              Open profile
            </Link>
          </div>
          <ul className="mt-3 space-y-2">
            {alerts.map((alert) => (
              <li
                key={alert.factType}
                className="rounded-[2px] border border-hairline bg-paper p-3"
              >
                <p className="text-[13.5px] leading-relaxed text-ink">
                  {alert.label}{" "}
                  <span className="text-body">
                    {alert.expired ? "expired on" : "expires on"}
                  </span>{" "}
                  <span className="font-mono text-[12.5px] text-ink">
                    {formatDay(alert.expiresAt)}
                  </span>{" "}
                  <span
                    className={`font-mono text-[11px] uppercase tracking-[0.1em] ${
                      alert.expired ? "text-brand" : "text-warn"
                    }`}
                  >
                    · {whenLabel(alert)}
                  </span>
                </p>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-soft">
                  {alert.projects.length} open project
                  {alert.projects.length === 1 ? "" : "s"} depend
                  {alert.projects.length === 1 ? "s" : ""} on it
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {alert.projects.map((project) => (
                    <Link
                      key={project.id}
                      to="/projects/$projectId"
                      params={{ projectId: project.id }}
                      className="btn btn-secondary btn-xs"
                    >
                      {project.name} · {project.requirementCount}
                    </Link>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section
        aria-label="Plan"
        className="mt-8 rounded-[2px] border border-ink bg-paper p-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-soft">Plan</p>
            <p className="mt-1 text-[15px] font-medium text-ink">
              {billing === null ? "…" : planBadgeLabel(planId, billing.active)}
            </p>
            {billing?.status === "past_due" ? (
              <p className="mt-1 max-w-md text-[13px] leading-relaxed text-brand">
                The last renewal payment failed. Plan limits apply until Paddle confirms a payment.
              </p>
            ) : null}
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            {billing?.canChangePlan && otherPlan !== null && billing.hasSubscription ? (
              <button
                type="button"
                onClick={() => void onChangePlan(otherPlan)}
                disabled={changingPlan}
                className="btn btn-secondary btn-sm"
              >
                {changingPlan
                  ? "Changing plan…"
                  : `Change plan to ${PLANS[otherPlan].name} · $${PLANS[otherPlan].priceUsd}/mo`}
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="btn btn-secondary btn-sm"
              >
                Change plan
              </button>
            )}
            {planChangeBlockedNote ? (
              <p className="max-w-md text-[12.5px] leading-relaxed text-soft sm:text-right">
                {planChangeBlockedNote}
              </p>
            ) : null}
          </div>
        </div>
        {planNotice ? (
          <p
            role="status"
            className="mt-3 font-mono text-[11px] leading-relaxed text-brand"
          >
            {planNotice}
          </p>
        ) : null}
      </section>

      <section className="mt-8" aria-label="Active tenders">
        {projects === null ? (
          <p className="font-mono text-[12px] text-soft">Loading projects…</p>
        ) : projects.length === 0 ? (
          <div className="rounded-[2px] border border-dashed border-rule bg-paper p-10 text-center">
            <p className="text-[15px] text-strong">No projects yet.</p>
            <p className="mt-2 text-[13px] text-soft">
              Paste a tender into the demo and hit “Save to project”, or create an empty project
              above.
            </p>
            <Link
              to="/"
              className="btn btn-tint btn-sm mt-5"
            >
              Open the demo
            </Link>
          </div>
        ) : activeProjects === null || activeProjects.length === 0 ? (
          <p className="rounded-[2px] border border-dashed border-rule bg-paper p-6 text-center text-[13px] text-soft">
            No active tenders. Reopen an archived project below, or create one above.
          </p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {activeProjects.map((project) => (
              <li
                key={project.id}
                className="rounded-[2px] border border-ink bg-paper p-4 transition hover:border-ink"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    {editingId === project.id ? (
                      <div className="flex items-center gap-2">
                        <input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          autoFocus
                          className="w-full rounded-[2px] border border-rule bg-paper px-2 py-1 text-[14px] text-ink outline-none focus:border-brand"
                        />
                        <button
                          type="button"
                          onClick={() => void onRename(project.id)}
                          className="link-quiet font-mono text-[10px] uppercase tracking-[0.14em] text-brand hover:text-brand-hover"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="link-quiet font-mono text-[10px] uppercase tracking-[0.14em] text-soft hover:text-ink"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <h2 className="truncate text-[15px] font-medium text-ink">
                        {project.name}
                      </h2>
                    )}
                    <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-soft">
                      {project.requirementCount} requirements · {project.mandatoryCount} mandatory
                      · updated {formatDate(project.updatedAt)}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Link
                    to="/projects/$projectId"
                    params={{ projectId: project.id }}
                    className="btn btn-tint btn-sm"
                  >
                    Open
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(project.id);
                      setEditName(project.name);
                    }}
                    className="btn btn-secondary btn-sm"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() => void onArchive(project)}
                    disabled={busy}
                    className="btn btn-secondary btn-sm"
                  >
                    Archive
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDelete(project)}
                    className="btn btn-danger btn-sm"
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {archivedProjects !== null && archivedProjects.length > 0 ? (
        <section className="mt-10" aria-label="Archived tenders">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-tight text-ink">Archived</h2>
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-soft">
              {archivedProjects.length} archived · no active slot · reopening needs a free slot
            </p>
          </div>
          <ul className="mt-3 grid gap-3 md:grid-cols-2">
            {archivedProjects.map((project) => (
              <li
                key={project.id}
                className="rounded-[2px] border border-rule bg-paper p-4"
              >
                <h3 className="truncate text-[15px] font-medium text-strong">{project.name}</h3>
                <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-soft">
                  {project.requirementCount} requirements · {project.mandatoryCount} mandatory
                  {project.archivedAt ? ` · archived ${formatDate(project.archivedAt)}` : ""}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Link
                    to="/projects/$projectId"
                    params={{ projectId: project.id }}
                    className="btn btn-tint btn-sm"
                  >
                    Open
                  </Link>
                  <button
                    type="button"
                    onClick={() => void onReopen(project)}
                    disabled={busy}
                    className="btn btn-secondary btn-sm"
                  >
                    Reopen
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDelete(project)}
                    className="btn btn-danger btn-sm"
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </PageShell>
  );
}
