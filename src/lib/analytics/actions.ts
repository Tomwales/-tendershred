/**
 * Owner dashboard data, loaded through a server function so the OWNER_EMAIL
 * gate is enforced on the server: the browser never receives the numbers
 * unless the signed-in account is the owner.
 */

import { createServerFn } from "@tanstack/react-start";

import { currentUser } from "~/lib/auth/session";
import { getStore } from "~/lib/store";
import { buildDashboard, DAY_MS, ownerGate } from "./dashboard";
import type { AnalyticsDashboard, OwnerGate } from "./dashboard";

export type OwnerAnalyticsResult =
  | { state: "ok"; dashboard: AnalyticsDashboard }
  | { state: Exclude<OwnerGate, "ok"> };

export const getOwnerAnalytics = createServerFn({ method: "GET" }).handler(
  async (): Promise<OwnerAnalyticsResult> => {
    const user = await currentUser();
    const gate = ownerGate(user, process.env.OWNER_EMAIL);
    if (gate !== "ok") return { state: gate };

    const store = getStore();

    const now = new Date();
    const since = new Date(now.getTime() - 90 * DAY_MS);
    const events = await store.analytics.listSince(since);
    const users = await store.users.listAll();
    const accounts = await Promise.all(
      users.map(async (account) => ({
        billing: await store.billing.find(account.id),
        creditsGranted: await store.credits.totalGranted(account.id),
      })),
    );

    return { state: "ok", dashboard: buildDashboard(events, accounts, now) };
  },
);
