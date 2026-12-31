/**
 * /examples/karu-lift-tender, a real public tender, shredded.
 *
 * Public, crawlable worked example. Every figure and every row on this page is
 * computed by the current parser from the stored extracted text of a real
 * public advertisement tender, on the server, on each request, nothing is
 * typed by hand. Both SHA-256 fingerprints are printed so a reader can
 * re-upload the same PDF in the demo and compare.
 */

import { Link, createFileRoute } from "@tanstack/react-router";

import { Fingerprints } from "~/components/fingerprints";
import { FurtherReading } from "~/components/further-reading";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import {
  KARU_LIFT_PATH,
  KARU_LIFT_SOURCE_NAME,
  getKaruLiftExample,
} from "~/lib/examples/karu-lift";
import { ESTIMATED_WORDS_PER_REQUIREMENT, formatWords } from "~/lib/parser";
import { breadcrumbJsonLd, seoHead } from "~/lib/seo";

const EXAMPLE_TITLE = "A real tender, shredded";

/** Quotes longer than this collapse behind a plain HTML "full quote" toggle. */
const QUOTE_PREVIEW_CHARS = 200;

export const Route = createFileRoute("/examples/karu-lift-tender")({
  head: ({ loaderData }) => {
    const lead =
      typeof loaderData?.requirements === "number"
        ? `A real tender, shredded: ${loaderData.requirements} requirements with verbatim quotes and SHA-256 fingerprints`
        : "A real tender, shredded: requirements with verbatim quotes and SHA-256 fingerprints";
    return seoHead({
      path: KARU_LIFT_PATH,
      title: `${lead} | TenderShred`,
      description: lead,
      og: true,
      jsonLd: [breadcrumbJsonLd(KARU_LIFT_PATH, EXAMPLE_TITLE)],
    });
  },
  // Parsed on the server so the counts, rows and fingerprints are in the
  // first paint, a crawler sees the page without JavaScript.
  loader: async () => await getKaruLiftExample(),
  component: KaruLiftExamplePage,
});

const CATEGORY_TONE: Record<string, string> = {
  Technical: "text-info",
  Commercial: "text-warn",
  Legal: "text-legal",
  Experience: "text-ok",
};

function KaruLiftExamplePage() {
  const example = Route.useLoaderData();
  const effort = example.writingEffort;

  return (
    <div className="min-h-dvh bg-paper text-ink selection:bg-brand/20">
      <SiteHeader maxWidth="max-w-6xl" />
      <main className="mx-auto max-w-6xl px-5 pb-24 pt-10 sm:px-8">
      <article>
        <header className="max-w-3xl">
          <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
            Worked example // public advertisement tender
          </p>
          <h1 className="mt-4 text-balance text-4xl font-semibold leading-[1.05] tracking-tight text-ink sm:text-5xl">
            A real tender, shredded.
          </h1>
          <p className="mt-5 inline-block rounded-[2px] border border-ink px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-soft">
            Historical example · a real 2021 tender shown as a worked example
          </p>
          <p className="mt-4 text-[16px] leading-relaxed text-strong">
            This is TenderShred&apos;s output on a real public tender: the{" "}
            {example.pages}-page advertisement document for Tender No.
            KarU/OT/003/2021-2022, Karatina University (Kenya): the supply,
            delivery, installation, testing and commissioning of a lift
            sub-contract for the proposed library, tendered under the open
            competitive method (National). The source file is{" "}
            <span className="break-all font-mono text-[13px] text-ink">
              {KARU_LIFT_SOURCE_NAME}
            </span>
            .
          </p>
          <p className="mt-4 text-[14.5px] leading-relaxed text-body">
            Every number, quote and fingerprint below is computed by running
            the deterministic parser over the extracted text of that PDF when
            this page is requested. Nothing is typed by hand: when the parser
            changes, this page changes.
          </p>
        </header>

        {/* Parser-computed figures */}
        <section
          aria-label="Parser-computed figures"
          className="mt-10 border-t border-hairline pt-8"
        >
          <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
            What the parser found
          </p>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-[2px] border border-ink bg-paper p-4">
              <dt className="font-mono text-[11px] uppercase tracking-[0.16em] text-soft">
                Requirements
              </dt>
              <dd className="mt-2 font-mono text-2xl text-ink">
                {formatWords(example.requirements)}
              </dd>
            </div>
            <div className="rounded-[2px] border border-ink bg-paper p-4">
              <dt className="font-mono text-[11px] uppercase tracking-[0.16em] text-soft">
                Potential dealbreakers
              </dt>
              <dd className="mt-2 font-mono text-2xl text-brand">
                {formatWords(example.dealbreakers)}
              </dd>
            </div>
            <div className="rounded-[2px] border border-ink bg-paper p-4">
              <dt className="font-mono text-[11px] uppercase tracking-[0.16em] text-soft">
                Estimated writing effort
              </dt>
              <dd className="mt-2 font-mono text-2xl text-ink">
                {formatWords(effort.total)}{" "}
                <span className="text-sm text-soft">words (estimate)</span>
              </dd>
            </div>
            <div className="rounded-[2px] border border-ink bg-paper p-4">
              <dt className="font-mono text-[11px] uppercase tracking-[0.16em] text-soft">
                Mandatory / Desirable
              </dt>
              <dd className="mt-2 font-mono text-2xl text-ink">
                {formatWords(example.byObligation.Mandatory)}{" "}
                <span className="text-muted">/</span>{" "}
                {formatWords(example.byObligation.Desirable)}
              </dd>
            </div>
          </dl>

          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            <div className="rounded-[2px] border border-ink bg-paper p-4">
              <h2 className="font-mono text-[11px] uppercase tracking-[0.18em] text-soft">
                Category split
              </h2>
              <dl className="mt-3 grid grid-cols-2 gap-2 font-mono text-[12px] sm:grid-cols-4">
                <div>
                  <dt className="text-info">Technical</dt>
                  <dd className="mt-1 text-ink">
                    {formatWords(example.byCategory.Technical)}
                  </dd>
                </div>
                <div>
                  <dt className="text-warn">Commercial</dt>
                  <dd className="mt-1 text-ink">
                    {formatWords(example.byCategory.Commercial)}
                  </dd>
                </div>
                <div>
                  <dt className="text-legal">Legal</dt>
                  <dd className="mt-1 text-ink">
                    {formatWords(example.byCategory.Legal)}
                  </dd>
                </div>
                <div>
                  <dt className="text-ok">Experience</dt>
                  <dd className="mt-1 text-ink">
                    {formatWords(example.byCategory.Experience)}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-[2px] border border-ink bg-paper p-4 text-[13px] leading-relaxed text-body">
              <p>
                <span className="text-ink">Potential dealbreakers.</span>{" "}
                {example.dealbreakers > 0
                  ? `${formatWords(example.dealbreakers)} of the ${formatWords(example.requirements)} requirements carry a dealbreaker flag with a named reason: a certification or standard, an insurance or turnover minimum, or a hard submission deadline found in that row's own quote.`
                  : "The parser flagged no dealbreakers in this document: no row's quote triggered the dealbreaker rule table."}
              </p>
              <p className="mt-3">
                <span className="text-ink">
                  Estimated writing effort.
                </span>{" "}
                {effort.stated > 0
                  ? `${formatWords(effort.stated)} stated words, plus an estimate of ${ESTIMATED_WORDS_PER_REQUIREMENT} words for each of the ${formatWords(effort.estimatedCount)} open-ended mandatory requirements that state no limit.`
                  : `No requirement in this document states a word limit, so the estimate is ${formatWords(effort.estimatedCount)} open-ended mandatory requirements × ${ESTIMATED_WORDS_PER_REQUIREMENT} words, an estimate, not a stated figure.`}
              </p>
              <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.12em] text-muted">
                {example.withWordLimit === 0
                  ? "0 requirements with a stated word limit"
                  : `${formatWords(example.withWordLimit)} requirements with a stated word limit`}{" "}
                · {formatWords(example.withDeadline)} with a stated deadline ·{" "}
                {formatWords(example.characters)} characters extracted
              </p>
            </div>
          </div>
        </section>

        {/* Fingerprints */}
        <section
          aria-label="SHA-256 fingerprints"
          className="mt-10 border-t border-hairline pt-8"
        >
          <h2 className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
            Fingerprints
          </h2>
          <p className="mt-3 max-w-3xl text-[14px] leading-relaxed text-body">
            The source hash is SHA-256 of the extracted tender text with layout
            folded; the matrix hash covers every row: reference, verbatim
            quote, category, obligation, word limit, deadline, page, section
            and line. The same text always produces the same matrix, so a
            reader can upload the same PDF to the demo and compare both hashes
            instead of taking the claim on trust.
          </p>
          <Fingerprints
            source={example.sourceFingerprint}
            matrix={example.matrixFingerprint}
          />
          <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
            {formatWords(example.pages)} pages ·{" "}
            {formatWords(example.words)} words · source file:{" "}
            {KARU_LIFT_SOURCE_NAME}
          </p>
        </section>

        {/* The first rows of the matrix */}
        <section
          aria-label="First 25 requirements"
          className="mt-10 border-t border-hairline pt-8"
        >
          <h2 className="text-2xl font-semibold tracking-tight text-ink">
            The first {example.rowsShown} requirements
          </h2>
          <p className="mt-2 max-w-3xl text-[14px] leading-relaxed text-body">
            First {example.rowsShown} of {formatWords(example.requirements)}{" "}
            requirements. The full matrix is what the demo produces.
            {example.capped
              ? ` (The parser stopped at its ceiling: ${formatWords(example.totalFound)} requirements were found in the text.)`
              : ""}
          </p>

          <div className="mt-5 overflow-x-auto rounded-[2px] border border-ink bg-paper">
            <table className="w-full min-w-[1040px] border-collapse text-left">
              <thead>
                <tr className="border-b border-ink font-mono text-[10px] uppercase tracking-[0.16em] text-soft">
                  <th scope="col" className="px-4 py-3 font-normal">
                    Ref
                  </th>
                  <th scope="col" className="px-4 py-3 font-normal">
                    Verbatim quote
                  </th>
                  <th scope="col" className="px-4 py-3 font-normal">
                    Source
                  </th>
                  <th scope="col" className="px-4 py-3 font-normal">
                    Category
                  </th>
                  <th scope="col" className="px-4 py-3 font-normal">
                    Obligation
                  </th>
                  <th scope="col" className="px-4 py-3 font-normal">
                    Word limit
                  </th>
                  <th scope="col" className="px-4 py-3 font-normal">
                    Dealbreaker
                  </th>
                </tr>
              </thead>
              <tbody>
                {example.rows.map((row) => (
                  <tr
                    key={row.ref}
                    className="border-b border-hairline align-top last:border-b-0"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-soft">
                      {row.ref}
                    </td>
                    <td className="px-4 py-3 text-[13.5px] leading-relaxed text-ink">
                      {row.quote.length <= QUOTE_PREVIEW_CHARS ? (
                        row.quote
                      ) : (
                        <details>
                          <summary className="cursor-pointer list-none">
                            {row.quote.slice(0, QUOTE_PREVIEW_CHARS).trimEnd()}…{" "}
                            <span className="whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.12em] text-brand underline decoration-brand underline-offset-4">
                              full quote
                            </span>
                          </summary>
                          <p className="mt-2 text-strong">{row.quote}</p>
                        </details>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] leading-relaxed text-soft">
                      {row.sourceLabel}
                    </td>
                    <td
                      className={`whitespace-nowrap px-4 py-3 font-mono text-[11px] ${
                        CATEGORY_TONE[row.category] ?? "text-strong"
                      }`}
                    >
                      {row.category}
                    </td>
                    <td
                      className={`whitespace-nowrap px-4 py-3 font-mono text-[11px] ${
                        row.obligation === "Mandatory"
                          ? "text-brand"
                          : "text-body"
                      }`}
                    >
                      {row.obligation}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-body">
                      {row.wordLimit === null
                        ? "not stated"
                        : `${row.wordLimit} words`}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] leading-relaxed">
                      {row.potentialDealbreaker ? (
                        <span className="text-brand">
                          {row.potentialDealbreakerReason ?? "Flagged"}
                        </span>
                      ) : (
                        <span className="text-muted">·</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
            Parsed by the same engine as the live demo · no language model ·
            same document, same rows
          </p>
        </section>

        {/* Run it yourself */}
        <section className="mt-12 border-t border-hairline pt-8">
          <h2 className="text-xl font-semibold tracking-tight text-ink">
            Check it yourself
          </h2>
          <p className="mt-3 max-w-3xl text-[14.5px] leading-relaxed text-body">
            Upload the same PDF in the demo (no account needed) and the
            counts, the rows and both SHA-256 fingerprints come out the same.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to="/"
              className="btn btn-primary btn-md"
            >
              Open the demo
            </Link>
            <Link
              to="/compare/chatgpt"
              className="btn btn-secondary btn-md"
            >
              Compared with a chatbot
            </Link>
          </div>
        </section>

        <FurtherReading path={KARU_LIFT_PATH} />
      </article>
      </main>
      <SiteFooter maxWidth="max-w-6xl" />
    </div>
  );
}
