import { createFileRoute } from "@tanstack/react-router";

import { ComparePage } from "~/components/compare-shared";
import type { ComparePageContent } from "~/components/compare-shared";
import { comparisonBySlug } from "~/lib/comparisons";
import { getKaruLiftExample } from "~/lib/examples/karu-lift";
import { breadcrumbJsonLd, seoHead } from "~/lib/seo";

const META = comparisonBySlug("responsive");

export const Route = createFileRoute("/compare/responsive")({
  head: () =>
    seoHead({
      path: META.path,
      title: META.seoTitle,
      description: META.metaDescription,
      og: true,
      jsonLd: [breadcrumbJsonLd(META.path, META.seoTitle)],
    }),
  loader: async () => await getKaruLiftExample(),
  component: CompareResponsivePage,
});

const CONTENT: ComparePageContent = {
  eyebrow: "Comparison // Responsive",
  h1: "Responsive runs a response process. It won't prove where each requirement came from.",
  lede: "Responsive (formerly RFPIO) is a strategic response management platform: unlimited response projects, an AI and automation studio, unlimited content and collaboration, access controls and connectors. TenderShred is not a response process. It is the first step of one, done deterministically: each requirement it finds pulled out of the tender with its verbatim quote, its section, line and page, and the dealbreakers flagged before you write a word.",
  paragraphs: [
    'Responsive\'s pricing page (responsive.io/pricing, read 21 December 2026) lists three editions. Emerging Edition is "Starting from $10,000"; Growth and Enterprise are "Contact sales". The FAQ is explicit that "the platform fee is an annual subscription" and that every edition includes "centralized content management, collaboration workflows, AI-powered response support, standard integrations". The page carries customer quotes from Microsoft and Payscale.',
    "TenderShred's whole price list is free for the demo, $49 once for one tender, $199 a month for up to 5 active tenders and $499 a month for up to 15 active tenders, USD, with no sales call in between. What it does not have is what Responsive is built for: a shared library, a team, a response workflow. Where the two meet is the moment the tender arrives, and there the difference is the record: TenderShred quotes the tender rather than generating an answer.",
  ],
  tableHeading: "A response platform for teams, next to a matrix for one tender.",
  vendorColumnHeading: "Responsive (as stated on responsive.io/pricing, 21 Dec 2026)",
  rows: [
    {
      aspect: "What it is",
      vendor:
        'Response platform: "Unlimited Response Projects", "AI & automation studio", "Unlimited content & collaboration"',
      tendershred: "Deterministic compliance matrix from a tender's text",
    },
    {
      aspect: "Price on its pricing page",
      vendor:
        'Emerging Edition "Starting from $10,000"; Growth and Enterprise "Contact sales"; platform fee is an annual subscription',
      tendershred: "$49 one-time (one tender) · $199/month (up to 5 active tenders) · $499/month (up to 15 active tenders), USD",
    },
    {
      aspect: "Who it is for",
      vendor:
        'Organisations "collaborating across multiple teams", up to "multi-team response operations" (Enterprise)',
      tendershred: "One bid manager or freelance bid writer per account",
    },
    {
      aspect: "How answers are produced",
      vendor:
        '"AI-powered response support" in every edition; "Flexible custom AI" on Enterprise',
      tendershred: "No model, no model calls; requirements are extracted and quoted, not answered",
    },
    {
      aspect: "Where a quote comes from",
      vendor: "Your content library and AI-assisted answers",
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
      aspect: "Seats and access",
      vendor:
        '"Unlimited content & collaboration"; "Advanced access controls" (Growth); "Enterprise security & controls" (Enterprise)',
      tendershred: "One seat per account; no invitations, no shared workspace, no SSO",
    },
    {
      aspect: "Integrations",
      vendor:
        '"Integrations & access control" (Emerging); "Advanced integrations" (Growth); "Premium connectors" (Enterprise)',
      tendershred: "No third-party integrations",
    },
    {
      aspect: "Adjacent tools on the page",
      vendor: 'Growth adds "LookUp & eSignature"; "Intake Request"',
      tendershred: "No e-signature, no intake, no submission",
    },
  ],
  sourceLine:
    "Vendor details read from responsive.io/pricing on 21 December 2026. Prices change; check Responsive's page before you buy.",
  rightHeading: "Where Responsive is the right answer",
  rightLede:
    "Responsive is built for a response function, not a single bid. If any of these is true, it is the tool for the job.",
  rightCards: [
    {
      lead: "You run responses as a team.",
      body: "Unlimited collaboration and access controls are the point of the product; TenderShred is deliberately one person, one account.",
    },
    {
      lead: "You need an intake and workflow layer.",
      body: "Growth Edition adds Intake Request and LookUp & eSignature, parts of the process TenderShred does not touch.",
    },
    {
      lead: "You have a content library and want AI-assisted answers from it.",
      body: '"AI-powered response support" is in every edition. TenderShred writes nothing.',
    },
    {
      lead: "You need enterprise governance or custom AI.",
      body: 'Enterprise Edition lists "Enterprise security & controls" and "Flexible custom AI"; TenderShred makes no such claim.',
    },
  ],
  fitsHeading: "Where TenderShred fits",
  fitsLede: "The cases where a response platform is more than the job in front of you.",
  fitsCards: [
    {
      lead: "You have the document and need the matrix.",
      body: "Paste the tender or drop the PDF (the demo needs no account) and the rows come back with verbatim quotes and a location on each.",
    },
    {
      lead: "You have to defend a row.",
      body: "Every row carries the tender's own words, the section, the line and the PDF page; two SHA-256 fingerprints let anyone check the matrix against the document.",
    },
    {
      lead: "You need the dealbreakers first.",
      body: "The dealbreaker flag names its reason, the trigger phrases are highlighted in the quote, and the Bid / No-Bid Gatekeeper groups them by kind.",
    },
    {
      lead: "You need your own compliance facts checked against the requirement.",
      body: "The 28-fact profile carries reference, issue and expiry and returns Met / Expiring soon / Expired / Not met / Needs answer, with expiry alerts on the dashboard.",
    },
    {
      lead: "You want a published price, not a sales call.",
      body: "$49 for one tender; $199 a month for up to 5 active tenders; $499 a month for up to 15 active tenders, USD.",
    },
  ],
  crossLinks: ["/compare/loopio", "/compare/chatgpt"],
};

function CompareResponsivePage() {
  const example = Route.useLoaderData();
  return <ComparePage content={CONTENT} example={example} path={META.path} />;
}
