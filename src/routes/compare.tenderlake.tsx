import { createFileRoute } from "@tanstack/react-router";

import { ComparePage } from "~/components/compare-shared";
import type { ComparePageContent } from "~/components/compare-shared";
import { comparisonBySlug } from "~/lib/comparisons";
import { getKaruLiftExample } from "~/lib/examples/karu-lift";
import { breadcrumbJsonLd, seoHead } from "~/lib/seo";

const META = comparisonBySlug("tenderlake");

export const Route = createFileRoute("/compare/tenderlake")({
  head: () =>
    seoHead({
      path: META.path,
      title: META.seoTitle,
      description: META.metaDescription,
      og: true,
      jsonLd: [breadcrumbJsonLd(META.path, META.seoTitle)],
    }),
  loader: async () => await getKaruLiftExample(),
  component: CompareTenderlakePage,
});

const CONTENT: ComparePageContent = {
  eyebrow: "Comparison // Tenderlake",
  h1: "Tenderlake finds the tender. TenderShred turns it into a matrix.",
  lede: "Tenderlake is tender discovery: daily alerts, AI searches, demand signals, award data and competitor tracking across UK and EU notices, priced from £325 a month paid annually. TenderShred is the step after the alert: it reads the tender you found and returns each requirement with its verbatim quote, section, line and page, the dealbreakers flagged, and your own compliance facts checked against it. They are neighbours in the same workflow, not rivals, and this page says which one to buy when you can only buy one.",
  paragraphs: [
    "Tenderlake's pricing page (tenderlake.com/pricing, read 21 December 2026) lists two Tenderlake Monitor plans. UK+IE is £396/mo on the monthly plan or £325/mo paid annually, with 2 Primary/Admin and 5 Pro user licences. Europe/UK/Int+ is £596/mo monthly or £546/mo paid annually, with 2 Primary/Admin and 7 Pro licences. Both include daily email alerts, AI Searches without keywords or CPV codes, Advanced Demand Signals, Slack and Teams distribution, competitor tracking and API access; the larger plan adds UK/EU/Norway/Switzerland and World Bank coverage and reads non-English European notices in English. A 7-day free trial needs no card. Tenderlake Analyst is priced separately on credits.",
    "TenderShred does not discover anything: it has no tender database, no alerts and no coverage map. What it does is read the document Tenderlake (or any portal) delivered (pasted text, PDF, DOCX or TXT) and return the compliance matrix: each extracted requirement quoted word for word, located by section, line and page, the dealbreakers named, the writing effort estimated, and your 28-fact compliance profile checked against each row. No language model, no model calls: free to try in the demo, $49 once for one tender, $199 a month for 5 active tenders or $499 a month for 15.",
  ],
  tableHeading: "Discovery, next to the matrix that follows it.",
  vendorColumnHeading: "Tenderlake (as stated on tenderlake.com/pricing, 21 Dec 2026)",
  rows: [
    {
      aspect: "What it is",
      vendor: "Tender discovery and alerting for UK and EU public procurement",
      tendershred: "Deterministic compliance matrix from a tender's text",
    },
    {
      aspect: "Price on its pricing page",
      vendor:
        "UK+IE: £396/mo monthly, £325/mo paid annually (2 Primary/Admin + 5 Pro licences) · Europe/UK/Int+: £596/mo monthly, £546/mo paid annually (2 Primary/Admin + 7 Pro) · 7-day free trial, no card",
      tendershred: "$49 one-time (one tender) · $199/month (up to 5 active tenders) · $499/month (up to 15 active tenders), USD",
    },
    {
      aspect: "What it does with a tender",
      vendor:
        "Finds it, alerts you, tracks its stage and awards, pushes it to Slack/Teams/email",
      tendershred: "Reads it: extracts each requirement with a verbatim quote and a source location",
    },
    {
      aspect: "AI",
      vendor:
        '"AI Searches: no need for keywords or CPV codes"; Advanced Demand Signals; Tenderlake Workflow',
      tendershred: "No model, no model calls; deterministic extraction",
    },
    {
      aspect: "Where a quote comes from",
      vendor: "Not applicable: it finds notices, not requirement text",
      tendershred:
        "The tender's own sentence, character for character, with section, line and PDF page",
    },
    {
      aspect: "Proving the output matches the document",
      vendor: "Not applicable",
      tendershred:
        "Two SHA-256 fingerprints (source text and matrix) printed on the project view and in every export",
    },
    {
      aspect: "Seats",
      vendor: "2 Primary/Admin + 5 or 7 Pro licences, included in the plan",
      tendershred: "One seat per account; no invitations, no shared workspace, no SSO",
    },
    {
      aspect: "Languages",
      vendor:
        "Non-English European notices readable in English as well as local language (Europe/UK/Int+)",
      tendershred: "English-language tender text only",
    },
    {
      aspect: "Extras",
      vendor:
        "Competitor tracking, contract-award reports, API access, contracts ending in the next 24 months",
      tendershred:
        "Amendment checker, evidence library, 28-fact compliance profile, Excel / Word / Markdown exports, share links",
    },
  ],
  sourceLine:
    "Vendor details read from tenderlake.com/pricing on 21 December 2026. Prices change; check Tenderlake's page before you buy.",
  rightHeading: "Where Tenderlake is the right answer",
  rightLede:
    "If the problem is that you did not see the tender, Tenderlake is the tool. TenderShred assumes the tender is already on your desk.",
  rightCards: [
    {
      lead: "You need to find more relevant tenders.",
      body: "Daily alerts, AI Searches without keywords or CPV codes and Advanced Demand Signals are the product. TenderShred has no discovery and no database.",
    },
    {
      lead: "You want UK and EU coverage with non-English notices readable in English.",
      body: "That is the Europe/UK/Int+ plan. TenderShred reads English text you give it.",
    },
    {
      lead: "You track stages, awards and competitors.",
      body: "Tenderlake lists tender-stage tracking, award updates, contract-award reports and competitor tracking. TenderShred does none of these.",
    },
    {
      lead: "Your team works out of Slack, Teams or shared inboxes.",
      body: "Tenderlake pushes to 25 Slack channels and distributes to Teams and email lists. TenderShred is one person, one account.",
    },
  ],
  fitsHeading: "Where TenderShred fits",
  fitsLede:
    "The moment after the alert: when the notice is real and someone has to turn 90 pages into a bid.",
  fitsCards: [
    {
      lead: "You have the document and need the matrix.",
      body: "Paste the tender or drop the PDF and the rows come back with verbatim quotes and a location on each. The demo needs no account.",
    },
    {
      lead: "You have to defend a row.",
      body: "Every row carries the tender's own words, the section, the line and the PDF page; two SHA-256 fingerprints let anyone check the matrix against the document.",
    },
    {
      lead: "You need the dealbreakers before you commit a week to the bid.",
      body: "The dealbreaker flag names its reason, the trigger phrases are highlighted in the quote, and the Bid / No-Bid Gatekeeper groups them by kind.",
    },
    {
      lead: "The tender gets amended after you start.",
      body: "The amendment checker lists ADDED, MODIFIED, REMOVED and UNCHANGED with old and new quotes, and exports an RFC 4180 CSV.",
    },
    {
      lead: "You need your own compliance facts checked against the requirement.",
      body: "The 28-fact profile carries reference, issue and expiry and returns Met / Expiring soon / Expired / Not met / Needs answer, with expiry alerts.",
    },
    {
      lead: "You are one person and the price has to be small.",
      body: "$49 for one tender; $199 a month for up to 5 active tenders; $499 a month for up to 15 active tenders, USD.",
    },
  ],
  crossLinks: ["/compare/chatgpt", "/compare/excel"],
  closingExtra: "Already using Tenderlake? Keep it. This is what happens after the alert.",
};

function CompareTenderlakePage() {
  const example = Route.useLoaderData();
  return <ComparePage content={CONTENT} example={example} path={META.path} />;
}
