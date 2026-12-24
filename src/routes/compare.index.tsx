import { Link, createFileRoute } from "@tanstack/react-router";

import { CompareCta, CompareShell, NotDoesSection } from "~/components/compare-shared";
import { COMPARISONS, COMPARISONS_HUB } from "~/lib/comparisons";
import { breadcrumbJsonLd, seoHead } from "~/lib/seo";

export const Route = createFileRoute("/compare/")({
  head: () =>
    seoHead({
      path: COMPARISONS_HUB.path,
      title: COMPARISONS_HUB.seoTitle,
      description: COMPARISONS_HUB.metaDescription,
      og: true,
      jsonLd: [breadcrumbJsonLd(COMPARISONS_HUB.path, COMPARISONS_HUB.label)],
    }),
  component: CompareHubPage,
});

function CompareHubPage() {
  const heading = COMPARISONS_HUB.h1.trim().endsWith(".")
    ? COMPARISONS_HUB.h1.trim().slice(0, -1)
    : COMPARISONS_HUB.h1.trim();

  return (
    <CompareShell>
      <section className="max-w-3xl">
        <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
          {COMPARISONS_HUB.eyebrow}
        </p>
        <h1 className="mt-4 text-balance text-4xl font-semibold leading-[1.05] tracking-tight text-ink sm:text-5xl">
          {heading}
          <span className="text-brand">.</span>
        </h1>
        <p className="mt-5 text-[16px] leading-relaxed text-strong">{COMPARISONS_HUB.lede}</p>
      </section>

      <section className="mt-12 grid gap-4 md:grid-cols-2">
        {COMPARISONS.map((page) => (
          <Link
            key={page.slug}
            to={page.path}
            className="group flex flex-col justify-between rounded-[2px] border border-ink bg-paper p-5 transition-[transform,border-color,box-shadow] duration-150 ease-out hover:-translate-y-0.5 hover:border-brand hover:shadow-[0_10px_24px_-14px_rgba(10,10,10,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
          >
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-brand">
                {page.label}
              </p>
              <p className="mt-3 text-[14px] leading-relaxed text-body">{page.blurb}</p>
            </div>
            <span className="mt-5 font-mono text-[11px] uppercase tracking-[0.16em] text-ink underline underline-offset-4 group-hover:text-brand">
              Read the comparison
              <span aria-hidden="true" className="inline-block transition-transform duration-150 ease-out group-hover:translate-x-0.5">→</span>
            </span>
          </Link>
        ))}
      </section>

      <NotDoesSection />

      <CompareCta />
    </CompareShell>
  );
}
