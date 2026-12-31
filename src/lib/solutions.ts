/**
 * The /solutions/* pages: slugs, labels, SEO copy and page content in one place,
 * so the header dropdown, footer column, hub cards and landing chips all read
 * the same labels and paths.
 */

import { fillKaruTokens } from "~/lib/examples/karu-figures";

export interface SolutionSection {
  /** Mono uppercase eyebrow label, e.g. "The week you actually have". */
  label: string;
  heading: string;
  body?: string;
  bullets?: string[];
  note?: string;
}

export interface SolutionPage {
  slug: string;
  path: string;
  label: string;
  /** Eyebrow on the page, e.g. "Solutions // bid consultancies". */
  eyebrow: string;
  seoTitle: string;
  metaDescription: string;
  h1: string;
  lede: string;
  sections: SolutionSection[];
  /** Optional extra limits bullets on top of the standard limit sentence. */
  limitsHeading?: string;
  limitsBullets: string[];
}

export const SOLUTIONS_HUB = {
  path: "/solutions",
  label: "All solutions",
  seoTitle: "Solutions by role and sector | TenderShred",
  metaDescription:
    "How TenderShred is used on tenders in health, local government, construction and facilities, IT and digital services, education, and by bid consultancies and freelance bid writers.",
  eyebrow: "Solutions // by role and sector",
  h1: "Built for the tenders you actually bid.",
  lede: "TenderShred does the same job for every buyer: a sourced compliance matrix, dealbreaker flags, an estimated writing effort and verdicts against the 28 facts you recorded. These pages say what that looks like where the requirements, the certificates and the paperwork differ.",
} as const;

export const STANDARD_LIMIT_SENTENCE =
  "TenderShred reads text only; a scanned PDF without a text layer is rejected with a plain explanation. It does not write your answers, does not submit anything, and does not verify certificates with the issuer: a \u201cMet\u201d means the account holder recorded that fact, with that reference and that expiry.";

export const PRICING_SENTENCE =
  "The **Free** plan covers the live demo and the sample export. A **$49** Single Tender Pack buys one tender shred with the exports, **$199 a month** is Solo with up to 5 active tenders, and **$499 a month** is the Bid Pro Workspace with up to 15 active tenders: the evidence library and coverage scoring, one person per account. Prices in USD.";

const STANDARD_LIMITS: string[] = [
  "It does not write your answers or the bid prose.",
  "It reads text only: a scanned PDF with no text layer is rejected with a plain explanation.",
  "Coverage scoring is keyword and category matching, not a judgement of your evidence.",
  "It does not verify certificates with the issuer, does not submit anything, and is not legal advice.",
];

export const SOLUTIONS: SolutionPage[] = [
  {
    slug: "bid-consultancies",
    path: "/solutions/bid-consultancies",
    label: "Bid consultancies",
    eyebrow: "Solutions // bid consultancies",
    seoTitle: "TenderShred for bid consultancies and freelance bid writers",
    metaDescription:
      "Shred a client's tender into a sourced compliance matrix in minutes, keep 15 active tenders in one workspace, and hand the client a Word, Excel or Markdown file with the SHA-256 fingerprints printed on it.",
    h1: "Bid more tenders for more clients, without rebuilding the matrix every time.",
    lede: "You do the same job for every client: read the tender, pull out the requirements, find where each one sits, and prove it. TenderShred does the extraction deterministically and leaves you the judgement: the matrix, the dealbreakers, the gaps and the response outline, ready to hand back.",
    sections: [
      {
        label: "The week you actually have",
        heading: "Several clients, several tenders, one of you.",
        body: "A retainer client sends an addendum on Tuesday; a new prospect sends a 90-page ITT on Wednesday; both need a matrix by Friday. TenderShred does not make the bid shorter. It removes the evening you would otherwise spend retyping requirements into a spreadsheet, and it keeps every client's tender as a separate project in one account.",
      },
      {
        label: "What you get per tender",
        heading: "The first pass, done before you open a blank page.",
        bullets: [
          "Each extracted requirement with its verbatim quote, category, mandatory or desirable, word limit and deadline.",
          "A source location on every row (`Page 12 · Sec 2.3 (Line 45)`) plus a split-screen viewer that scrolls the original text to the sentence.",
          "A dealbreaker count with a named reason, the trigger phrases found in the quote, a Potential-dealbreakers-only filter and a Bid / No-Bid Gatekeeper card grouped by kind.",
          "An estimated writing effort: stated word limits summed, plus roughly 250 words per open-ended mandatory row, labelled as an estimate.",
          "A 0–100% coverage score against your evidence library, a risk-ranked gap list and an overall fit score weighted ×3 for mandatory requirements.",
          "Exports: Markdown response outline, a three-sheet Excel matrix with a Compliant / Partial / Non-Compliant dropdown, and a Word response skeleton grouped by category, each carrying both SHA-256 fingerprints.",
        ],
      },
      {
        label: "Handing it back",
        heading: "A client can check it without an account.",
        body: "Send a read-only share link that expires in 7, 14 or 30 days, revoke it in one click, and the recipient can open any row and see the sentence highlighted in the original tender. The link is noindex, needs no account, and dies the moment you revoke it. When the client wants their own working copy, the Excel and Word exports are theirs.",
      },
      {
        label: "When the tender changes",
        heading: "Addenda are where hand-built matrices fall over.",
        body: "\u201cCompare Amendment\u201d reads the revised tender against the matrix and shows ADDED, MODIFIED, REMOVED and UNCHANGED, old quote beside new, with an RFC 4180 CSV export. Toggle between a revised full tender and an addendum-only document. Nothing has to be reconciled by eye.",
      },
    ],
    limitsHeading: "What it is not",
    limitsBullets: [
      "It does not write the bid prose. The Word skeleton gives each requirement its quote, source and word limit with a writing placeholder: the words are yours.",
      "It is one person per account: no invitations, no shared workspace, no SSO. Each tender is a separate project in that one account.",
      "Coverage scoring is keyword and category matching, not a judgement of your evidence.",
      "It does not verify certificates with the issuer, does not submit anything, and is not legal advice.",
    ],
  },
  {
    slug: "public-sector-health",
    path: "/solutions/public-sector-health",
    label: "Public-sector health",
    eyebrow: "Solutions // public-sector health",
    seoTitle: "TenderShred for public-sector health tenders",
    metaDescription:
      "Turn a health-sector ITT into a compliance matrix with verbatim quotes, page-level sources, a dealbreaker count and verdicts against your insurance, certification and policy facts, deterministically.",
    h1: "Health tenders hide the disqualifiers in the insurance schedule. Find them on page one, not at submission.",
    lede: "A public-sector health ITT asks a lot of a small supplier: insurance levels, certifications, policies, references, and a hard submission deadline buried in prose. TenderShred pulls the requirements out with their own words and tells you which ones are dealbreakers, then checks them against the facts you recorded.",
    sections: [
      {
        label: "What lands on your desk",
        heading: "Long documents, prose requirements, and a lot of \u201cshall\u201d.",
        body: "Health tenders rarely arrive as a tidy list. The requirement sits inside a paragraph on page 61; the obligation is one word: shall, must, should; the word limit is in a different section. TenderShred extracts each requirement with its verbatim quote, flags it mandatory or desirable from that wording, and keeps the section heading, section number, line and PDF page with it, so anyone on the bid can navigate to the sentence in seconds.",
      },
      {
        label: "Potential dealbreakers",
        heading: "A named reason for every disqualifier.",
        body: "Each extracted requirement is checked against the dealbreaker rules: a certification or standard, an insurance or turnover minimum, a years-of-experience or pass/fail phrase, a hard submission deadline. When one fires, the row carries the flag, the named reason and the trigger phrase with its exact offsets. The matrix shows the dealbreaker count, a Potential-dealbreakers-only filter, and a Bid / No-Bid Gatekeeper card that groups the disqualifiers by kind, so a no-bid decision is made on the evidence, not a hunch.",
      },
      {
        label: "Your compliance profile",
        heading: "The facts a health tender checks, recorded once.",
        body: "Your profile holds 28 fixed facts (value, reference, issue date, expiry, and the certificate document itself), and the ones health tenders lean on are in there: public liability, employers' liability and professional indemnity insurance; ISO 9001, ISO 14001 and ISO 27001; health and safety, data protection and safeguarding policies; annual turnover and years trading. Each requirement row then carries a verdict on the matrix (Met, Expiring soon, Expired, Not met or Needs answer), and an expiring fact raises an alert on your dashboard before it becomes a lost bid.",
        note: "No fact is ever inferred: a \u201cMet\u201d means the account holder recorded that fact, with that reference and that expiry. TenderShred does not verify certificates with the issuer.",
      },
      {
        label: "Proof",
        heading: "Check it against a real document.",
        body: "The worked example is a {{pages}}-page public advertisement tender shredded live: {{requirements}} requirements, {{dealbreakers}} potential dealbreakers, both SHA-256 fingerprints printed so you can re-upload the same PDF in the demo and compare. Every number on that page is computed when the page loads. [See the worked example](/examples/karu-lift-tender).",
      },
    ],
    limitsHeading: "What it is not",
    limitsBullets: STANDARD_LIMITS,
  },
  {
    slug: "local-government",
    path: "/solutions/local-government",
    label: "Local government",
    eyebrow: "Solutions // local government",
    seoTitle: "TenderShred for local government tenders",
    metaDescription:
      "Shred a council ITT into a sourced compliance matrix: verbatim quotes, section and page references, dealbreaker flags, writing effort and verdicts against your policy and insurance facts.",
    h1: "Council tenders ask for a lot in prose. Get each requirement out of the paragraph and onto one row.",
    lede: "Local government tenders are long, wordy and heavy on policy (modern slavery, equality, anti-bribery, health and safety), and the scoring often hides in the detail. TenderShred reads the document as text, deterministically, and returns the matrix with a source for every row.",
    sections: [
      {
        label: "Why the spreadsheet struggles",
        heading: "The requirements are in the paragraphs, not a list.",
        body: "When a long ITT buries its obligations in continuous prose, the risk is a row you never made. TenderShred extracts each requirement with its verbatim quote (word for word, never paraphrased) and files it under Technical, Commercial, Legal or Experience by keyword rule. Every row carries its section heading, section number, line and PDF page. The category is a rule table, not a lawyer reading the clause; the quote is always there so you can re-file anything the rules got wrong.",
      },
      {
        label: "Potential dealbreakers and effort",
        heading: "What would disqualify you, and what writing it will cost.",
        body: "Dealbreaker rules flag certification or standard requirements, insurance and turnover minimums, years-of-experience and pass/fail wording, and hard submission deadlines, each with a named reason and the trigger phrase in the quote. The matrix also estimates writing effort: stated word limits summed, plus roughly 250 words per open-ended mandatory row, labelled as an estimate, so you can price the bid before you commit to it.",
      },
      {
        label: "Your compliance profile",
        heading: "The policies councils ask about, watched for expiry.",
        body: "The 28-fact profile covers what local government tenders keep asking for: modern slavery statement, equality and diversity policy, anti-bribery policy, health and safety policy, environmental policy, public and employers' liability insurance, ISO 9001 and ISO 14001, annual turnover and audited accounts. Each fact carries a value, reference, issue date, expiry and the certificate document. Verdicts land on the matrix (Met, Expiring soon, Expired, Not met, Needs answer), and expiry alerts show on the dashboard. A fact marked \u201cdoes not expire\u201d stays that way until you change it.",
      },
      {
        label: "Sharing and amendments",
        heading: "A read-only link for the bid team, and a diff for the addendum.",
        body: "Share the matrix read-only with a 7, 14 or 30-day expiry; it needs no account, is noindex, and revokes in one click. When an addendum lands, \u201cCompare Amendment\u201d lists what was added, modified, removed and unchanged with old and new quotes and a CSV export.",
      },
    ],
    limitsHeading: "What it is not",
    limitsBullets: STANDARD_LIMITS,
  },
  {
    slug: "construction-and-facilities",
    path: "/solutions/construction-and-facilities",
    label: "Construction & facilities",
    eyebrow: "Solutions // construction & facilities",
    seoTitle: "TenderShred for construction and facilities tenders",
    metaDescription:
      "Turn a construction or facilities tender into a sourced compliance matrix: insurance and certification requirements flagged as dealbreakers, expiry verdicts against your compliance profile, and Excel, Word and Markdown exports.",
    h1: "The certificate that expires mid-bid is the requirement you needed on one row.",
    lede: "Construction and facilities tenders turn on insurances, certifications and policies with dates on them, and on a hard deadline. TenderShred extracts each requirement with its verbatim quote and source, flags the dealbreakers, and checks each row against the facts and expiry dates you recorded.",
    sections: [
      {
        label: "The requirements that decide it",
        heading: "Insurance levels, certifications, policies, a date.",
        body: "\u201cThe supplier shall hold public liability insurance of at least\u2026\u201d, \u201cThe supplier shall hold ISO 9001\u2026\u201d, \u201cThe supplier shall provide a health and safety policy\u2026\u201d. The sentences that decide a construction or FM bid are short, specific, and easy to miss in a long document. Each one lands on its own row with the quote word for word, the section and line, the PDF page, the mandatory or desirable flag, and a dealbreaker flag with a named reason and the trigger phrase that fired.",
      },
      {
        label: "Expiry, watched",
        heading: "Expired is not a note in a separate tab.",
        body: "Your compliance profile holds the insurance and policy facts with issue and expiry dates and the certificate document attached. Each requirement row gets a verdict (Met, Expiring soon, Expired, Not met, Needs answer) on the matrix, in the export appendix, and as an expiry alert on the dashboard. If public liability lapses before the submission date, the row that needs it says so. No fact is ever inferred, and TenderShred does not verify certificates with the issuer; a \u201cMet\u201d means the account holder recorded that fact, with that reference and that expiry.",
      },
      {
        label: "Effort and gatekeeping",
        heading: "Bid or no-bid, before the pricing meeting.",
        body: "The Bid / No-Bid Gatekeeper card groups the disqualifiers by kind; the Potential-dealbreakers-only filter isolates them; the estimated writing effort sums the stated word limits and adds roughly 250 words per open-ended mandatory row, labelled as an estimate. The overall fit score is weighted ×3 for mandatory requirements, with a risk-ranked list of the weak mandatory rows underneath.",
      },
      {
        label: "Output",
        heading: "A workbook the estimating team can use.",
        body: "The Excel Matrix export is a three-sheet workbook: the fill-in matrix with a frozen header, dealbreaker colouring and a Compliant / Partial / Non-Compliant dropdown, plus the audit and compliance appendices, carrying both SHA-256 fingerprints. The Word Skeleton gives a response document grouped by category with the quote, source and word limit per requirement. The Markdown export ends with the audit appendix and the fingerprints.",
      },
    ],
    limitsHeading: "What it is not",
    limitsBullets: STANDARD_LIMITS,
  },
  {
    slug: "it-and-digital-services",
    path: "/solutions/it-and-digital-services",
    label: "IT & digital services",
    eyebrow: "Solutions // IT & digital services",
    seoTitle: "TenderShred for IT and digital services tenders",
    metaDescription:
      "Extract every security, data-protection and certification requirement from an ITT with its verbatim quote and source, flag the dealbreakers, and check them against your ISO 27001, Cyber Essentials and policy facts.",
    h1: "Security schedules, data clauses and certifications: quoted, sourced and checked.",
    lede: "An IT or digital tender is a compliance document wearing a technical spec: information security, data protection, certifications, service levels, word limits and a submission date. TenderShred pulls the requirements out deterministically, keeps the quote and the source on every row, and checks the ones you can answer from your compliance profile.",
    sections: [
      {
        label: "The requirement behind the schedule",
        heading: "Every \u201cshall\u201d gets a row and a page number.",
        body: "Paste the ITT or upload the PDF, DOCX or TXT. Each extracted requirement comes out with its verbatim quote, category, mandatory or desirable flag, word limit where one is stated and the deadline phrase as written, with the section heading, section number, line and PDF page. Click any row and the source pane opens beside it, scrolled to the sentence, highlighted. The same text always produces the same matrix, and both SHA-256 fingerprints are printed on the project view and in the export header.",
      },
      {
        label: "The facts that decide IT bids",
        heading: "ISO 27001, Cyber Essentials, SOC 2, with dates.",
        body: "Your compliance profile records the facts IT tenders keep testing: ISO 27001, ISO 9001 and ISO 14001, Cyber Essentials, SOC 2, cyber liability insurance, data protection / GDPR policy, information security policy, business continuity plan, ICO registration, annual turnover and client references, each with a value, reference, issue date, expiry and the certificate document. Each requirement row then carries a verdict: Met, Expiring soon, Expired, Not met or Needs answer. An expiring certification raises a dashboard alert before the deadline does the damage.",
      },
      {
        label: "Evidence and gaps",
        heading: "A coverage score you can argue with.",
        body: "Add reusable proof points to the evidence library and each row is matched by keyword and category signals for a 0–100% coverage score and the evidence that covers it. The weak mandatory rows are ranked into a gap list, and the executive summary gives the overall fit weighted ×3 for mandatory requirements. Coverage is keyword matching, not a verdict on your capability: a gap often means the evidence is phrased in-house and needs rewriting in the tender's vocabulary.",
      },
      {
        label: "Potential dealbreakers",
        heading: "Where a certification requirement becomes a no-bid.",
        body: "Certification and standard requirements, insurance and turnover minimums, pass/fail wording and hard submission deadlines are flagged as dealbreakers with a named reason and the trigger phrases found in the quote. The matrix shows the dealbreaker count, a Potential-dealbreakers-only filter and the Bid / No-Bid Gatekeeper card grouped by kind.",
      },
    ],
    limitsHeading: "What it is not",
    limitsBullets: STANDARD_LIMITS,
  },
  {
    slug: "education",
    path: "/solutions/education",
    label: "Education",
    eyebrow: "Solutions // education",
    seoTitle: "TenderShred for education tenders",
    metaDescription:
      "Shred a university, college or school tender into a sourced compliance matrix: {{requirements}} requirements on a real {{pages}}-page university tender, each quoted, located and scored against your compliance facts.",
    h1: "A {{pages}}-page university tender, shredded into {{requirements}} rows you can check.",
    lede: "Education tenders are long, formal and procedural: safeguarding, data protection, policies, insurances, references and a deadline that is a date in a calendar you did not set. TenderShred turns the document into a sourced compliance matrix, and the worked example on this site is a real university tender, parsed when the page loads.",
    sections: [
      {
        label: "The worked example",
        heading: "A real {{pages}}-page university tender, not a mock-up.",
        body: "TenderShred parsed a {{pages}}-page public advertisement tender and found {{requirements}} requirements and {{dealbreakers}} potential dealbreakers. Every row carries its verbatim quote, section, line and PDF page; both SHA-256 fingerprints are printed so you can re-upload the same PDF in the demo and compare. The example page shows the first 25 rows, derived at request time from the stored source text. [See the worked example](/examples/karu-lift-tender).",
      },
      {
        label: "What education tenders ask for",
        heading: "Safeguarding, policies, insurance, references.",
        body: "The 28-fact compliance profile covers the facts education tenders keep testing: safeguarding policy, data protection / GDPR policy, health and safety policy, equality and diversity policy, anti-bribery policy, public and employers' liability insurance, ISO 9001, ICO registration, company registration, annual turnover, audited accounts, client references and case studies. Record each once with a value, reference, issue date, expiry and the certificate document; each requirement row then gets a verdict (Met, Expiring soon, Expired, Not met or Needs answer) on the matrix and in the export appendix, with expiry alerts on the dashboard.",
      },
      {
        label: "Sourcing and checking",
        heading: "Every row opens the sentence it came from.",
        body: "Click a row and the split-screen pane scrolls the original tender to that requirement and highlights the sentence, so a bid manager can check the quote against its context without leaving the app. The same works in the demo, on a saved project and through a signed-out share link. When the document is amended, \u201cCompare Amendment\u201d lists ADDED, MODIFIED, REMOVED and UNCHANGED with old and new quotes and a CSV export.",
      },
      {
        label: "Exports for the bid team",
        heading: "Markdown outline, Excel matrix, Word skeleton.",
        body: "Export a Markdown response outline, a three-sheet Excel matrix with a Compliant / Partial / Non-Compliant dropdown and audit and compliance appendices, or a Word response document grouped by category with the quote, source, word limit and a writing placeholder per requirement. Both carry the two SHA-256 fingerprints. Share the matrix read-only with a link that expires in 7, 14 or 30 days and revokes in one click.",
      },
    ],
    limitsHeading: "What it is not",
    limitsBullets: STANDARD_LIMITS,
  },
];

/** The worked-example figures filled into any `{{token}}` a page carries. */
export function solutionPages(
  strings?: Record<string, string>,
): SolutionPage[] {
  return strings ? fillKaruTokens(SOLUTIONS, strings) : SOLUTIONS;
}

export function solutionBySlug(
  slug: string,
  strings?: Record<string, string>,
): SolutionPage {
  const found = SOLUTIONS.find((page) => page.slug === slug);
  if (!found) throw new Error(`Unknown solution page: ${slug}`);
  return strings ? fillKaruTokens(found, strings) : found;
}
