import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import type { FormEvent } from "react";

import { track } from "~/lib/analytics/client";
import { logIn, signUp } from "~/lib/auth/actions";
import { PLANS } from "~/lib/plans";
import type { PlanIntent } from "~/lib/plans/intent";

/**
 * Shared email/password form for /login and /signup. A `plan` carried from
 * /pricing only sends the account back to pricing with that card highlighted;
 * it never grants a plan.
 */
export function AuthForm({
  mode,
  plan = null,
}: {
  mode: "login" | "signup";
  plan?: PlanIntent | null;
}) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const signup = mode === "signup";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const result = signup
        ? await signUp({ data: { email, password } })
        : await logIn({ data: { email, password } });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (signup) track("signup", { plan: plan ?? "free" });
      if (plan) await navigate({ to: "/pricing", search: { plan } });
      else await navigate({ to: "/dashboard" });
    } catch {
      setError("The server could not be reached. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md">
      <div className="rounded-[2px] border border-ink bg-paper p-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-brand">
          {signup ? "New account" : "Sign in"}
        </p>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-ink">
          {signup ? "Create your TenderShred account" : "Welcome back"}
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-body">
          {signup
            ? "One account holds every tender project you save from the demo."
            : "Your tender projects are waiting in the dashboard."}
        </p>
        {plan ? (
          <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-soft">
            {PLANS[plan].name} in view · you will land back on pricing to start it
          </p>
        ) : null}

        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block">
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-soft">
              Email
            </span>
            <input
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-[2px] border border-ink bg-paper px-3 py-2.5 text-[14px] text-ink outline-none placeholder:text-muted focus:border-brand focus:ring-1 focus:ring-brand/20"
              placeholder="you@company.com"
            />
          </label>

          <label className="block">
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-soft">
              Password
            </span>
            <input
              type="password"
              name="password"
              autoComplete={signup ? "new-password" : "current-password"}
              required
              minLength={signup ? 8 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-[2px] border border-ink bg-paper px-3 py-2.5 text-[14px] text-ink outline-none placeholder:text-muted focus:border-brand focus:ring-1 focus:ring-brand/20"
              placeholder={signup ? "At least 8 characters" : "Your password"}
            />
          </label>

          {error ? (
            <p role="alert" className="font-mono text-[11px] text-brand">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={pending}
            className="btn btn-primary btn-md w-full"
          >
            {pending ? "Working…" : signup ? "Create account" : "Sign in"}
          </button>
        </form>

        <p className="mt-5 font-mono text-[11px] text-soft">
          {signup ? "Already have an account? " : "No account yet? "}
          <Link
            to={signup ? "/login" : "/signup"}
            search={plan ? { plan } : undefined}
            className="text-brand underline decoration-brand underline-offset-4 hover:text-brand-hover"
          >
            {signup ? "Sign in" : "Create one"}
          </Link>
        </p>
      </div>
    </div>
  );
}
