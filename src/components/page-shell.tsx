import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { LogoMark } from "~/components/logo-mark";
import { SiteFooter } from "~/components/site-footer";

/** Shared chrome for the account, dashboard and project pages. */
export function PageShell({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="min-h-dvh bg-paper text-ink selection:bg-brand/20">
      <header className="border-b border-hairline bg-paper/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Link to="/" className="flex items-center gap-3">
            <LogoMark className="h-6 w-6 text-brand" />
            <span className="font-mono text-base tracking-[0.28em] text-ink">
              TENDER<span className="text-ink">SHRED</span>
            </span>
          </Link>
          {actions ? (
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-body">
              {actions}
            </div>
          ) : null}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-24 pt-10 sm:px-8">{children}</main>

      <SiteFooter maxWidth="max-w-6xl" />
    </div>
  );
}
