import { Link, createFileRoute } from "@tanstack/react-router";

import { FurtherReading } from "~/components/further-reading";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { KARU_LIFT_PATH, getKaruLiftExample } from "~/lib/examples/karu-lift";
import { formatWords } from "~/lib/parser";
import { breadcrumbJsonLd, seoHead } from "~/lib/seo";

const PAGE_TITLE = "TenderShred vs a compliance matrix spreadsheet";

export const Route = createFileRoute("/compare/excel")({
  head: () =>
    seoHead({
      path: "/compare/excel",
      title: PAGE_TITLE,
      description:
        "A spreadsheet can hold a compliance matrix, but it cannot prove the quotes came from the tender or re-derive itself when the document changes. Where Excel is the right tool, where it is not, and how TenderShred's Excel export still gives you a workbook.",
      og: true,
      jsonLd: [breadcrumbJsonLd("/compare/excel", PAGE_TITLE)],
    }),
  // The worked example's figures come from the same parser run the example
  // page uses, nothing here is typed by hand.
  loader: async () => await getKaruLiftExample(),
  component: CompareExcelPage,
});

const ROWS: { aspect: string; spreadsheet: string; tendershred: string }[] = [
  {
    aspect: "Getting the quotes in",
    spreadsheet: "You retype or copy each requirement.",
    tendershred: "Every requirement extracted with its verbatim quote.",
  },
  {
    aspect: "Source trail",
    spreadsheet: "Only if you build the columns yourself.",
    tendershred: "Section heading, section number, line, and PDF page on every row.",
  },
  {
    aspect: "Re-running when the tender is amended",
    spreadsheet: "Start again, or reconcile by eye.",
    tendershred:
      "Amendment checker lists added, modified, removed and unchanged, with a CSV export.",
  },
  {
    aspect: "Proving the matrix matches the document",
    spreadsheet: "Nothing to point at.",
    tendershred:
      "SHA-256 fingerprints of the source text and of the matrix, printed in the Markdown, Excel and Word exports.",
  },
  {
    aspect: "Coverage against your evidence",
    spreadsheet: "Manual lookup per row.",
    tendershred:
      "Evidence library matched by keyword and category signals, 0 to 100 percent score, risk-ranked gap list.",
  },
  {
    aspect: "Company compliance",
    spreadsheet: "Separate tab you maintain by hand.",
    tendershred:
      "28 fixed facts with issue and expiry dates, verdicts of Met, Expiring soon, Expired, Not met, Needs answer, and expiry alerts on the dashboard.",
  },
  {
    aspect: "Writing effort",
    spreadsheet: "Counted by hand.",
    tendershred:
      "Stated word limits summed, plus roughly 250 words per open-ended mandatory row, labelled as an estimate.",
  },
  {
    aspect: "What you end up with",
    spreadsheet: "Your workbook.",
    tendershred:
      "Your workbook: the Excel export is a three-sheet matrix with a frozen header, dealbreaker colouring and a Compliant / Partial / Non-Compliant dropdown, plus audit and compliance appendices.",
  },
];

const RIGHT_ANSWER = [
  {
    lead: "A small tender.",
    body: "A handful of requirements, under a page of them, where retyping each one takes minutes rather than an evening.",
  },
  {
    lead: "A template you already trust.",
    body: "If your spreadsheet has served you through bids before, keep it. A tool you know beats a new one you have to learn under deadline.",
  },
  {
    lead: "No compliance evidence to track.",
    body: "No certificates to watch for expiry, no insurance schedules to check, no policy documents to cite against each requirement.",
  },
];

const NOT_RIGHT = [
  {
    lead: "Long prose tenders.",
    body: "When requirements are buried in paragraphs across dozens of pages, retyping and locating every one by hand is where rows get missed.",
  },
  {
    lead: "Mandatory and desirable mixed together.",
    body: "A sentence using shall or must can sit right beside one using should. Keeping the two apart by hand is a column you have to get right on every row.",
  },
  {
    lead: "Amendments after issue.",
    body: "When an addendum rewrites three clauses, a hand-built matrix has to be reconciled by eye, or rebuilt from scratch and re-checked.",
  },
  {
    lead: "Expiring certificates you must evidence.",
    body: "An expiry date in a separate tab does not tell you which requirements it disqualifies, or when.",
  },
];

function CompareExcelPage() {
  const example = Route.useLoaderData();

  return (
    <div className="min-h-dvh bg-paper text-ink selection:bg-brand/20">
      <SiteHeader active="compare" maxWidth="max-w-6xl" />
      <main className="mx-auto max-w-6xl px-5 pb-24 pt-10 sm:px-8">
      {/* Hero */}
      <section className="max-w-3xl">
        <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
          Comparison // spreadsheet
        </p>
        <h1 className="mt-4 text-balance text-4xl font-semibold leading-[1.05] tracking-tight text-ink sm:text-5xl">
          A spreadsheet can hold a compliance matrix. It can&apos;t prove where the rows came from.
        </h1>
        <p className="mt-5 text-[16px] leading-relaxed text-strong">
          Yes, a spreadsheet can hold a compliance matrix, and for a small tender it is often the
          right tool: free, flexible, familiar. What a spreadsheet you build by hand cannot do is prove
          the quotes came from the document, or re-derive itself when the tender changes. TenderShred
          does those two things, and then hands you back a workbook you keep working in.
        </p>
        <div className="mt-8 space-y-4 border-l border-ink pl-5 text-[14.5px] leading-relaxed text-body">
          <p>
            TenderShred is not a spreadsheet replacement. Its Excel export is a three-sheet workbook:
            the matrix, an audit appendix and a compliance appendix, with a frozen header,
            dealbreaker colouring and a Compliant / Partial / Non-Compliant dropdown per row. Nothing
            stops you taking that workbook and doing the rest of the bid in Excel.
          </p>
          <p>
            The difference is where the rows come from. In a hand-built sheet you are the extraction
            engine: you read the tender, retype the requirement and remember where it sits. Here the
            rows are pulled out by deterministic code with the tender&apos;s own words, a source
            location on every row, and SHA-256 fingerprints so anyone can check the matrix against the
            document.
          </p>
        </div>
      </section>

      {/* The comparison table */}
      <section className="mt-16 border-t border-hairline pt-10">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">
          A spreadsheet you build by hand, next to TenderShred
        </h2>
        <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
          Be fair about the spreadsheet: it is free, it bends to any format you like, and no vendor can
          take it away. Here is what changes when the matrix is generated instead of typed.
        </p>
        <div className="mt-6 overflow-x-auto rounded-[2px] border border-ink bg-paper">
          <table className="w-full min-w-[860px] border-collapse text-left">
            <thead>
              <tr className="border-b border-ink font-mono text-[10px] uppercase tracking-[0.16em] text-soft">
                <th scope="col" className="px-4 py-3 font-normal">
                  &nbsp;
                </th>
                <th scope="col" className="px-4 py-3 font-normal">
                  A spreadsheet you build by hand
                </th>
                <th scope="col" className="px-4 py-3 font-normal">
                  TenderShred
                </th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => (
                <tr key={row.aspect} className="border-b border-hairline align-top last:border-0">
                  <th
                    scope="row"
                    className="whitespace-nowrap px-4 py-3 font-mono text-[11px] uppercase tracking-[0.12em] text-ink"
                  >
                    {row.aspect}
                  </th>
                  <td className="px-4 py-3 text-[13.5px] leading-relaxed text-body">
                    {row.spreadsheet}
                  </td>
                  <td className="px-4 py-3 text-[13.5px] leading-relaxed text-strong">
                    {row.tendershred}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* When a spreadsheet is right */}
      <section className="mt-16 border-t border-hairline pt-10">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">
          When a spreadsheet is the right answer
        </h2>
        <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
          Plenty of bids do not need this tool. If any of these describes the tender in front of you, a
          spreadsheet is fine, and it is free.
        </p>
        <ul className="mt-5 grid gap-3 md:grid-cols-2">
          {RIGHT_ANSWER.map((item) => (
            <li
              key={item.lead}
              className="rounded-[2px] border border-ink bg-paper p-4 text-[13.5px] leading-relaxed text-body"
            >
              <span className="font-semibold text-ink">{item.lead}</span> {item.body}
            </li>
          ))}
        </ul>
      </section>

      {/* When it is not */}
      <section className="mt-16 border-t border-hairline pt-10">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">When it is not</h2>
        <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
          The cases where the spreadsheet stops being a shortcut and starts being the risk.
        </p>
        <ul className="mt-5 grid gap-3 md:grid-cols-2">
          {NOT_RIGHT.map((item) => (
            <li
              key={item.lead}
              className="rounded-[2px] border border-ink bg-paper p-4 text-[13.5px] leading-relaxed text-body"
            >
              <span className="font-semibold text-ink">{item.lead}</span> {item.body}
            </li>
          ))}
        </ul>
        <p className="mt-6 max-w-3xl text-[14.5px] leading-relaxed text-body">
          None of that makes a spreadsheet a bad tool. It makes it a tool with no memory of the
          document it came from, and on a tender that gets amended, or a certificate that lapses
          mid-bid, that is the part you end up doing twice.
        </p>
      </section>

      {/* Worked proof */}
      <section className="mt-16 border-t border-hairline pt-10">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">A worked proof, not a claim</h2>
        <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
          Rather than compare against a spreadsheet we built ourselves, look at the output on a real
          tender. TenderShred parsed a{" "}
          <strong className="font-mono text-ink">{formatWords(example.pages)}-page</strong>{" "}
          public advertisement tender and found{" "}
          <strong className="font-mono text-ink">
            {formatWords(example.requirements)} requirements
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
          <Link
            to="/compare/chatgpt"
            className="btn btn-secondary btn-md"
          >
            Compared with a chatbot
          </Link>
        </div>
      </section>

      <FurtherReading path="/compare/excel" />

      {/* Closing CTA */}
      <section className="mt-16 border-t border-hairline pt-10">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">Try it on your own tender</h2>
        <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
          Paste a tender or drop the PDF into the free demo (no account, no email address) and
          look at the matrix it returns. If it is the kind of tender a spreadsheet already handles
          comfortably, keep the spreadsheet. If it is long, prose-heavy, amended or tied to expiring
          certificates, the demo will show you what changes.
        </p>
        <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
          When you want the matrix as a permanent record: a{" "}
          <strong className="font-mono text-ink">$49</strong> Single Tender Pack buys one tender
          shred with the exports,{" "}
          <strong className="font-mono text-ink">$199 a month</strong> is Solo with up to 5 active
          tenders, and{" "}
          <strong className="font-mono text-ink">$499 a month</strong> is the Bid Pro Workspace with
          up to 15 active tenders, the evidence library and coverage scoring. One person per
          account.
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
      </main>
      <SiteFooter maxWidth="max-w-6xl" />
    </div>
  );
}
