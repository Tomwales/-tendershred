import { Link, createFileRoute } from "@tanstack/react-router";

import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { renderInline } from "~/components/solution-page";
import { karuFigureStrings } from "~/lib/examples/karu-figures";
import { getKaruLiftProof } from "~/lib/examples/karu-lift";
import { breadcrumbJsonLd, seoHead } from "~/lib/seo";
import { SOLUTIONS_HUB, solutionPages } from "~/lib/solutions";

export const Route = createFileRoute("/solutions/")({
  // The worked-example figures on the cards come from the parse.
  loader: async () => karuFigureStrings(await getKaruLiftProof()),
  head: () =>
    seoHead({
      path: SOLUTIONS_HUB.path,
      title: SOLUTIONS_HUB.seoTitle,
      description: SOLUTIONS_HUB.metaDescription,
      og: true,
      jsonLd: [breadcrumbJsonLd(SOLUTIONS_HUB.path, "Solutions")],
    }),
  component: SolutionsHubPage,
});

function SolutionsHubPage() {
  const pages = solutionPages(Route.useLoaderData());
  const heading = SOLUTIONS_HUB.h1.trim().endsWith(".")
    ? SOLUTIONS_HUB.h1.trim().slice(0, -1)
    : SOLUTIONS_HUB.h1.trim();

  return (
    <div className="min-h-dvh bg-paper text-ink selection:bg-brand/20">
      <SiteHeader active="solutions" maxWidth="max-w-5xl" />

      <main className="mx-auto max-w-5xl px-5 pb-24 pt-14 sm:px-8">
        <section className="max-w-3xl">
          <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
            {SOLUTIONS_HUB.eyebrow}
          </p>
          <h1 className="mt-4 text-balance text-4xl font-semibold leading-[1.05] tracking-tight text-ink sm:text-5xl">
            {heading}
            <span className="text-brand">.</span>
          </h1>
          <p className="mt-5 text-[16px] leading-relaxed text-strong">
            {renderInline(SOLUTIONS_HUB.lede)}
          </p>
        </section>

        <section className="mt-12 grid gap-4 md:grid-cols-2">
          {pages.map((page) => (
            <Link
              key={page.slug}
              to={page.path}
              className="group flex flex-col justify-between rounded-[2px] border border-ink bg-paper p-5 transition-[transform,border-color,box-shadow] duration-150 ease-out hover:-translate-y-0.5 hover:border-brand hover:shadow-[0_10px_24px_-14px_rgba(10,10,10,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
            >
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-brand">
                  {page.label}
                </p>
                <p className="mt-3 text-[14px] leading-relaxed text-body">
                  {page.metaDescription}
                </p>
              </div>
              <span className="mt-5 font-mono text-[11px] uppercase tracking-[0.16em] text-ink underline underline-offset-4 group-hover:text-brand">
                Read more
                <span aria-hidden="true" className="inline-block transition-transform duration-150 ease-out group-hover:translate-x-0.5">→</span>
              </span>
            </Link>
          ))}
        </section>

        <section className="mt-16 border-t border-hairline pt-10">
          <h2 className="text-2xl font-semibold tracking-tight text-ink">
            Try it on your own tender
          </h2>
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
      </main>

      <SiteFooter maxWidth="max-w-5xl" />
    </div>
  );
}
