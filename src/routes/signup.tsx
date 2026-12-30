import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { AuthForm } from "~/components/auth-form";
import { PageShell } from "~/components/page-shell";
import { getViewer } from "~/lib/auth/actions";
import { readPlanIntent } from "~/lib/plans/intent";
import type { PlanIntent } from "~/lib/plans/intent";
import { seoHead } from "~/lib/seo";

export const Route = createFileRoute("/signup")({
  // A plan carried from /pricing only decides where the new account lands next.
  // It never grants a plan: that comes only from the billing record.
  validateSearch: (search: Record<string, unknown>): { plan?: PlanIntent } => {
    const plan = readPlanIntent(search.plan);
    return plan ? { plan } : {};
  },
  head: () =>
    seoHead({
      path: "/signup",
      title: "Create an account | TenderShred",
      description: "Create a TenderShred account and start shredding tenders.",
    }),
  component: SignupPage,
});

function SignupPage() {
  const navigate = useNavigate();
  const { plan } = Route.useSearch();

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
          mode="signup"
          plan={plan ?? null}
        />
      </div>
    </PageShell>
  );
}
