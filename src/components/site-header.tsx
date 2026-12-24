import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { LogoMark } from "~/components/logo-mark";
import type { Viewer } from "~/lib/auth/actions";
import { COMPARISONS, COMPARISONS_HUB } from "~/lib/comparisons";
import { SOLUTIONS, SOLUTIONS_HUB } from "~/lib/solutions";

type MenuKey = "solutions" | "compare";

export type HeaderSection = "demo" | "pricing" | "solutions" | "compare" | "blog";

const COMPARE_LINKS = COMPARISONS.map((page) => ({ label: page.label, to: page.path }));

function navLinkClass(active: boolean) {
  return active ? "btn btn-nav btn-sm btn-nav-active" : "btn btn-nav btn-sm";
}

/**
 * Shared public header: logo, Demo, Pricing, Solutions dropdown, Compare
 * dropdown, and the account pills. Dropdowns open on click (never hover-only),
 * close on Escape, on an outside click, and when a link is chosen.
 */
export function SiteHeader({
  viewer,
  active,
  maxWidth = "max-w-7xl",
}: {
  viewer?: Viewer | null;
  active?: HeaderSection;
  maxWidth?: string;
}) {
  const [open, setOpen] = useState<MenuKey | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const buttonRefs = useRef<Record<MenuKey, HTMLButtonElement | null>>({
    solutions: null,
    compare: null,
  });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!navRef.current?.contains(event.target as Node)) setOpen(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        const key = open;
        setOpen(null);
        buttonRefs.current[key]?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const close = () => setOpen(null);

  return (
    <header className="relative z-40 border-b border-hairline bg-paper/90 backdrop-blur">
      <div
        className={`mx-auto flex ${maxWidth} items-center justify-between gap-4 px-5 py-4 sm:px-8`}
      >
        <Link to="/" className="flex items-center gap-3">
          <LogoMark className="h-7 w-7 text-brand" />
          <span className="text-base font-bold tracking-[0.12em] text-ink">TENDERSHRED</span>
        </Link>
        <nav
          ref={navRef}
          aria-label="Main"
          className="flex flex-wrap items-center gap-1 font-mono text-[11px] uppercase tracking-[0.18em]"
        >
          <Link
            to="/"
            aria-current={active === "demo" ? "page" : undefined}
            className={navLinkClass(active === "demo")}
          >
            Demo
          </Link>
          <Link
            to="/pricing"
            aria-current={active === "pricing" ? "page" : undefined}
            className={navLinkClass(active === "pricing")}
          >
            Pricing
          </Link>
          <Link
            to="/blog"
            aria-current={active === "blog" ? "page" : undefined}
            className={navLinkClass(active === "blog")}
          >
            Blog
          </Link>

          {/* Solutions dropdown */}
          <div className="relative">
            <button
              type="button"
              ref={(el) => {
                buttonRefs.current.solutions = el;
              }}
              aria-haspopup="true"
              aria-expanded={open === "solutions"}
              aria-controls="solutions-menu"
              onClick={() => setOpen(open === "solutions" ? null : "solutions")}
              className={`btn btn-nav btn-sm ${active === "solutions" ? "btn-nav-active" : ""}`}
            >
              Solutions
              <span aria-hidden className="text-[9px] leading-none">
                ▾
              </span>
            </button>
            {open === "solutions" ? (
              <div
                id="solutions-menu"
                className="absolute left-0 top-full z-50 mt-2 w-64 border border-ink bg-paper"
              >
                <Link
                  to={SOLUTIONS_HUB.path}
                  onClick={close}
                  className="btn-nav-item text-strong"
                >
                  {SOLUTIONS_HUB.label}
                </Link>
                <div className="border-t border-hairline" />
                {SOLUTIONS.map((page) => (
                  <Link
                    key={page.slug}
                    to={page.path}
                    onClick={close}
                    className="btn-nav-item"
                  >
                    {page.label}
                  </Link>
                ))}
              </div>
            ) : null}
          </div>

          {/* Compare dropdown */}
          <div className="relative">
            <button
              type="button"
              ref={(el) => {
                buttonRefs.current.compare = el;
              }}
              aria-haspopup="true"
              aria-expanded={open === "compare"}
              aria-controls="compare-menu"
              onClick={() => setOpen(open === "compare" ? null : "compare")}
              className={`btn btn-nav btn-sm ${active === "compare" ? "btn-nav-active" : ""}`}
            >
              Compare
              <span aria-hidden className="text-[9px] leading-none">
                ▾
              </span>
            </button>
            {open === "compare" ? (
              <div
                id="compare-menu"
                className="absolute left-0 top-full z-50 mt-2 w-64 border border-ink bg-paper"
              >
                <Link
                  to={COMPARISONS_HUB.path}
                  onClick={close}
                  className="btn-nav-item text-strong"
                >
                  {COMPARISONS_HUB.label}
                </Link>
                <div className="border-t border-hairline" />
                {COMPARE_LINKS.map((link) => (
                  <Link
                    key={link.to}
                    to={link.to}
                    onClick={close}
                    className="btn-nav-item"
                  >
                    {link.label}
                  </Link>
                ))}
              </div>
            ) : null}
          </div>

          {viewer ? (
            <Link
              to="/dashboard"
              className="btn btn-primary btn-sm ml-2"
            >
              Dashboard
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="btn btn-secondary btn-sm ml-1"
              >
                Log in
              </Link>
              <Link
                to="/signup"
                className="btn btn-primary btn-sm ml-2"
              >
                Sign up
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
