/**
 * /llms.txt: the plain-text summary for language models. Served at request
 * time so the worked-example figures come from the parse of the Karu tender,
 * not from typed numbers.
 */

import type { KaruLiftFigures } from "~/lib/examples/karu-figures";
import { karuFigureStrings } from "~/lib/examples/karu-figures";

export const LLMS_TXT_TEMPLATE = `# TenderShred

> TenderShred turns raw public-sector or enterprise tender and RFP text into a structured, scored compliance matrix. Each extracted requirement carries its verbatim quote, section, line and PDF page, then is scored against the buyer's own evidence library and compliance profile. The parsing engine is deterministic code: no language model, no vector database, no API keys, and the same tender text always produces the same matrix.

TenderShred is a B2B SaaS tool for bid and tender managers at small and mid-sized suppliers who currently rebuild a compliance matrix by hand in a spreadsheet every time an RFP arrives. It is aimed at public-sector health, local government, construction and facilities, IT and digital services, professional services, and education.

## What the product does

- Requirement extraction: the requirements it finds, each with its verbatim quote, section heading and number, source line, and the PDF page when the source was a PDF. A reviewer can add missed rows, reject false positives, reclassify, split or merge rows, and the export prints both SHA-256 fingerprints.
- Classification: Technical, Commercial, Legal or Experience; mandatory or desirable; stated word limits; stated deadlines.
- Bid-readiness signals: a dealbreaker flag with a named reason (certification or standard, insurance or turnover minimum, hard submission deadline), the trigger phrases found in the quote with their exact offsets, and an estimated total writing effort.
- Verification: any row opens a split-screen pane showing the original tender text scrolled to that requirement with the sentence highlighted.
- Coverage scoring: reusable evidence matched by keyword and category signals, producing a 0 to 100 percent coverage score and a risk-ranked gap list of weak mandatory requirements.
- Compliance verdicts: 28 fixed company facts (insurances, certifications, policies, registrations, financials, references) each carrying a verdict of Met, Expiring soon, Expired, Not met or Needs answer on the matrix and in exports.
- Amendment checker: compares a revised tender or addendum against the original and lists added, modified, removed and unchanged requirements with an RFC 4180 CSV export.
- Exports: Markdown response outline, a three-sheet Excel matrix, and a Word response skeleton, each carrying SHA-256 fingerprints of the source text and of the matrix.
- Shareable read-only matrix links with 7, 14 or 30 day expiry, revocable.

## What it does not do

- It does not verify certificates with the issuer. A "Met" verdict means the account holder recorded that fact, with that reference and that expiry.
- No language model is used for extraction or scoring, so nothing is inferred or paraphrased; quotes are byte-identical to the source text.
- Out of scope: portal submission, e-signature, team collaboration and seat management, password-protected share links.

## Pricing

All prices are in US dollars.

- Free: 0 USD. The live demo and the sample export, with no account needed. Saved projects and full exports need a paid plan.
- Single Tender Pack: 49 USD one-time. One tender credit: one shred, matrix, coverage and gap list, outline export. Credits never expire.
- Solo: 199 USD per month. Up to 5 active tenders, evidence library and coverage scoring, executive summary, all exports.
- Bid Pro Workspace: 499 USD per month. Up to 15 active tenders, evidence library and coverage scoring, executive summary, all exports.
- Each account is a single-user workspace: one seat, no invitations, no shared workspace, no SSO.

## Pages

- [TenderShred home and live demo](https://www.tendershred.com/): paste a tender or drop a PDF, DOCX or TXT file and get a filterable matrix with no signup, then download it as an Excel matrix, a Word response skeleton or a Markdown outline straight from the browser. Nothing is stored unless you save it to an account.
- [Pricing](https://www.tendershred.com/pricing): the four plans (Free, Single Tender Pack, Solo and Bid Pro Workspace), the single-user workspace statement and the live checkout.
- [A real tender, shredded](https://www.tendershred.com/examples/karu-lift-tender): the actual output for a real public tender, the {{pages}}-page advertisement document for a lift contract at Karatina University in Kenya, with {{requirements}} extracted requirements, {{dealbreakers}} dealbreaker flags, the estimated writing effort, the first 25 rows with verbatim quotes and source labels, and both SHA-256 fingerprints.
- [Free tender compliance matrix template](https://www.tendershred.com/resources/compliance-matrix-template): a blank nine-column compliance matrix template (Ref, Requirement (verbatim), Category, Mandatory, Limit, Deadline, Owner, Evidence, Status) as a CSV and Excel download, free to copy into any bid.
- [TenderShred compared with a general AI assistant](https://www.tendershred.com/compare/chatgpt): why a deterministic, fingerprinted matrix differs from a chat reply.
- [TenderShred compared with a spreadsheet](https://www.tendershred.com/compare/excel): what a hand-built Excel compliance matrix does well, what it cannot do (verbatim quotes with a source trail, re-deriving when the tender is amended, fingerprints, coverage scoring, expiry tracking), and when a spreadsheet is the right answer.
- [All comparisons](https://www.tendershred.com/compare): every comparison in one place: a chatbot, a spreadsheet, Loopio, Responsive, RocketDocs, AutogenAI and Tenderlake, with the limits stated plainly.
- [TenderShred compared with Loopio](https://www.tendershred.com/compare/loopio): Loopio's RFP response platform (content library, generative AI, multi-step reviews, no published price) next to TenderShred's deterministic compliance matrix.
- [TenderShred compared with Responsive](https://www.tendershred.com/compare/responsive): Responsive (formerly RFPIO) response editions and its "Starting from $10,000" Emerging floor, next to TenderShred.
- [TenderShred compared with RocketDocs](https://www.tendershred.com/compare/rocketdocs): RocketDocs' RFP response platform for regulated industries ("Plans starting at $18,500/year", Astro private AI, SOC 2 Type II) next to TenderShred.
- [TenderShred compared with AutogenAI](https://www.tendershred.com/compare/autogenai): AutogenAI's generative-AI proposal and grant writing platform (no pricing page; every route is "Book a Demo") next to TenderShred's deterministic requirement matrix.
- [TenderShred compared with Tenderlake](https://www.tendershred.com/compare/tenderlake): Tenderlake's UK and EU tender discovery and alerts, and how TenderShred picks up after the alert with the compliance matrix.

## Blog

- [The TenderShred blog](https://www.tendershred.com/blog): every post in one place, newest first, each dated and linked to the page it is about.
- [Loopio pricing: what its pricing page says (and does not)](https://www.tendershred.com/blog/loopio-pricing): what loopio.com/pricing shows as of 28 December 2026 (three tiers, Foundations, Enhanced and Enterprise, with "Let's Talk" and "Request Pricing" and no published price), what the page does not say, six questions to ask before a quote, and TenderShred's published prices.
- [Mandatory vs desirable tender requirements: what they mean and how to answer them](https://www.tendershred.com/blog/mandatory-vs-desirable-requirements): the difference between mandatory, desirable and scored requirements, how to list them separately, what the five compliance verdicts mean, the 28 fixed facts of a compliance profile, and answers to three common questions.
- [Bid or no-bid: the three dealbreakers that decide whether to bid](https://www.tendershred.com/blog/bid-no-bid-dealbreakers): the three kinds of tender dealbreaker (a certification or standard, an insurance or turnover minimum, a hard submission deadline), how to check a tender for them in ten minutes, four flagged rows from a real {{pages}}-page tender, what to record when you say no, and answers to four common questions.
- [How to read a tender document: what to extract before you write a word](https://www.tendershred.com/blog/how-to-read-a-tender-document): how to read a tender document in the first hour, the seven things to extract before you write, where dealbreakers hide in prose, a tender reading checklist, and answers to three common questions.
- [What is a tender compliance matrix? (with a free template)](https://www.tendershred.com/blog/tender-compliance-matrix): what a tender compliance matrix is, the nine columns it needs, a worked row from a real {{pages}}-page tender with {{requirements}} requirements and {{dealbreakers}} dealbreakers, the five compliance verdicts, and answers to four common questions.

## Solutions

- [Solutions](https://www.tendershred.com/solutions): how TenderShred is used by role and sector, with links to the six pages below.
- [Bid consultancies](https://www.tendershred.com/solutions/bid-consultancies): bid consultancies and freelance bid writers running several clients' tenders in one workspace.
- [Public-sector health](https://www.tendershred.com/solutions/public-sector-health): health-sector ITTs, insurance and certification dealbreakers, and compliance verdicts.
- [Local government](https://www.tendershred.com/solutions/local-government): council tenders with long prose, policy requirements and dealbreaker flags.
- [Construction and facilities](https://www.tendershred.com/solutions/construction-and-facilities): insurance and certification requirements with expiry dates and verdicts.
- [IT and digital services](https://www.tendershred.com/solutions/it-and-digital-services): security, data-protection and certification requirements checked against your profile.
- [Education](https://www.tendershred.com/solutions/education): university, college and school tenders, including the worked example on a real {{pages}}-page university tender.

## Legal

- [Terms of service](https://www.tendershred.com/terms)
- [Privacy policy](https://www.tendershred.com/privacy)
- [Refund and cancellation policy](https://www.tendershred.com/refunds)

## Contact

Email: hello@tendershred.com
Company: TenderShred
`;

/** Fill the worked-example tokens with the figures from the parse. */
export function buildLlmsTxt(figures: KaruLiftFigures): string {
  const strings = karuFigureStrings(figures);
  return LLMS_TXT_TEMPLATE.replace(/\{\{(\w+)\}\}/g, (match, key: string) =>
    key in strings ? strings[key] : match,
  );
}
