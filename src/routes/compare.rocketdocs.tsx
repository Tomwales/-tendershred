import { createFileRoute } from "@tanstack/react-router";

import { ComparePage } from "~/components/compare-shared";
import type { ComparePageContent } from "~/components/compare-shared";
import { comparisonBySlug } from "~/lib/comparisons";
import { getKaruLiftExample } from "~/lib/examples/karu-lift";
import { breadcrumbJsonLd, seoHead } from "~/lib/seo";

const META = comparisonBySlug("rocketdocs");

export const Route = createFileRoute("/compare/rocketdocs")({
  head: () =>
    seoHead({
      path: META.path,
      title: META.seoTitle,
      description: META.metaDescription,
      og: true,
      jsonLd: [breadcrumbJsonLd(META.path, META.seoTitle)],
    }),
  loader: async () => await getKaruLiftExample(),
  component: CompareRocketDocsPage,
});

const CONTENT: ComparePageContent = {
  eyebrow: "Comparison // RocketDocs",
  h1: "RocketDocs keeps a regulated team's answers in one library. It doesn't start from the tender's own words.",
  lede: 'RocketDocs is an RFP response platform for regulated industries: a knowledge base of approved answers, a private AI called Astro, a Word and Excel add-in called LaunchPad, SSO and SCIM, SOC 2 Type II and ISO 27001. Its pricing page is unusually candid: "Plans starting at $18,500/year", "not a per-seat trap". TenderShred is a different instrument at a different price: it reads the tender, extracts every requirement with its verbatim quote, section, line and page, flags the dealbreakers, and checks them against a 28-fact compliance profile: no AI, no library, one person per account.',
  paragraphs: [
    'RocketDocs\' pricing page (rocketdocs.com/pricing, read 21 December 2026) is one of the few in this category that explains its own pricing: three tiers (Starter, Pro, Enterprise), all "Request a Quote", scaled by active team size, with add-on modules (RapidDocs, RocketVault) and custom configurations. Starter is "Typically 5 to 10 Core Users, unlimited SMEs" and lists SSO and SCIM, Microsoft 365 and Salesforce integrations, an immutable audit trail and SOC 2 Type II / ISO 27001 documentation. The company says it was founded in 1994 and rates 4.2/5 on G2.',
    "That is a platform for a response team that already has answers to reuse. TenderShred assumes the opposite starting point: you have a tender and nothing else. It does not draft answers, does not hold a shared library and does not claim a certification. What it returns is a record: each requirement quoted word for word, located by section, line and page, with two SHA-256 fingerprints so the matrix can be checked against the document.",
  ],
  tableHeading: "A response platform for regulated teams, next to a matrix for one tender.",
  vendorColumnHeading: "RocketDocs (as stated on rocketdocs.com/pricing, 21 Dec 2026)",
  rows: [
    {
      aspect: "What it is",
      vendor:
        "RFP response platform for regulated industries: KnowledgeBase, Astro private AI, LaunchPad Word/Excel add-in",
      tendershred: "Deterministic compliance matrix from a tender's text",
    },
    {
      aspect: "Price on its pricing page",
      vendor:
        '"Plans starting at $18,500/year"; Starter, Pro and Enterprise all "Request a Quote"; priced on active team size, add-on modules and custom configurations',
      tendershred: "$49 one-time (one tender) · $199/month (up to 5 active tenders) · $499/month (up to 15 active tenders), USD, published",
    },
    {
      aspect: "Who it is for",
      vendor:
        'Teams of "Typically 5 to 10 Core Users, unlimited SMEs" (Starter) up to 30+ core users (Enterprise)',
      tendershred: "One bid manager or freelance bid writer per account",
    },
    {
      aspect: "How answers are produced",
      vendor: "Private AI (Astro) and a curated knowledge base",
      tendershred: "No model, no model calls; requirements are extracted and quoted, not answered",
    },
    {
      aspect: "Where a quote comes from",
      vendor: "Your knowledge base entry",
      tendershred:
        "The tender's own sentence, character for character, with section, line and PDF page",
    },
    {
      aspect: "Audit trail",
      vendor: '"Immutable audit trail across every action"',
      tendershred:
        "Two SHA-256 fingerprints (source text and matrix) printed on the project view and in every export",
    },
    {
      aspect: "Seats and access",
      vendor: "SSO and SCIM through major identity providers; unlimited SMEs",
      tendershred: "One seat per account; no invitations, no shared workspace, no SSO",
    },
    {
      aspect: "Security",
      vendor:
        '"SOC 2 Type II and ISO 27001 certified" (their claim); supporting documentation listed in every tier',
      tendershred: "No security certification claimed",
    },
    {
      aspect: "Integrations",
      vendor: "Microsoft 365 (Word, Excel, Teams, SharePoint, OneDrive); Salesforce bidirectional; Open API",
      tendershred: "No third-party integrations",
    },
    {
      aspect: "Track record",
      vendor: '"Trusted since 1994"; "4.2/5 on G2" (their claims)',
      tendershred: "No customers yet: the product is new",
    },
  ],
  sourceLine:
    "Vendor details read from rocketdocs.com/pricing on 21 December 2026. Prices change; check RocketDocs' page before you buy.",
  rightHeading: "Where RocketDocs is the right answer",
  rightLede:
    "RocketDocs is built for a response team in a regulated industry. If any of these is true, it is the tool for the job.",
  rightCards: [
    {
      lead: "You answer RFPs, DDQs and security questionnaires as a team.",
      body: "KnowledgeBase, approval gates and unlimited SMEs are built for that; TenderShred has one seat and no shared library.",
    },
    {
      lead: "You need SSO, SCIM and a certified security posture.",
      body: "RocketDocs states SOC 2 Type II and ISO 27001 certification and SSO/SCIM in every tier. TenderShred makes no certification claim and has no SSO.",
    },
    {
      lead: "Your team works in Word, Excel, Teams and SharePoint.",
      body: "LaunchPad and the Microsoft 365 integrations exist for that; TenderShred exports files but has no add-in.",
    },
    {
      lead: "You have a library of approved answers and want private AI to surface them.",
      body: "Astro is the feature; TenderShred does not generate answers at all.",
    },
    {
      lead: "Your budget is an enterprise platform.",
      body: '"Plans starting at $18,500/year" is the entry point RocketDocs publishes. TenderShred is $49 for one tender, $199 a month for 5 active tenders and $499 a month for 15.',
    },
  ],
  fitsHeading: "Where TenderShred fits",
  fitsLede: "The cases where an enterprise response platform is more than the job in front of you.",
  fitsCards: [
    {
      lead: "You have the document and need the matrix.",
      body: "No library to build first: paste the tender or drop the PDF and the rows come back with verbatim quotes and a location on each.",
    },
    {
      lead: "You have to defend a row.",
      body: "Every row carries the tender's own words, the section, the line and the PDF page; two SHA-256 fingerprints let anyone check the matrix against the document.",
    },
    {
      lead: "You need the dealbreakers before the kick-off meeting.",
      body: "The dealbreaker flag names its reason, the trigger phrases are highlighted in the quote, and the Bid / No-Bid Gatekeeper groups them by kind.",
    },
    {
      lead: "You need your own compliance facts checked against the requirement.",
      body: "The 28-fact profile carries reference, issue and expiry and returns Met / Expiring soon / Expired / Not met / Needs answer, with expiry alerts on the dashboard.",
    },
    {
      lead: "You are one person and the price has to be published.",
      body: "$49 for one tender; $199 a month for up to 5 active tenders; $499 a month for up to 15 active tenders, USD.",
    },
  ],
  crossLinks: ["/compare/loopio", "/compare/responsive"],
};

function CompareRocketDocsPage() {
  const example = Route.useLoaderData();
  return <ComparePage content={CONTENT} example={example} path={META.path} />;
}
