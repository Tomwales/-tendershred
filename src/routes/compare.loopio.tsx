import { createFileRoute } from "@tanstack/react-router";

import { ComparePage } from "~/components/compare-shared";
import type { ComparePageContent } from "~/components/compare-shared";
import { comparisonBySlug } from "~/lib/comparisons";
import { getKaruLiftExample } from "~/lib/examples/karu-lift";
import { breadcrumbJsonLd, seoHead } from "~/lib/seo";

const META = comparisonBySlug("loopio");

export const Route = createFileRoute("/compare/loopio")({
  head: () =>
    seoHead({
      path: META.path,
      title: META.seoTitle,
      description: META.metaDescription,
      og: true,
      jsonLd: [breadcrumbJsonLd(META.path, META.seoTitle)],
    }),
  loader: async () => await getKaruLiftExample(),
  component: CompareLoopioPage,
});

const CONTENT: ComparePageContent = {
  eyebrow: "Comparison // Loopio",
  h1: "Loopio helps a team answer an RFP. It won't hand you a matrix you can audit.",
  lede: "Loopio and TenderShred both sit between a tender and your response, from opposite ends. Loopio is a response platform: a shared content library, generative AI and multi-step reviews for a team answering RFPs, RFIs and security questionnaires. TenderShred is a single instrument that reads the tender and returns the requirements, quoted word for word, with the page and line each came from. Different jobs, and worth knowing which one you are buying.",
  paragraphs: [
    'Loopio is the established name in RFP response software, and the page it publishes is built for teams: a library of approved answers, generative AI in every tier, a multi-language library and multi-step reviews on Enhanced, separate business units and a custom number of seats on Enterprise. Its pricing page (loopio.com/pricing, read 21 December 2026) publishes no price: Foundations is "Let\'s Talk", Enhanced and Enterprise are "Request Pricing". Its FAQ says the Foundations tier "includes 10 seats".',
    "TenderShred does one part of that job and stops: it turns the tender document into a compliance matrix (one row per requirement, the tender's own sentence, a location you can navigate to, the flags that decide whether you are disqualified) and checks each row against a 28-fact compliance profile. It runs no language model, writes no answers, and is one person per account: free to try in the demo, $49 once for one tender, $199 a month for 5 active tenders or $499 a month for 15.",
  ],
  tableHeading: "A response platform for a team, next to a matrix for one tender.",
  vendorColumnHeading: "Loopio (as stated on loopio.com/pricing, 21 Dec 2026)",
  rows: [
    {
      aspect: "What it is",
      vendor: "RFP response platform: content library, generative AI, collaboration",
      tendershred: "Deterministic compliance matrix from a tender's text",
    },
    {
      aspect: "Price on its pricing page",
      vendor:
        'None published: "Let\'s Talk" (Foundations), "Request Pricing" (Enhanced, Enterprise), custom quote',
      tendershred: "$49 one-time (one tender) · $199/month (up to 5 active tenders) · $499/month (up to 15 active tenders), USD",
    },
    {
      aspect: "Who it is for",
      vendor:
        '"Smaller or sales-led proposal teams" up to "global companies with multiple teams"',
      tendershred: "One bid manager or freelance bid writer per account",
    },
    {
      aspect: "How answers are produced",
      vendor: "Generative AI, from the plan's entry tier; library content",
      tendershred:
        "No model, no model calls; it extracts requirements and quotes them, it does not write answers",
    },
    {
      aspect: "Where a quote comes from",
      vendor: "The library entry your team approved",
      tendershred:
        "The tender's own sentence, character for character, with section, line and PDF page",
    },
    {
      aspect: "Proving the output matches the document",
      vendor: "No statement of determinism or fingerprinting on its pricing page",
      tendershred:
        "Two SHA-256 fingerprints (source text and matrix) printed on the project view and in every export",
    },
    {
      aspect: "Seats",
      vendor: 'Foundations FAQ: "includes 10 seats"; Enterprise: "Custom number of seats"',
      tendershred: "One seat per account; no invitations, no shared workspace, no SSO",
    },
    {
      aspect: "Multi-language",
      vendor:
        'Multi-Language Library (Enhanced); Project Translations add-on, "more than a dozen languages"',
      tendershred: "English-language tender text only",
    },
    {
      aspect: "Security",
      vendor:
        '"Security & Compliance" page linked from the site navigation; no certification named on the pricing page',
      tendershred: "Not claimed",
    },
    {
      aspect: "Integrations",
      vendor: 'Industry Integrations add-on: "Copilot, ChatGPT, and more"',
      tendershred: "No third-party integrations",
    },
  ],
  sourceLine:
    "Vendor details read from loopio.com/pricing on 21 December 2026. Prices change; check Loopio's page before you buy.",
  rightHeading: "Where Loopio is the right answer",
  rightLede:
    "If any of these describes you, Loopio is the tool in the right slot, and TenderShred is not a substitute for it.",
  rightCards: [
    {
      lead: "You answer RFPs at volume, as a team.",
      body: "A library of approved answers, generative AI and multi-step reviews exist because several people touch every response. TenderShred has one seat and no library to share.",
    },
    {
      lead: "You also answer security questionnaires and DDQs.",
      body: "Loopio's FAQ names RFIs, RFPs, security questionnaires and due diligence questionnaires. TenderShred reads tender and RFP documents only.",
    },
    {
      lead: "You need a multi-language library or translations.",
      body: "Both are Loopio features (Enhanced tier, Project Translations add-on). TenderShred reads English text.",
    },
    {
      lead: "You need a formal security review and enterprise controls.",
      body: "Loopio links a Security & Compliance page and sells separate business units and sandboxes on Enterprise. TenderShred makes no security-certification claim.",
    },
  ],
  fitsHeading: "Where TenderShred fits",
  fitsLede: "The cases where a response platform is more than the job in front of you.",
  fitsCards: [
    {
      lead: "You have the document and need the matrix.",
      body: "No library to build, no team to onboard: paste the tender or drop the PDF and the rows come back with verbatim quotes and a location on each.",
    },
    {
      lead: "You have to defend a row.",
      body: "Every row carries the tender's own words, the section, the line and the PDF page, and two SHA-256 fingerprints let anyone check the matrix against the document.",
    },
    {
      lead: "You need to know what disqualifies you before you write anything.",
      body: "The dealbreaker flag names its reason, the trigger phrases are highlighted in the quote, and the Bid / No-Bid Gatekeeper groups them by kind.",
    },
    {
      lead: "You need to check your company's own facts against the requirement.",
      body: "The 28-fact compliance profile carries reference, issue and expiry and returns Met / Expiring soon / Expired / Not met / Needs answer on the matrix, with expiry alerts.",
    },
    {
      lead: "You are one person and the price has to be knowable before a sales call.",
      body: "$49 for one tender, $199 a month for up to 5 active tenders, $499 a month for up to 15, published in USD.",
    },
  ],
  crossLinks: ["/compare/excel", "/compare/chatgpt"],
};

function CompareLoopioPage() {
  const example = Route.useLoaderData();
  return <ComparePage content={CONTENT} example={example} path={META.path} />;
}
