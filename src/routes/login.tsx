import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { AuthForm } from "~/components/auth-form";
import { PageShell } from "~/components/page-shell";
import { getViewer } from "~/lib/auth/actions";
import { seoHead } from "~/lib/seo";

export const Route = createFileRoute("/login")({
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

  // Already signed in? Go straight to the projects.
  useEffect(() => {
    let alive = true;
    void getViewer().then((viewer) => {
      if (alive && viewer.user) void navigate({ to: "/dashboard" });
    });
    return () => {
      alive = false;
    };
  }, [navigate]);

  return (
    <PageShell>
      <div className="py-6">
        <AuthForm mode="login" />
      </div>
    </PageShell>
  );
}
