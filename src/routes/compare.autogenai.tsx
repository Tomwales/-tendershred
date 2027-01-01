import { createFileRoute } from "@tanstack/react-router";

import { ComparePage } from "~/components/compare-shared";
import type { ComparePageContent } from "~/components/compare-shared";
import { comparisonBySlug } from "~/lib/comparisons";
import { getKaruLiftExample } from "~/lib/examples/karu-lift";
import { breadcrumbJsonLd, seoHead } from "~/lib/seo";

const META = comparisonBySlug("autogenai");

export const Route = createFileRoute("/compare/autogenai")({
  head: () =>
    seoHead({
      path: META.path,
      title: META.seoTitle,
      description: META.metaDescription,
      og: true,
      jsonLd: [breadcrumbJsonLd(META.path, META.seoTitle)],
    }),
  loader: async () => await getKaruLiftExample(),
  component: CompareAutogenAiPage,
});

const CONTENT: ComparePageContent = {
  eyebrow: "Comparison // AutogenAI",
  h1: "AutogenAI writes the bid. TenderShred shows you what the bid has to answer.",
  lede: "AutogenAI is a generative-AI proposal and grant writing platform: its modules are Qualify and Extract, Manage, Write, Research, Review and Integrations, plus a separate Grant Writer edition. TenderShred does not write. It reads the tender and returns the requirement matrix (every row a verbatim quote, a section, a line, a PDF page, the obligation, the word limit, the deadline, the dealbreaker flag) from deterministic code with no language model in the loop. One produces the answer; the other accounts for the question.",
  paragraphs: [
    'AutogenAI\'s homepage (autogenai.com, read 21 December 2026) leads with "Write More Winning Proposals" and "Harness the power of augmented intelligence to write high-quality, winning proposals and grants faster than ever". Its navigation names six platform areas (Platform Overview, Qualify and Extract, Manage, Write, Research, Review) plus Integrations, a Grant Writer edition and an Industries menu. There is no pricing page to read: autogenai.com/pricing returns 404 today, and every call to action is "Book a Demo". The homepage carries a customer story from Serco.',
    "That is an AI writing stack, and it is honest about being one. TenderShred is not a writing tool and does not pretend to be: it makes no model calls, writes no prose, and cannot produce a sentence that is not already in the tender. What it can do is prove, row by row, what the tender asked, with the exact words, the exact location, and two SHA-256 fingerprints so anyone can re-run the same document and compare.",
  ],
  tableHeading: "A generative-AI writing stack, next to a deterministic requirement matrix.",
  vendorColumnHeading: "AutogenAI (as stated on autogenai.com, 21 Dec 2026)",
  rows: [
    {
      aspect: "What it is",
      vendor:
        "AI proposal and grant writing platform: Qualify and Extract, Manage, Write, Research, Review, Integrations",
      tendershred: "Deterministic compliance matrix from a tender's text",
    },
    {
      aspect: "Price on its site",
      vendor: 'None published: autogenai.com/pricing returns 404; every route is "Book a Demo"',
      tendershred: "$49 one-time (one tender) · $199/month (up to 5 active tenders) · $499/month (up to 15 active tenders), USD, published",
    },
    {
      aspect: "What it produces",
      vendor: 'Drafted proposal and grant prose ("Write More Winning Proposals")',
      tendershred: "Extracted requirements with verbatim quotes; no prose",
    },
    {
      aspect: "How it works",
      vendor: '"Augmented intelligence": generative AI across the writing process',
      tendershred: "No language model, no model calls; same text in, same matrix out",
    },
    {
      aspect: "Where a quote comes from",
      vendor: "Generated or researched text",
      tendershred:
        "The tender's own sentence, character for character, with section, line and PDF page",
    },
    {
      aspect: "Proving the output matches the document",
      vendor: "No statement of determinism or fingerprinting on its homepage",
      tendershred:
        "Two SHA-256 fingerprints (source text and matrix) printed on the project view and in every export",
    },
    {
      aspect: "Closest module",
      vendor: '"Qualify and Extract"',
      tendershred: "Requirement extraction, obligation, word limit, deadline, dealbreakers",
    },
    {
      aspect: "Seats and collaboration",
      vendor: "Not stated on the homepage",
      tendershred: "One seat per account; no invitations, no shared workspace, no SSO",
    },
    {
      aspect: "Security and certifications",
      vendor: "Not stated on the homepage",
      tendershred: "No security certification claimed",
    },
  ],
  sourceLine:
    "Vendor details read from autogenai.com on 21 December 2026; autogenai.com/pricing returned 404 that day. Features change; check AutogenAI's site before you buy.",
  rightHeading: "Where AutogenAI is the right answer",
  rightLede:
    "If you need words on the page, that is a different job from the one TenderShred does, and AutogenAI is built for it.",
  rightCards: [
    {
      lead: "You want a first draft written from your material.",
      body: "That is the product: Write, Research and Review modules for proposal and grant prose. TenderShred writes nothing.",
    },
    {
      lead: "You bid for grants as well as contracts.",
      body: "AutogenAI has a separate Grant Writer edition. TenderShred reads tender and RFP documents only.",
    },
    {
      lead: "You want one AI stack across qualification, writing and review.",
      body: "Six named modules cover the process. TenderShred covers the matrix and stops.",
    },
    {
      lead: "Your organisation has a bid team and a demo-led procurement.",
      body: 'AutogenAI sells through "Book a Demo" and publishes no price. TenderShred has no sales call and a published price.',
    },
  ],
  fitsHeading: "Where TenderShred fits",
  fitsLede: "The cases where the matrix is the missing piece, whether or not you write the bid with AI.",
  fitsCards: [
    {
      lead: "You need to know exactly what the tender asks before anyone drafts.",
      body: "Each extracted requirement, quoted word for word, with section, line and PDF page. Then hand the matrix to whatever writes the response.",
    },
    {
      lead: "You need a record you can defend.",
      body: "Two SHA-256 fingerprints and no model in the loop: the same tender text produces the same matrix, and a reviewer can check any row against the document.",
    },
    {
      lead: "You need the disqualifiers flagged first.",
      body: "The dealbreaker flag names its reason, the trigger phrases are highlighted in the quote, and the Bid / No-Bid Gatekeeper groups them by kind.",
    },
    {
      lead: "You need to check your own compliance facts against the requirement.",
      body: "The 28-fact profile carries reference, issue and expiry and returns Met / Expiring soon / Expired / Not met / Needs answer, with expiry alerts.",
    },
    {
      lead: "You need a knowable price today.",
      body: "$49 for one tender; $199 a month for up to 5 active tenders; $499 a month for up to 15 active tenders, USD.",
    },
  ],
  crossLinks: ["/compare/chatgpt", "/compare/excel"],
};

function CompareAutogenAiPage() {
  const example = Route.useLoaderData();
  return <ComparePage content={CONTENT} example={example} path={META.path} />;
}
