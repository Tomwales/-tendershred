/**
 * Dashboard expiry alerts.
 *
 * A fact that is expired, or expires within EXPIRING_WINDOW_DAYS (60), is
 * surfaced with the projects whose requirements depend on it, because a lapsed
 * certificate is only a problem in the context of a live bid.
 *
 * Server-only: resolves the signed-in account and reads only that account's
 * facts and projects. Nothing here is inferred; the alert names the fact the
 * account holder recorded.
 */

import { createServerFn } from "@tanstack/react-start";

import { requireUser } from "~/lib/auth/session";
import { getStore } from "~/lib/store";
import { dayNumber, EXPIRING_WINDOW_DAYS } from "./evaluate";
import { projectsDependingOn } from "./apply";
import type { DependentProject } from "./apply";
import { factLabel } from "./catalogue";
import type { FactType } from "./types";

export interface ComplianceAlert {
  factType: FactType;
  /** Catalogue label, e.g. "Professional indemnity insurance". */
  label: string;
  /** ISO expiry on the fact. */
  expiresAt: string;
  /** Whole days from the server's day to the expiry; negative when it has passed. */
  daysUntil: number;
  expired: boolean;
  /** Projects whose requirements this fact answers. Never empty in an alert. */
  projects: DependentProject[];
}

export interface ComplianceAlertsView {
  alerts: ComplianceAlert[];
  today: string;
}

/** Alerts for facts expiring within the window (or already expired), soonest first. */
export const getComplianceAlerts = createServerFn({ method: "GET" }).handler(
  async (): Promise<ComplianceAlertsView> => {
    const user = await requireUser();
    const store = getStore();
    const today = new Date().toISOString().slice(0, 10);
    const facts = await store.compliance.listByAccount(user.id);

    const candidates = facts.filter((fact) => {
      if (!fact.expiresAt) return false;
      const days = dayNumber(fact.expiresAt) - dayNumber(today);
      return days <= EXPIRING_WINDOW_DAYS;
    });
    if (candidates.length === 0) return { alerts: [], today };

    const projects = await store.projects.listByUser(user.id);
    const withQuotes = await Promise.all(
      projects.map(async (project) => {
        const requirements = await store.requirements.listByProject(project.id);
        return {
          id: project.id,
          name: project.name,
          quotes: requirements.map((requirement) => requirement.quote),
        };
      }),
    );

    const alerts: ComplianceAlert[] = [];
    for (const fact of candidates) {
      const daysUntil = dayNumber(fact.expiresAt as string) - dayNumber(today);
      const dependent = projectsDependingOn(withQuotes, fact.type);
      // A fact nobody's requirements depend on is not an alert, it is just a
      // fact near its expiry, which the profile page already shows.
      if (dependent.length === 0) continue;
      alerts.push({
        factType: fact.type,
        label: factLabel(fact.type),
        expiresAt: fact.expiresAt as string,
        daysUntil,
        expired: daysUntil < 0,
        projects: dependent,
      });
    }

    alerts.sort((a, b) => {
      if (a.expired !== b.expired) return a.expired ? -1 : 1;
      return a.daysUntil - b.daysUntil;
    });

    return { alerts, today };
  },
);
