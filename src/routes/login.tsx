import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { AuthForm } from "~/components/auth-form";
import { PageShell } from "~/components/page-shell";
import { getViewer } from "~/lib/auth/actions";
import { readPlanIntent } from "~/lib/plans/intent";
import type { PlanIntent } from "~/lib/plans/intent";
import { seoHead } from "~/lib/seo";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { plan?: PlanIntent } => {
    const plan = readPlanIntent(search.plan);
    return plan ? { plan } : {};
  },
  head: () =>
    seoHead({
      path: "/login",
      title: "Sign in | TenderShred",
      description: "Sign in to your TenderShred workspace.",
    }),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const { plan } = Route.useSearch();

  // Already signed in? Go straight to the projects.
  useEffect(() => {
    let alive = true;
    void getViewer().then((viewer) => {
      if (!alive || !viewer.user) return;
      if (plan) void navigate({ to: "/pricing", search: { plan } });
      else void navigate({ to: "/dashboard" });
    });
    return () => {
      alive = false;
    };
  }, [navigate, plan]);

  return (
    <PageShell>
      <div className="py-6">
        <AuthForm
          mode="login"
          plan={plan ?? null}
        />
      </div>
    </PageShell>
  );
}
