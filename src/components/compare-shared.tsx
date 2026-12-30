import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { FurtherReading } from "~/components/further-reading";
import { LimitCardBody, limitCardClass } from "~/components/limit-card";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { COMPARISONS } from "~/lib/comparisons";
import { KARU_LIFT_PATH } from "~/lib/examples/karu-lift";
import type { WorkedExample } from "~/lib/examples/karu-lift";
import { formatWords } from "~/lib/parser";

export interface CompareTableRow {
  aspect: string;
  vendor: string;
  tendershred: string;
}

export interface CompareCard {
  lead: string;
  body: string;
}

export interface ComparePageContent {
  eyebrow: string;
  h1: string;
  lede: string;
  paragraphs: string[];
  tableHeading: string;
  vendorColumnHeading: string;
  rows: CompareTableRow[];
  sourceLine: string;
  rightHeading: string;
  rightLede: string;
  rightCards: CompareCard[];
  fitsHeading: string;
  fitsLede: string;
  fitsCards: CompareCard[];
  /** Paths of sibling comparison pages to cross-link at the bottom. */
  crossLinks: string[];
  /** Optional extra sentence in the closing section (e.g. Tenderlake). */
  closingExtra?: string;
}

const NOT_DOES: CompareCard[] = [
  {
    lead: "It does not write your answers.",
    body: "No bid prose, no win themes, no persuasive drafting.",
  },
  {
    lead: "It does not interpret.",
    body: "No model in the loop; it will not infer an unstated deadline or decide which requirement matters commercially. It quotes, classifies and counts.",
  },
  {
    lead: "Its categories are keyword rules, not judgement.",
    body: "The quote is always on the row, so you can re-file anything the rules got wrong.",
  },
  {
    lead: "It only reads text.",
    body: "A scanned PDF with no text layer is rejected with a plain explanation. Tested formats: pasted text, TXT, DOCX, PDFs with a text layer, TED-style eForm contract notices.",
  },
  {
    lead: "Coverage scoring is keyword and category matching.",
    body: "It rewards evidence written in the tender's vocabulary; a gap is a prompt to rewrite the evidence, not a verdict on your capability.",
  },
  {
    lead: "It does not discover tenders and it does not submit anything.",
    body: "No alerting, no portal upload, no e-signature, no submission tracking.",
  },
  {
    lead: "It is one person, one account.",
    body: "No invitations, no shared workspace, no seat management, no SSO.",
  },
  {
    lead: "It does not verify certificates with the issuer.",
    body: "A \u201cMet\u201d means the account holder recorded that fact, with that reference and that expiry.",
  },
  {
    lead: "It is not legal advice.",
    body: "",
  },
];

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

function CardList({ items }: { items: CompareCard[] }) {
  return (
    <ul className="mt-5 grid gap-4 md:grid-cols-2">
      {items.map((item) => (
        <li key={item.lead} className={limitCardClass}>
          <LimitCardBody text={item.body} lead={item.lead}>
            {item.body ? item.body : null}
          </LimitCardBody>
        </li>
      ))}
    </ul>
  );
}

export function NotDoesSection() {
  return (
    <section className="mt-16 border-t border-hairline pt-10">
      <h2 className="text-2xl font-semibold tracking-tight text-ink">
        What TenderShred does not do
      </h2>
      <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.16em] text-soft">
        Worth knowing before you pay for it
      </p>
      <CardList items={NOT_DOES} />
    </section>
  );
}

function CrossLink({ path }: { path: string }) {
  const link = COMPARISONS.find((item) => item.path === path);
  if (!link) return null;
  return (
    <Link
      to={link.path}
      className="btn btn-secondary btn-md"
    >
      {link.crossLabel}
    </Link>
  );
}

export function CompareCta({ crossLinks = [], extra }: { crossLinks?: string[]; extra?: string }) {
  return (
    <section className="mt-16 border-t border-hairline pt-10">
      <h2 className="text-2xl font-semibold tracking-tight text-ink">Try it on your own tender</h2>
      {extra ? (
        <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-strong">{extra}</p>
      ) : null}
      <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
        Paste a tender or drop the PDF into the free demo (no account, no email address) and look
        at the matrix it returns. Then, if you want the matrix as a permanent record: a{" "}
        <strong className="font-mono text-ink">$49</strong> Single Tender Pack buys one tender shred
        with the exports, <strong className="font-mono text-ink">$199 a month</strong> is Solo with
        up to 5 active tenders, and <strong className="font-mono text-ink">$499 a month</strong> is
        the Bid Pro Workspace with up to 15 active tenders, the evidence library and coverage
        scoring. One person per account, prices in USD.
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
        {crossLinks.map((path) => (
          <CrossLink key={path} path={path} />
        ))}
      </div>
    </section>
  );
}

export function CompareShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-paper text-ink selection:bg-brand/20">
      <SiteHeader active="compare" maxWidth="max-w-6xl" />
      <main className="mx-auto max-w-6xl px-5 pb-24 pt-10 sm:px-8">{children}</main>
      <SiteFooter maxWidth="max-w-6xl" />
    </div>
  );
}

/**
 * The full competitor comparison page: hero, comparison table with the dated
 * source line, where the vendor is the right answer, where TenderShred fits,
 * the worked proof (read live from the parser), the shared limits list and the
 * closing CTA.
 */
export function ComparePage({
  content,
  example,
  path,
}: {
  content: ComparePageContent;
  example: WorkedExample;
  /** Route path, e.g. "/compare/tenderlake": keys the Further reading block. */
  path: string;
}) {
  return (
    <CompareShell>
      {/* Hero */}
      <section className="max-w-3xl">
        <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
          {content.eyebrow}
        </p>
        <h1 className="mt-4 text-balance text-4xl font-semibold leading-[1.05] tracking-tight text-ink sm:text-5xl">
          <HeadingWithStop text={content.h1} />
        </h1>
        <p className="mt-5 text-[16px] leading-relaxed text-strong">{content.lede}</p>
        <div className="mt-8 space-y-4 border-l border-ink pl-5 text-[14.5px] leading-relaxed text-body">
          {content.paragraphs.map((paragraph) => (
            <p key={paragraph.slice(0, 48)}>{paragraph}</p>
          ))}
        </div>
      </section>

      {/* The comparison table */}
      <section className="mt-16 border-t border-hairline pt-10">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">{content.tableHeading}</h2>
        <div className="mt-6 overflow-x-auto rounded-[2px] border border-ink bg-paper">
          <table className="w-full min-w-[860px] border-collapse text-left">
            <thead>
              <tr className="border-b border-ink font-mono text-[10px] uppercase tracking-[0.16em] text-soft">
                <th scope="col" className="px-4 py-3 font-normal">
                  Aspect
                </th>
                <th scope="col" className="px-4 py-3 font-normal">
                  {content.vendorColumnHeading}
                </th>
                <th scope="col" className="px-4 py-3 font-normal">
                  TenderShred
                </th>
              </tr>
            </thead>
            <tbody>
              {content.rows.map((row) => (
                <tr key={row.aspect} className="border-b border-hairline align-top last:border-0">
                  <th
                    scope="row"
                    className="whitespace-nowrap px-4 py-3 font-mono text-[11px] uppercase tracking-[0.12em] text-ink"
                  >
                    {row.aspect}
                  </th>
                  <td className="px-4 py-3 text-[13.5px] leading-relaxed text-body">
                    {row.vendor}
                  </td>
                  <td className="px-4 py-3 text-[13.5px] leading-relaxed text-strong">
                    {row.tendershred}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
          {content.sourceLine}
        </p>
      </section>

      {/* Where the vendor is the right answer */}
      <section className="mt-16 border-t border-hairline pt-10">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">{content.rightHeading}</h2>
        <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
          {content.rightLede}
        </p>
        <CardList items={content.rightCards} />
      </section>

      {/* Where TenderShred fits */}
      <section className="mt-16 border-t border-hairline pt-10">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">{content.fitsHeading}</h2>
        <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">{content.fitsLede}</p>
        <CardList items={content.fitsCards} />
      </section>

      {/* Worked proof */}
      <section className="mt-16 border-t border-hairline pt-10">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">A worked proof, not a claim</h2>
        <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
          Rather than compare against a product we built ourselves, look at the output on a real
          tender. TenderShred parsed a{" "}
          <strong className="font-mono text-ink">{formatWords(example.pages)}-page</strong> public
          advertisement tender and found{" "}
          <strong className="font-mono text-ink">
            {formatWords(example.requirements)} requirements
          </strong>{" "}
          and{" "}
          <strong className="font-mono text-ink">
            {formatWords(example.dealbreakers)} dealbreakers
          </strong>: every one with its verbatim quote, section, line and PDF page, and both SHA-256
          fingerprints printed so you can re-upload the same PDF in the demo and compare.
        </p>
        <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
          Every number on that page is computed by the parser when the page loads. Nothing is typed by
          hand, so if the parser changes the page changes with it.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link
            to={KARU_LIFT_PATH}
            className="btn btn-secondary btn-md"
          >
            See the worked example
          </Link>
        </div>
      </section>

      <NotDoesSection />

      <FurtherReading path={path} />

      <CompareCta crossLinks={content.crossLinks} extra={content.closingExtra} />
    </CompareShell>
  );
}
