import { Link, createFileRoute } from "@tanstack/react-router";

import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { karuFigureStrings } from "~/lib/examples/karu-figures";
import { getKaruLiftProof } from "~/lib/examples/karu-lift";
import { breadcrumbTrailJsonLd, seoHead } from "~/lib/seo";

const PAGE_PATH = "/resources/compliance-matrix-template";
const PAGE_TITLE = "Free tender compliance matrix template";
const PAGE_DESCRIPTION =
  "A free blank tender compliance matrix template in nine columns: Ref, Requirement (verbatim), Category, Mandatory, Limit, Deadline, Owner, Evidence and Status. Download it as a CSV or Excel file, or copy the columns into a spreadsheet.";

/** The nine columns, in the order post 1 names them. */
const COLUMNS: { name: string; meaning: string }[] = [
  {
    name: "Ref",
    meaning: "The section or question number from the tender, so a colleague can find the row in the document.",
  },
  {
    name: "Requirement (verbatim)",
    meaning: "The requirement quoted word for word, never paraphrased. The buyer scores your bid against its own wording.",
  },
  {
    name: "Category",
    meaning: "Technical, Commercial, Legal or Experience.",
  },
  {
    name: "Mandatory",
    meaning:
      "Whether the tender makes the requirement mandatory or desirable. \u201cShall\u201d, \u201cmust\u201d and \u201cis required to\u201d usually mean mandatory; \u201cshould\u201d, \u201cdesirable\u201d and \u201cencouraged\u201d point to desirable.",
  },
  {
    name: "Limit",
    meaning: "The word limit the tender states for that answer, where it states one.",
  },
  {
    name: "Deadline",
    meaning: "The closing date and any per-question deadline.",
  },
  {
    name: "Owner",
    meaning: "Who on your team answers the row.",
  },
  {
    name: "Evidence",
    meaning: "The proof point, case study or certificate that backs the answer.",
  },
  {
    name: "Status",
    meaning: "Where you stand on it: covered, partial or gap is enough to start.",
  },
];

const PREVIEW_ROWS = 10;

export const Route = createFileRoute("/resources/compliance-matrix-template")({
  head: () =>
    seoHead({
      path: PAGE_PATH,
      title: `${PAGE_TITLE} | TenderShred`,
      description: PAGE_DESCRIPTION,
      og: true,
      jsonLd: [
        breadcrumbTrailJsonLd([
          { name: "Resources", path: "/resources" },
          { name: "Compliance matrix template", path: PAGE_PATH },
        ]),
      ],
    }),
  // The worked-row figures come from the parse of the stored Karu tender text.
  loader: async () => karuFigureStrings(await getKaruLiftProof()),
  component: ComplianceMatrixTemplatePage,
});

function ComplianceMatrixTemplatePage() {
  const figures = Route.useLoaderData();
  return (
    <div className="min-h-dvh bg-paper text-ink selection:bg-brand/20">
      <SiteHeader maxWidth="max-w-5xl" />

      <main className="mx-auto max-w-5xl px-5 pb-24 pt-14 sm:px-8">
        <nav
          aria-label="Breadcrumb"
          className="font-mono text-[11px] uppercase tracking-[0.2em] text-soft"
        >
          <Link to="/" className="transition hover:text-ink">
            Home
          </Link>
          <span aria-hidden className="mx-2">
            ›
          </span>
          <span>Resources</span>
          <span aria-hidden className="mx-2">
            ›
          </span>
          <span className="text-ink">Compliance matrix template</span>
        </nav>

        <section className="mt-6 max-w-3xl">
          <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
            Resources // free template
          </p>
          <h1 className="mt-4 text-balance text-4xl font-semibold leading-[1.05] tracking-tight text-ink sm:text-5xl">
            Free tender compliance matrix template<span className="text-brand">.</span>
          </h1>
          <p className="mt-5 text-[16px] leading-relaxed text-strong">
            A blank compliance matrix in the nine columns a working matrix needs. One
            row per requirement, quoted word for word, with the source, the obligation
            and where you stand on it. Download it as a CSV or Excel file, or copy the
            columns straight into a spreadsheet.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <a
              href="/resources/compliance-matrix-template.csv"
              download
              className="btn btn-primary btn-md"
            >
              Download CSV
            </a>
            <a
              href="/resources/compliance-matrix-template.xlsx"
              download
              className="btn btn-secondary btn-md"
            >
              Download Excel
            </a>
            <Link to="/" className="btn btn-secondary btn-md">
              Shred a tender, no signup
            </Link>
          </div>
          <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.14em] text-soft">
            No account and no email address needed. Free to copy and use in any bid.
          </p>
        </section>

        <section className="mt-16 border-t border-hairline pt-10">
          <h2 className="text-2xl font-semibold tracking-tight text-ink">
            The nine columns
          </h2>
          <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
            Every column earns its place. A matrix that leaves one out sends the reader
            back to the PDF. The{" "}
            <Link
              to="/blog/$slug"
              params={{ slug: "tender-compliance-matrix" }}
              className="font-medium text-brand underline underline-offset-4 transition hover:text-brand-hover"
            >
              guide to tender compliance matrices
            </Link>{" "}
            explains each one in full.
          </p>
          <dl className="mt-6 grid gap-4 md:grid-cols-2">
            {COLUMNS.map((column) => (
              <div key={column.name} className="card-elevated p-5">
                <dt className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink">
                  {column.name}
                </dt>
                <dd className="mt-2 text-[14px] leading-relaxed text-body">
                  {column.meaning}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mt-16 border-t border-hairline pt-10">
          <h2 className="text-2xl font-semibold tracking-tight text-ink">
            What the blank template looks like
          </h2>
          <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
            The header row and the first {PREVIEW_ROWS} empty rows, exactly as the
            downloads arrive. The Excel file also adds a dropdown on Mandatory,
            Category and Status.
          </p>
          <div className="card-elevated mt-6 overflow-x-auto">
            <table className="w-full min-w-[1040px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line">
                  {COLUMNS.map((column) => (
                    <th
                      key={column.name}
                      scope="col"
                      className="whitespace-nowrap px-4 py-3 font-mono text-[10px] font-normal uppercase tracking-[0.16em] text-soft"
                    >
                      {column.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: PREVIEW_ROWS }, (_, rowIndex) => (
                  <tr
                    key={rowIndex}
                    className="border-b border-hairline last:border-b-0"
                    aria-hidden="true"
                  >
                    {COLUMNS.map((column) => (
                      <td key={column.name} className="h-9 px-4 py-2">
                        &nbsp;
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-16 border-t border-hairline pt-10">
          <h2 className="text-2xl font-semibold tracking-tight text-ink">
            A worked row, from a real tender
          </h2>
          <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
            TenderShred parsed a real {figures.pages}-page public advertisement tender
            (Tender No. KarU/OT/003/2021-2022, Karatina University, Kenya) and found{" "}
            <strong className="font-mono text-ink">
              {figures.requirements} requirements
            </strong>
            , of which{" "}
            <strong className="font-mono text-ink">
              {figures.dealbreakers} carry a dealbreaker flag
            </strong>
            . One row reads like this:
          </p>
          <ul className="mt-5 grid gap-3 md:grid-cols-2">
            <li className="card-elevated p-4 text-[13.5px] leading-relaxed text-body">
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink">
                Ref
              </span>{" "}
              REQ-010
            </li>
            <li className="card-elevated p-4 text-[13.5px] leading-relaxed text-body">
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink">
                Requirement (verbatim)
              </span>{" "}
              &quot;Any tenderer found to have engaged in collusive conduct shall be
              disqualified and criminal and/or civil sanctions may be imposed.&quot;
            </li>
            <li className="card-elevated p-4 text-[13.5px] leading-relaxed text-body">
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink">
                Category and obligation
              </span>{" "}
              Legal · Mandatory · no word limit stated. It also carries a dealbreaker
              flag: pass/fail wording, &quot;shall be disqualified&quot;.
            </li>
            <li className="card-elevated p-4 text-[13.5px] leading-relaxed text-body">
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink">
                Status
              </span>{" "}
              A gap on a mandatory row is a risk you want to see early. Read the first 25
              rows and both SHA-256 fingerprints on the{" "}
              <Link
                to="/examples/karu-lift-tender"
                className="font-medium text-brand underline underline-offset-4 transition hover:text-brand-hover"
              >
                worked example
              </Link>
              .
            </li>
          </ul>
        </section>

        <section className="mt-16 border-t border-hairline pt-10">
          <h2 className="text-2xl font-semibold tracking-tight text-ink">
            From template to matrix
          </h2>
          <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
            A spreadsheet is a good place to keep a matrix once it exists. TenderShred
            builds the rows from the tender text itself, deterministically: each
            extracted requirement quoted verbatim, the section, line and PDF page, a
            mandatory or desirable flag, word limits, deadlines and a dealbreaker flag
            with a named reason. Then a compliance verdict against the 28 facts on your
            profile.
          </p>
          <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
            Paste a tender or drop a PDF, DOCX or TXT on the{" "}
            <Link
              to="/"
              className="font-medium text-brand underline underline-offset-4 transition hover:text-brand-hover"
            >
              demo on the homepage
            </Link>{" "}
            and press &quot;Shred Tender&quot;. When you want the matrix as a permanent
            record: a <strong className="font-mono text-ink">$49</strong> Single Tender
            Pack buys one tender shred with the exports,{" "}
            <strong className="font-mono text-ink">$199 a month</strong> is Solo with up
            to 5 active tenders, and{" "}
            <strong className="font-mono text-ink">$499 a month</strong> is the Bid Pro
            Workspace with up to 15 active tenders, the evidence library and coverage
            scoring. One person per account, prices in USD, on the{" "}
            <Link
              to="/pricing"
              className="font-medium text-brand underline underline-offset-4 transition hover:text-brand-hover"
            >
              pricing page
            </Link>
            .
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link to="/" className="btn btn-primary btn-md">
              Shred a tender, no signup
            </Link>
            <Link to="/pricing" className="btn btn-secondary btn-md">
              See pricing
            </Link>
            <Link
              to="/blog/$slug"
              params={{ slug: "tender-compliance-matrix" }}
              className="btn btn-secondary btn-md"
            >
              How to build a compliance matrix
            </Link>
          </div>
        </section>

        <section className="mt-16 border-t border-hairline pt-10">
          <p className="max-w-3xl text-[13.5px] leading-relaxed text-body">
            Questions about the template? Email{" "}
            <span className="font-mono text-[13px] text-ink">
              <span>hello</span>
              <span>@</span>
              <span>tendershred.com</span>
            </span>
            . TenderShred does not verify certificates with the issuer and is not legal
            advice.
          </p>
        </section>
      </main>

      <SiteFooter maxWidth="max-w-5xl" />
    </div>
  );
}
