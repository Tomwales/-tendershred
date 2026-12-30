/**
 * The /compare/* pages: labels, paths, hub blurbs and SEO copy in one place, so
 * the header Compare dropdown, the footer Compare column and the /compare hub
 * cards all read the same labels and paths.
 */

export interface ComparisonLink {
  slug: string;
  path: string;
  /** Dropdown / footer / hub card label. */
  label: string;
  /** One-line "what it is" shown on the /compare hub. No prices here. */
  blurb: string;
  seoTitle: string;
  metaDescription: string;
  /** Cross-link button label used at the bottom of sibling pages. */
  crossLabel: string;
}

export const COMPARISONS_HUB = {
  path: "/compare",
  label: "All comparisons",
  seoTitle: "TenderShred compared: a chatbot, a spreadsheet, and five RFP platforms",
  metaDescription:
    "What TenderShred does next to the tools a bid manager already uses: a general AI assistant, a hand-built spreadsheet, Loopio, Responsive, RocketDocs, AutogenAI and Tenderlake, with the limits stated plainly.",
  eyebrow: "Comparison // index",
  h1: "Every comparison in one place. Including the ones we don't win.",
  lede: "TenderShred is a deterministic compliance matrix for one bid manager. It is not a chatbot, a spreadsheet, an RFP response platform or a tender discovery service, and each page below says where the other tool is the right answer.",
} as const;

export const COMPARISONS: ComparisonLink[] = [
  {
    slug: "chatgpt",
    path: "/compare/chatgpt",
    label: "vs a chatbot",
    blurb:
      "A general AI assistant: good at drafting and explaining, with no record of where a requirement came from.",
    seoTitle: "TenderShred vs a general AI assistant",
    metaDescription:
      "A chat reply cannot be checked line by line. TenderShred extracts every requirement with its verbatim quote, section and page, and prints SHA-256 fingerprints so a buyer can verify the matrix.",
    crossLabel: "Compared with a chatbot",
  },
  {
    slug: "excel",
    path: "/compare/excel",
    label: "vs a spreadsheet",
    blurb:
      "A hand-built compliance matrix in Excel: free and flexible, but nothing proves where the rows came from.",
    seoTitle: "TenderShred vs a compliance matrix spreadsheet",
    metaDescription:
      "A spreadsheet can hold a compliance matrix, but it cannot prove the quotes came from the tender or re-derive itself when the document changes. Where Excel is the right tool, where it is not, and how TenderShred's Excel export still gives you a workbook.",
    crossLabel: "Compared with a spreadsheet",
  },
  {
    slug: "loopio",
    path: "/compare/loopio",
    label: "vs Loopio",
    blurb:
      "RFP response platform with a shared content library, generative AI and multi-step reviews.",
    seoTitle: "TenderShred vs Loopio",
    metaDescription:
      "Loopio is an RFP response platform with a content library and generative AI; its pricing page publishes no price. TenderShred turns one tender into a compliance matrix with verbatim quotes, source locations and SHA-256 fingerprints: $49 for one tender, $199/month for 5 active tenders, $499/month for 15 active tenders.",
    crossLabel: "Compared with Loopio",
  },
  {
    slug: "responsive",
    path: "/compare/responsive",
    label: "vs Responsive",
    blurb:
      "RFP response platform (formerly RFPIO) built around response projects, collaboration and AI-assisted answers.",
    seoTitle: "TenderShred vs Responsive",
    metaDescription:
      'Responsive is an RFP response platform with an Emerging Edition "starting from $10,000", priced on contact sales. TenderShred turns one tender into a compliance matrix with verbatim quotes, source locations and SHA-256 fingerprints: $49 for one tender, $199/month for 5 active tenders, $499/month for 15 active tenders.',
    crossLabel: "Compared with Responsive",
  },
  {
    slug: "rocketdocs",
    path: "/compare/rocketdocs",
    label: "vs RocketDocs",
    blurb:
      "RFP response platform for regulated industries, with a knowledge base, private AI, SSO and SOC 2 Type II.",
    seoTitle: "TenderShred vs RocketDocs",
    metaDescription:
      'RocketDocs publishes "Plans starting at $18,500/year" for RFP response teams in regulated industries, with private AI, SSO and SOC 2 Type II. TenderShred turns one tender into a compliance matrix with verbatim quotes and SHA-256 fingerprints: $49 for one tender, $199/month for 5 active tenders, $499/month for 15 active tenders.',
    crossLabel: "Compared with RocketDocs",
  },
  {
    slug: "autogenai",
    path: "/compare/autogenai",
    label: "vs AutogenAI",
    blurb:
      "Generative-AI proposal and grant writing platform: Qualify and Extract, Manage, Write, Research, Review.",
    seoTitle: "TenderShred vs AutogenAI",
    metaDescription:
      'AutogenAI is an AI proposal and grant writing platform; its pricing page returns 404 and every route is "Book a Demo". TenderShred turns the tender into a compliance matrix with verbatim quotes, source locations and SHA-256 fingerprints: deterministic, no LLM, $49 for one tender, $199/month for 5 active tenders.',
    crossLabel: "Compared with AutogenAI",
  },
  {
    slug: "tenderlake",
    path: "/compare/tenderlake",
    label: "vs Tenderlake",
    blurb:
      "Tender discovery and alerts for UK and EU public procurement: daily alerts, AI searches, award data.",
    seoTitle: "TenderShred vs Tenderlake",
    metaDescription:
      "Tenderlake Monitor finds UK and EU tenders and alerts you; from £325/month paid annually. TenderShred is what happens after the notice lands: a compliance matrix with verbatim quotes, source locations and SHA-256 fingerprints: $49 for one tender, $199/month for 5 active tenders, $499/month for 15 active tenders.",
    crossLabel: "Compared with Tenderlake",
  },
];

export function comparisonBySlug(slug: string): ComparisonLink {
  const found = COMPARISONS.find((page) => page.slug === slug);
  if (!found) throw new Error(`Unknown comparison page: ${slug}`);
  return found;
}
