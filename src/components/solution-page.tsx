import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { FurtherReading } from "~/components/further-reading";
import { LimitCardBody, limitCardClass } from "~/components/limit-card";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import {
  PRICING_SENTENCE,
  SOLUTIONS_HUB,
  STANDARD_LIMIT_SENTENCE,
} from "~/lib/solutions";
import type { SolutionPage as SolutionPageData } from "~/lib/solutions";

/** Inline copy: **bold**, `code` and [label](/path) internal links. */
export function renderInline(text: string): ReactNode[] {
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  const parts = text.split(pattern);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={index} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code key={index} className="font-mono text-[13px] text-ink">
          {part.slice(1, -1)}
        </code>
      );
    }
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link) {
      return (
        <Link
          key={index}
          to={link[2]}
          className="font-medium text-brand underline underline-offset-4 transition hover:text-brand-hover"
        >
          {link[1]}
        </Link>
      );
    }
    return <span key={index}>{part}</span>;
  });
}

function HeadingWithStop({ text }: { text: string }) {
  const trimmed = text.trim();
  const base = trimmed.endsWith(".") ? trimmed.slice(0, -1) : trimmed;
  return (
    <>
      {base}
      <span className="text-brand">.</span>
    </>
  );
}

function StandardCta() {
  return (
    <section className="mt-16 border-t border-hairline pt-10">
      <h2 className="text-2xl font-semibold tracking-tight text-ink">Try it on your own tender</h2>
      <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
        {renderInline(PRICING_SENTENCE)}
      </p>
      <div className="mt-7 flex flex-wrap items-center gap-3">
        <Link
          to="/"
          className="btn btn-primary btn-md"
        >
          Shred a tender, no signup
        </Link>
        <Link
          to="/pricing"
          className="btn btn-secondary btn-md"
        >
          See pricing
        </Link>
      </div>
    </section>
  );
}

export function SolutionPageView({ page }: { page: SolutionPageData }) {
  return (
    <div className="min-h-dvh bg-paper text-ink selection:bg-brand/20">
      <SiteHeader active="solutions" maxWidth="max-w-5xl" />

      <main className="mx-auto max-w-5xl px-5 pb-24 pt-14 sm:px-8">
        <nav
          aria-label="Breadcrumb"
          className="font-mono text-[11px] uppercase tracking-[0.2em] text-soft"
        >
          <Link to={SOLUTIONS_HUB.path} className="transition hover:text-ink">
            Solutions
          </Link>
          <span aria-hidden className="mx-2">
            ›
          </span>
          <span className="text-ink">{page.label}</span>
        </nav>

        <section className="mt-6 max-w-3xl">
          <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
            {page.eyebrow}
          </p>
          <h1 className="mt-4 text-balance text-4xl font-semibold leading-[1.05] tracking-tight text-ink sm:text-5xl">
            <HeadingWithStop text={page.h1} />
          </h1>
          <p className="mt-5 text-[16px] leading-relaxed text-strong">{renderInline(page.lede)}</p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              to="/"
              className="btn btn-primary btn-md"
            >
              Shred a tender, no signup
            </Link>
            <Link
              to="/examples/karu-lift-tender"
              className="btn btn-secondary btn-md"
            >
              See the worked example
            </Link>
          </div>
        </section>

        {page.sections.map((section) => (
          <section key={section.label} className="mt-14 border-t border-hairline pt-8">
            <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-soft">
              {section.label}
            </p>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-ink">
              {section.heading}
            </h2>
            {section.body ? (
              <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
                {renderInline(section.body)}
              </p>
            ) : null}
            {section.bullets ? (
              <ul className="mt-5 grid gap-4 md:grid-cols-2">
                {section.bullets.map((bullet) => (
                  <li key={bullet} className={limitCardClass}>
                    <LimitCardBody text={bullet}>{renderInline(bullet)}</LimitCardBody>
                  </li>
                ))}
              </ul>
            ) : null}
            {section.note ? (
              <p className="mt-4 max-w-3xl border-l border-ink pl-4 text-[13.5px] leading-relaxed text-body">
                {renderInline(section.note)}
              </p>
            ) : null}
          </section>
        ))}

        <section className="mt-14 border-t border-hairline pt-8">
          <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-soft">
            {page.limitsHeading ?? "What it is not"}
          </p>
          <h2 className="mt-3 text-2xl font-semibold tracking-tight text-ink">Honest limits</h2>
          <ul className="mt-5 grid gap-4 md:grid-cols-2">
            {page.limitsBullets.map((bullet) => (
              <li key={bullet} className={limitCardClass}>
                <LimitCardBody text={bullet}>{renderInline(bullet)}</LimitCardBody>
              </li>
            ))}
          </ul>
          <p className="mt-5 max-w-3xl text-[14.5px] leading-relaxed text-body">
            {renderInline(STANDARD_LIMIT_SENTENCE)}
          </p>
        </section>

        <FurtherReading path={page.path} />

        <StandardCta />
      </main>

      <SiteFooter maxWidth="max-w-5xl" />
    </div>
  );
}
