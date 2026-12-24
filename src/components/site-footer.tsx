import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { LogoMark } from "~/components/logo-mark";
import { COMPARISONS, COMPARISONS_HUB } from "~/lib/comparisons";
import { SOLUTIONS, SOLUTIONS_HUB } from "~/lib/solutions";

function FooterLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      to={to as any}
      className="text-sm text-zinc-400 transition hover:text-white"
    >
      {children}
    </Link>
  );
}

function FooterColumn({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-zinc-400">{title}</p>
      <ul className="mt-4 flex flex-col gap-2.5">{children}</ul>
    </div>
  );
}

/**
 * Shared footer: a black band on every page. The email is split across three
 * spans so Cloudflare's Email Address Obfuscation does not rewrite it.
 */
export function SiteFooter({ maxWidth = "max-w-6xl" }: { maxWidth?: string }) {
  return (
    <footer className="bg-ink text-white">
      <div className={`mx-auto ${maxWidth} px-5 pb-8 pt-14 sm:px-8`}>
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr_1fr]">
          <div className="sm:col-span-2 lg:col-span-1">
            <Link to="/" className="inline-flex items-center gap-3">
              <LogoMark className="h-7 w-7 text-brand" />
              <span className="text-base font-bold tracking-[0.12em] text-white">TENDERSHRED</span>
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-zinc-400">
              Tender text in, a compliance matrix out. Every requirement quoted word for word,
              deterministic, no LLM.
            </p>
            <p className="mt-6 font-mono text-[11px] uppercase tracking-[0.2em] text-zinc-400">
              Contact
            </p>
            <p className="mt-2 font-mono text-[13px] text-zinc-200">
              <span>hello</span>
              <span>@</span>
              <span>tendershred.com</span>
            </p>
          </div>

          <nav aria-label="Footer" className="contents">
            <FooterColumn title="Product">
              <li>
                <FooterLink to="/">Live demo</FooterLink>
              </li>
              <li>
                <FooterLink to="/pricing">Pricing</FooterLink>
              </li>
              <li>
                <FooterLink to="/examples/karu-lift-tender">Worked example</FooterLink>
              </li>
              <li>
                <FooterLink to="/blog">Blog</FooterLink>
              </li>
              <li>
                <FooterLink to="/signup">Sign up</FooterLink>
              </li>
              <li>
                <FooterLink to="/login">Log in</FooterLink>
              </li>
            </FooterColumn>
            <FooterColumn title="Solutions">
              <li>
                <FooterLink to={SOLUTIONS_HUB.path}>{SOLUTIONS_HUB.label}</FooterLink>
              </li>
              {SOLUTIONS.map((page) => (
                <li key={page.slug}>
                  <FooterLink to={page.path}>{page.label}</FooterLink>
                </li>
              ))}
            </FooterColumn>
            <FooterColumn title="Compare">
              <li>
                <FooterLink to={COMPARISONS_HUB.path}>{COMPARISONS_HUB.label}</FooterLink>
              </li>
              {COMPARISONS.map((page) => (
                <li key={page.slug}>
                  <FooterLink to={page.path}>{page.label}</FooterLink>
                </li>
              ))}
            </FooterColumn>
            <FooterColumn title="Legal">
              <li>
                <FooterLink to="/terms">Terms</FooterLink>
              </li>
              <li>
                <FooterLink to="/privacy">Privacy</FooterLink>
              </li>
              <li>
                <FooterLink to="/refunds">Refunds</FooterLink>
              </li>
            </FooterColumn>
          </nav>
        </div>

        <div className="mt-12 flex flex-col gap-2 border-t border-white/10 pt-6 font-mono text-[11px] uppercase tracking-[0.16em] text-zinc-400">
          <span>Deterministic engine · No LLM · SHA-256 fingerprints</span>
          <span>© 2026 TenderShred</span>
        </div>
      </div>
    </footer>
  );
}
