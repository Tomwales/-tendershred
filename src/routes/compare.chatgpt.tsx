import { Link, createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";

import { MatrixTable } from "~/components/matrix-table";
import type { MatrixRow } from "~/components/matrix-table";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import type { ParseResult } from "~/lib/parser";
import { SAMPLE_TENDER } from "~/lib/sample-tender";
import { breadcrumbJsonLd, seoHead } from "~/lib/seo";
import { shredTender } from "~/lib/shred";

export const Route = createFileRoute("/compare/chatgpt")({
  head: () =>
    seoHead({
      path: "/compare/chatgpt",
      title: "TenderShred vs a general AI assistant",
      description:
        "A chat reply cannot be checked line by line. TenderShred pulls out each requirement with its verbatim quote, section and page, and prints SHA-256 fingerprints so a buyer can verify the matrix.",
      og: true,
      jsonLd: [
        breadcrumbJsonLd("/compare/chatgpt", "TenderShred vs a general AI assistant"),
      ],
    }),
  // Parse the demo tender on the server so the matrix is in the first paint, 
  // a real parse, not a mock-up.
  loader: async () => await shredTender({ data: { text: SAMPLE_TENDER } }),
  component: CompareChatGptPage,
});

const PROMPT = `You are helping me build a compliance matrix from a tender document. Do not summarise and do not write any bid prose.

Here is the tender text:

<<<PASTE THE TENDER TEXT HERE>>>

Return a Markdown table with exactly these columns, one row per requirement:

| ID | Verbatim quote | Section | Line | Category | Obligation | Word limit | Deadline |

Rules:
1. "Verbatim quote" is copied character for character from the tender. Never paraphrase, never merge two sentences, never correct a typo.
2. "Section" is the nearest heading above the quote. "Line" is the line number in the text I pasted, counting from 1.
3. "Category" is one of: Technical, Commercial, Legal, Experience.
4. "Obligation" is Mandatory if the sentence uses must, shall or will; Desirable if it uses should or may; otherwise write "unclear".
5. "Word limit" and "Deadline" are copied exactly as written in the tender, or "not stated". Do not calculate, convert or infer them.
6. Do not add requirements that are not in the text. Do not skip a requirement because it looks routine.
7. When you have finished, state how many rows you returned.`;

const PROPERTIES: { property: string; returns: string; why: string }[] = [
  {
    property: "Verbatim quote",
    returns:
      "The tender's own sentence, sliced out unchanged. No paraphrase, no merge, no correction: the row and the document agree or the row doesn't exist.",
    why: "You can defend a row in a clarification meeting by reading it aloud. A rewritten quote is an argument you can lose.",
  },
  {
    property: "Source location",
    returns:
      "Section heading and line number for every row, plus the PDF page number when you uploaded a PDF: `1. Scope of Requirements · line 4`.",
    why: "Anyone can navigate to the sentence in seconds: you, a reviewer, a colleague covering the bid while you're on leave.",
  },
  {
    property: "Repeatability",
    returns:
      "Deterministic code, no language model, no model calls. The same tender text always produces the same matrix, and two SHA-256 fingerprints (one over the source text, one over the matrix rows) are printed on the project view and in the export header so you can verify it.",
    why: "A matrix you re-run the morning of submission matches the one you priced against. Nothing silently changes between Monday and Friday.",
  },
  {
    property: "Word limit",
    returns: "Captured where the tender states one, with the number as written. Empty where it doesn't.",
    why: "Word limits are scored. Missing one costs marks you never see; inventing one wastes an evening trimming to a number the buyer never asked for.",
  },
  {
    property: "Deadline",
    returns:
      "The exact phrase from the tender plus an ISO date when it is an absolute date (12 March 2025 → 2025-03-12). Relative terms like \"within 30 days\" are kept as written rather than guessed at.",
    why: "Clarification deadlines and submission dates get missed because they sit in prose on page 61. Here they are on the row.",
  },
  {
    property: "Audit trail",
    returns:
      "Every row carries its ID, quote, category, obligation, the trigger word that made it a requirement (shall, must, should), source location and the document fingerprint, all of it travelling with the export.",
    why: "If the buyer asks \"where does it say that?\", the answer is in the row. If your director asks whether the matrix changed, you can hash it and compare.",
  },
];

const NOT_DOES = [
  {
    lead: "It does not write your answers.",
    body: "No bid prose, no win themes, no persuasive drafting. It tells you what the tender asks; you and your team decide what to say.",
  },
  {
    lead: "It does not interpret.",
    body: "There is no model in the loop, so it will not infer an unstated deadline, decide that a badly worded sentence \"probably means\" something, or tell you which requirements matter most commercially. It quotes, classifies and counts.",
  },
  {
    lead: "Its categories are keyword rules, not judgement.",
    body: "A requirement that talks about accessibility or WCAG files under Technical, and one that says \"comply with the Regulations\" files under Legal, but that is a rule table scoring words, not a lawyer reading the clause. The quote is always on the row, so you can re-file anything the rules got wrong; just don't read the category column as a considered opinion.",
  },
  {
    lead: "It only reads text.",
    body: "A scanned PDF with no text layer is rejected with a plain explanation rather than guessed at. Tested formats are pasted text, TXT, DOCX, PDFs with a text layer, and TED-style eForm contract notices.",
  },
  {
    lead: "Coverage scoring is keyword and category matching.",
    body: "It rewards evidence written in the tender's vocabulary. If your best proof point is phrased in-house jargon, it may score as a gap, which is a prompt to rewrite the evidence, not a verdict on your capability.",
  },
  {
    lead: "It is one person, one account.",
    body: "No invitations, no shared workspace, no seat management: team collaboration is a future build, not a current claim.",
  },
  {
    lead: "It does not submit anything.",
    body: "No portal upload, no e-signature, no submission tracking. It stops at the response outline.",
  },
  {
    lead: "It is not legal advice.",
    body: "Legal and commercial requirements are quoted and flagged; whether you can accept them is a question for your solicitor and your commercial lead.",
  },
];

const CHATBOT_GOOD = [
  {
    lead: "Drafting from a requirement you've already isolated.",
    body: "Once you know what the buyer is asking, an assistant is a fast first-draft machine: structure, tone, a paragraph you can edit rather than start.",
  },
  {
    lead: "Cutting to length.",
    body: "Paste your case study and ask for 750 words. Faster than you are, and it won't get precious about its own sentences.",
  },
  {
    lead: "Explaining jargon and standards.",
    body: "What WCAG 2.2 AA actually requires, what ISO 27001 certification involves, what an indemnity clause is doing in a contract: it's a patient explainer for the parts of a tender outside your specialism.",
  },
  {
    lead: "Triage.",
    body: "Summarise a 90-page document well enough to decide whether it's worth bidding at all, before you spend a day on a matrix.",
  },
  {
    lead: "Thinking out loud.",
    body: "Win themes, section structure, how to handle a weakness in your evidence, a useful sparring partner at 11pm.",
  },
  {
    lead: "One-off questions with no downstream consequence.",
    body: "\"Rewrite this sentence for a public-sector reader\" is exactly the job it's built for.",
  },
];

const CHECKLIST = [
  {
    lead: "Can you find the quotes?",
    body: "Copy three rows back into the tender and search for them. If a quote isn't there word for word, the row isn't evidence, and you won't know which other rows are like it.",
  },
  {
    lead: "Does the row count match the document?",
    body: "Count the numbered requirements in one section by hand and compare. Fewer rows than requirements is a missed mandatory; more rows than requirements is padding you'll have to weed out.",
  },
  {
    lead: "Do the locations land?",
    body: "Check that each section heading and line number points at the sentence it claims to.",
  },
  {
    lead: "Is mandatory really mandatory?",
    body: "Spot-check every row where the obligation doesn't match a must, shall, will or should in the quote.",
  },
  {
    lead: "Was anything inferred?",
    body: "Look at the deadlines and word limits. \"Within 30 days of a valid invoice\" is a payment term, not a bid deadline. A word count that appears nowhere in the tender is a guess.",
  },
  {
    lead: "Run it twice.",
    body: "Paste the same text into a fresh chat and compare the two tables. Any difference between them is a row you'd be re-checking by hand on deadline week.",
  },
];

function CompareChatGptPage() {
  const result: ParseResult = Route.useLoaderData();

  const matrixRows = useMemo<MatrixRow[]>(() => {
    if (!result) return [];
    return result.requirements.map((req) => ({
      key: req.id,
      ref: req.id,
      quote: req.quote,
      category: req.category,
      obligation: req.obligation,
      wordLimit: req.wordLimit,
      page: req.page,
      section: req.section,
      line: req.line,
      deadline: req.deadline ? (req.deadline.iso ?? req.deadline.raw) : null,
      deadlineTitle: req.deadline?.raw ?? null,
    }));
  }, [result]);

  const stats = result?.stats;

  return (
    <div className="min-h-dvh bg-paper text-ink selection:bg-brand/20">
      <SiteHeader active="compare" maxWidth="max-w-6xl" />
      <main className="mx-auto max-w-6xl px-5 pb-24 pt-10 sm:px-8">
      {/* Hero */}
      <section className="max-w-3xl">
        <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
          Comparison // general AI assistant
        </p>
        <h1 className="mt-4 text-balance text-4xl font-semibold leading-[1.05] tracking-tight text-ink sm:text-5xl">
          A chatbot can help you read a tender. It can&apos;t hand you a matrix you can audit.
        </h1>
        <p className="mt-5 text-[16px] leading-relaxed text-strong">
          TenderShred is not a smarter assistant. It is a different instrument: deterministic code that
          pulls the requirements out of a tender, quotes each one word for word, and tells you exactly
          where in the document it came from. Same document in, same matrix out. Every time.
        </p>
        <div className="mt-8 space-y-4 border-l border-ink pl-5 text-[14.5px] leading-relaxed text-body">
          <p>Both tools are useful, and they are useful for different halves of the job.</p>
          <p>
            A general AI assistant is a drafting and thinking partner. Ask it to explain a clause,
            restructure a case study, or suggest how to answer a requirement you&apos;ve already
            isolated, and it is genuinely good at that. What it does not do is produce a record: each
            answer is written fresh, and the only way to know whether a quote is really in your tender
            is to go and check.
          </p>
          <p>
            TenderShred does the checking part. Paste a tender or drop the PDF, and you get a
            compliance matrix: one row per requirement, each row carrying the tender&apos;s own words,
            a location you can navigate to, and the flags that decide whether you win or get
            disqualified. It runs no language model and makes no model calls, which is why the second
            run looks exactly like the first.
          </p>
        </div>
      </section>

      {/* What TenderShred returns */}
      <section className="mt-16 border-t border-hairline pt-10">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">
          What TenderShred returns from the demo tender
        </h2>
        <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
          The demo tender on the landing page is a short, realistic ITT: a digital case management
          platform, five sections, twenty numbered requirements. Load the sample, hit{" "}
          <strong className="font-semibold text-ink">Shred Tender</strong>, and here is what comes
          back.
        </p>
        <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.14em] text-soft">
          Sample tender: a fictional 2025 tender used for this demo, so its deadlines have passed.
        </p>

        <div className="mt-6 space-y-4 text-[14.5px] leading-relaxed text-body">
          <p>
            <strong className="font-semibold text-ink">Twenty requirements, one row each.</strong>{" "}
            Fourteen are flagged <span className="font-mono text-[12px] uppercase tracking-[0.12em] text-brand">Mandatory</span>{" "}
            (the sentences that use <em>must</em>, <em>shall</em> or <em>will</em>) and six{" "}
            <span className="font-mono text-[12px] uppercase tracking-[0.12em] text-strong">Desirable</span>{" "}
            (the ones that use <em>should</em>). Each row is filed under one of four categories:
            Technical (5), Commercial (5), Legal (6), Experience (4).
          </p>
          <p>
            <strong className="font-semibold text-ink">
              Every row quotes the tender, not a summary of it.
            </strong>{" "}
            For example:
          </p>
          <blockquote className="rounded-[2px] border border-ink bg-paper p-5">
            <p className="text-[14.5px] leading-relaxed text-ink">
              The Supplier shall provide a cloud-hosted case management system supporting at least 500
              concurrent users.
            </p>
            <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.12em] text-soft">
              REQ-001 · Technical · Mandatory · 1. Scope of Requirements · line 4
            </p>
          </blockquote>
          <p>
            Nothing is paraphrased, merged or tidied. If the tender says &ldquo;at least 500 concurrent
            users&rdquo;, so does the row.
          </p>
          <p>
            <strong className="font-semibold text-ink">
              Word limits and deadlines appear only where the tender states them.
            </strong>{" "}
            In this sample that is two word limits (500 words for the accessibility approach, 750 for
            the case study) and four dates (12 March 2025, 31 March 2025, 28 February 2025, plus the
            30-day payment term). Where a requirement states neither, the cell is empty. The tool does
            not estimate a deadline and does not invent a word count: an empty cell is information
            too.
          </p>
          <p>
            <strong className="font-semibold text-ink">
              Each row also records what made it a requirement.
            </strong>{" "}
            The trigger word (<em>shall</em>, <em>must</em>, <em>should</em>, <em>will</em>) is kept
            as metadata, so you can see why a sentence was picked up rather than taking it on faith.
          </p>
          <p>
            <strong className="font-semibold text-ink">Above the matrix, a summary you can act on:</strong>{" "}
            overall fit score (weighted ×3 for mandatory requirements), covered / partial / gap counts,
            and a risk-ranked list of the weakest mandatory requirements. From there, a one-click
            Markdown export of your response outline.
          </p>
        </div>

        <div className="mt-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h3 className="text-lg font-semibold tracking-tight text-ink">
                The demo tender, parsed live
              </h3>
              <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.16em] text-soft">
                {stats
                  ? `${stats.requirements} requirements · ${stats.sentencesScanned} sentences scanned`
                  : "Parsing the demo tender…"}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-soft">
              <span className="rounded-[2px] border border-ink px-2 py-1">
                Mandatory <span className="text-brand">{stats?.byObligation.Mandatory ?? 14}</span>
              </span>
              <span className="rounded-[2px] border border-ink px-2 py-1">
                Desirable <span className="text-strong">{stats?.byObligation.Desirable ?? 6}</span>
              </span>
              <span className="rounded-[2px] border border-ink px-2 py-1">
                Technical <span className="text-info">{stats?.byCategory.Technical ?? 5}</span>
              </span>
              <span className="rounded-[2px] border border-ink px-2 py-1">
                Commercial <span className="text-warn">{stats?.byCategory.Commercial ?? 5}</span>
              </span>
              <span className="rounded-[2px] border border-ink px-2 py-1">
                Legal <span className="text-legal">{stats?.byCategory.Legal ?? 6}</span>
              </span>
              <span className="rounded-[2px] border border-ink px-2 py-1">
                Experience <span className="text-ok">{stats?.byCategory.Experience ?? 4}</span>
              </span>
            </div>
          </div>

          <div className="mt-4">
            <MatrixTable
              rows={matrixRows}
              empty="Parsing the demo tender: the matrix appears in a moment."
            />
          </div>
          <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
            Parsed by the same engine as the live demo · no language model · run it again and the rows
            are identical
          </p>
        </div>
      </section>

      {/* Try the comparison */}
      <section className="mt-16 border-t border-hairline pt-10">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">
          Try the comparison yourself
        </h2>
        <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
          Don&apos;t take our word for how a general assistant performs on a tender. Paste the prompt
          below into ChatGPT (or any general assistant) along with the demo tender text, then run
          TenderShred&apos;s demo on the same text and put the two side by side. The demo needs no
          account.
        </p>

        <PromptBlock />

        <h3 className="mt-10 font-mono text-[12px] uppercase tracking-[0.24em] text-strong">
          Checklist: what to look for in the reply
        </h3>
        <ul className="mt-4 grid gap-3 md:grid-cols-2">
          {CHECKLIST.map((item) => (
            <li
              key={item.lead}
              className="rounded-[2px] border border-ink bg-paper p-4 text-[13.5px] leading-relaxed text-body"
            >
              <span className="font-semibold text-ink">{item.lead}</span> {item.body}
            </li>
          ))}
        </ul>

        <p className="mt-6 max-w-3xl text-[14.5px] leading-relaxed text-body">
          However it comes out, that is the honest answer to &ldquo;could I just use a chatbot for
          this?&rdquo;, and you&apos;ll have it from your own document rather than from a comparison
          page.
        </p>
      </section>

      {/* Six properties */}
      <section className="mt-16 border-t border-hairline pt-10">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">
          The six properties that decide whether a matrix is usable
        </h2>
        <div className="mt-6 overflow-x-auto rounded-[2px] border border-ink bg-paper">
          <table className="w-full min-w-[860px] border-collapse text-left">
            <thead>
              <tr className="border-b border-ink font-mono text-[10px] uppercase tracking-[0.16em] text-soft">
                <th scope="col" className="px-4 py-3 font-normal">
                  Property
                </th>
                <th scope="col" className="px-4 py-3 font-normal">
                  What TenderShred returns
                </th>
                <th scope="col" className="px-4 py-3 font-normal">
                  Why it matters in a bid
                </th>
              </tr>
            </thead>
            <tbody>
              {PROPERTIES.map((row) => (
                <tr
                  key={row.property}
                  className="border-b border-hairline align-top last:border-0"
                >
                  <th
                    scope="row"
                    className="whitespace-nowrap px-4 py-3 font-mono text-[11px] uppercase tracking-[0.12em] text-ink"
                  >
                    {row.property}
                  </th>
                  <td className="px-4 py-3 text-[13.5px] leading-relaxed text-strong">
                    {row.returns}
                  </td>
                  <td className="px-4 py-3 text-[13.5px] leading-relaxed text-body">{row.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* What it does not do */}
      <section className="mt-16 border-t border-hairline pt-10">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">
          What TenderShred does not do
        </h2>
        <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.16em] text-soft">
          Worth knowing before you pay for it
        </p>
        <ul className="mt-5 grid gap-3 md:grid-cols-2">
          {NOT_DOES.map((item) => (
            <li
              key={item.lead}
              className="rounded-[2px] border border-ink bg-paper p-4 text-[13.5px] leading-relaxed text-body"
            >
              <span className="font-semibold text-ink">{item.lead}</span> {item.body}
            </li>
          ))}
        </ul>
      </section>

      {/* What a chatbot is good at */}
      <section className="mt-16 border-t border-hairline pt-10">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">What a chatbot is good at</h2>
        <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
          This page would be dishonest if it pretended otherwise. A general AI assistant is genuinely
          useful on a bid, just not as a system of record.
        </p>
        <ul className="mt-5 grid gap-3 md:grid-cols-2">
          {CHATBOT_GOOD.map((item) => (
            <li
              key={item.lead}
              className="rounded-[2px] border border-ink bg-paper p-4 text-[13.5px] leading-relaxed text-body"
            >
              <span className="font-semibold text-ink">{item.lead}</span> {item.body}
            </li>
          ))}
        </ul>
        <p className="mt-6 max-w-3xl text-[14.5px] leading-relaxed text-body">
          The distinction is simple. Use an assistant to <em>produce</em> text, where a wrong sentence
          is something you&apos;d catch by reading. Use TenderShred to <em>account</em> for
          requirements, where a missing row is something you&apos;d only catch by losing.
        </p>
      </section>

      {/* Closing */}
      <section className="mt-16 border-t border-hairline pt-10">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">Run the comparison</h2>
        <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
          Run the prompt above. Run the demo on the same tender. Compare the two tables row by row and
          judge for yourself; the checklist tells you what to look for.
        </p>
        <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
          Then, if you want the matrix as a permanent record:{" "}
          <strong className="font-mono text-ink">$49</strong> buys one tender credit with no
          recurring charge,{" "}
          <strong className="font-mono text-ink">$199 a month</strong> is Solo with up to{" "}
          <strong className="font-mono text-ink">5 active tenders</strong>, and{" "}
          <strong className="font-mono text-ink">$499 a month</strong> runs the full pipeline
          for up to{" "}
          <strong className="font-mono text-ink">15 active tenders</strong>, one person per
          account. The demo needs no account and no email address.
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
            See the plans
          </Link>
          <Link
            to="/compare/excel"
            className="btn btn-secondary btn-md"
          >
            Compared with a spreadsheet
          </Link>
        </div>
      </section>
      </main>
      <SiteFooter maxWidth="max-w-6xl" />
    </div>
  );
}

function PromptBlock() {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(PROMPT);
      } else {
        throw new Error("no clipboard");
      }
    } catch {
      // Fallback for browsers that refuse the async clipboard API.
      const area = document.createElement("textarea");
      area.value = PROMPT;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
      } catch {
        // Nothing more we can do; the text is selectable in the block below.
      }
      document.body.removeChild(area);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="mt-6 rounded-[2px] border border-ink bg-paper">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink px-4 py-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-soft">
          Boxed prompt · paste into a general assistant
        </span>
        <button
          type="button"
          onClick={() => void copy()}
          className="btn btn-tint btn-sm"
        >
          {copied ? "Copied" : "Copy prompt"}
        </button>
      </div>
      <pre className="overflow-x-auto px-4 py-4 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-strong">
        {PROMPT}
      </pre>
    </div>
  );
}
