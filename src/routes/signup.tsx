import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { AuthForm } from "~/components/auth-form";
import { PageShell } from "~/components/page-shell";
import { getViewer } from "~/lib/auth/actions";
import { seoHead } from "~/lib/seo";

export const Route = createFileRoute("/signup")({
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
        <AuthForm mode="signup" />
      </div>
    </PageShell>
  );
}
