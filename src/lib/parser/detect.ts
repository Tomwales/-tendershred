/**
 * Requirement detection: which sentences are requirements, how binding they
 * are, and what category they fall into. Pure keyword/heuristic rules.
 */

import type { Category, Obligation } from "./types";
import { CATEGORIES } from "./types";
import { extractDeadline } from "./extract";

interface MarkerRule {
  re: RegExp;
  obligation: Obligation | null;
  label: string;
}

/** Strong (binding) language. */
const BINDING: MarkerRule[] = [
  { re: /\bshall\b/i, obligation: "Mandatory", label: "shall" },
  { re: /\bmust\b/i, obligation: "Mandatory", label: "must" },
  { re: /\bis\s+required\s+to\b/i, obligation: "Mandatory", label: "is required to" },
  { re: /\bare\s+required\s+to\b/i, obligation: "Mandatory", label: "are required to" },
  { re: /\brequired\s+to\b/i, obligation: "Mandatory", label: "required to" },
  { re: /\b(?:is|are)\s+mandatory\b/i, obligation: "Mandatory", label: "mandatory" },
  { re: /\bmandatory\b/i, obligation: "Mandatory", label: "mandatory" },
  { re: /\bwill\s+(?:be\s+required|need\s+to|be\s+expected\s+to)\b/i, obligation: "Mandatory", label: "will be required" },
  { re: /\bis\s+obliged\s+to\b/i, obligation: "Mandatory", label: "is obliged to" },
  { re: /\bit\s+is\s+a\s+requirement\b/i, obligation: "Mandatory", label: "requirement" },
  { re: /\bwill\s+(?:provide|supply|deliver|ensure|maintain|comply|submit|demonstrate|implement|support|attend|allow|make\s+available)\b/i, obligation: "Mandatory", label: "will" },
  {
    re: /\bwill\s+be\s+(?:made|paid|governed|provided|submitted|delivered|required|held|carried\s+out|conducted|included|maintained|monitored|reviewed|audited|reported|tested|applied|used|agreed|signed|stored|retained|destroyed|returned|invoiced|funded|measured|escalated|resolved|supported|completed|installed|migrated|encrypted|secured|updated|patched|documented|trained)\b/i,
    obligation: "Mandatory",
    label: "will be",
  },
  { re: /\b(?:is|are)\s+to\s+be\b/i, obligation: "Mandatory", label: "is to be" },
  // Negated obligation verbs are still obligations: "bidders cannot vary the
  // contract terms" binds the bidder exactly as "shall not vary" does. Without
  // these rules the whole sentence was dropped from the matrix.
  { re: /\b(?:cannot|can\s+not)\b/i, obligation: "Mandatory", label: "cannot" },
  { re: /\bmay\s+not\b/i, obligation: "Mandatory", label: "may not" },
  { re: /\bmight\s+not\b/i, obligation: "Mandatory", label: "might not" },
  { re: /\bwill\s+not\b/i, obligation: "Mandatory", label: "will not" },
  {
    re: /\b(?:is|are)\s+not\s+(?:permitted|allowed)\s+to\b/i,
    obligation: "Mandatory",
    label: "not permitted to",
  },
  { re: /\b(?:is|are)\s+prohibited\s+from\b/i, obligation: "Mandatory", label: "prohibited from" },
  { re: /\b(?:is|are)\s+not\s+entitled\s+to\b/i, obligation: "Mandatory", label: "not entitled to" },
];

/** Weaker / scored language. */
const DESIRABLE: MarkerRule[] = [
  { re: /\bshould\b/i, obligation: "Desirable", label: "should" },
  { re: /\b(?:is|are)\s+desirable\b/i, obligation: "Desirable", label: "desirable" },
  { re: /\bdesirable\b/i, obligation: "Desirable", label: "desirable" },
  { re: /\bpreferably\b/i, obligation: "Desirable", label: "preferably" },
  { re: /\bpreferred\b/i, obligation: "Desirable", label: "preferred" },
  { re: /\badvantageous\b/i, obligation: "Desirable", label: "advantageous" },
  { re: /\bnice\s+to\s+have\b/i, obligation: "Desirable", label: "nice to have" },
  { re: /\bwhere\s+possible\b/i, obligation: "Desirable", label: "where possible" },
  { re: /\bideally\b/i, obligation: "Desirable", label: "ideally" },
  { re: /\boptional\b/i, obligation: "Desirable", label: "optional" },
  // A permission is a requirement the bidder may act on: "Bidders may submit
  // questions…". It binds nobody, so it is never Mandatory, but without this
  // rule the optional action and its deadline never reached the matrix.
  {
    re: /\b(?:may|might|can)\s+(?:submit|provide|request|attend|offer|include|propose|ask|raise|choose|opt|seek|send|upload|attach|append|supply)\b/i,
    obligation: "Desirable",
    label: "may",
  },
  { re: /\bwould\s+be\s+(?:an\s+)?advantage\b/i, obligation: "Desirable", label: "advantage" },
];

const IMPERATIVE =
  /^(?:provide|supply|submit|include|describe|demonstrate|outline|detail|explain|confirm|state|list|attach|complete|identify|set\s+out|give|show|evidence|define|specify)\b/i;

/**
 * A line that states the submission/closing date. Public-sector tenders put the
 * single most important date in the document on a line like "Date and time for
 * submission of Tenders: 1st September, 2021", no "shall", no "must", so
 * without this rule the closing date is never captured.
 */
const DATE_STATEMENT =
  /\b(?:closing\s+(?:date|time)|deadline|date\s+and\s+time\s+(?:for|of)|(?:date|time)\s+for\s+(?:the\s+)?(?:submission|opening)|submission\s+(?:date|deadline)|opening\s+date)\b/i;

export interface Detection {
  isRequirement: boolean;
  obligation: Obligation | null;
  markers: string[];
}

/**
 * eForm and table rows state the obligation in the value, not in a verb:
 * "Electronic submission: Required", "Tenderers may submit more than one
 * tender: Not allowed". TED and Find a Tender notices are built almost entirely
 * from these rows, and without these rules every one of them was dropped.
 */
const FIELD_REQUIRED = /^[A-Z][^:]{1,80}:\s*(?:required|mandatory|compulsory|obligatory)\s*\.?$/i;
const FIELD_PROHIBITED =
  /^[A-Z][^:]{1,80}:\s*(?:not\s+allowed|not\s+permitted|prohibited|not\s+accepted|forbidden)\s*\.?$/i;
const FIELD_DESIRABLE =
  /^[A-Z][^:]{1,80}:\s*(?:optional|desirable|preferred|advantageous|recommended)\s*\.?$/i;

/** Decide whether a sentence is a requirement and how binding it is. */
export function detectRequirement(sentence: string, listItem: boolean): Detection {
  const markers: string[] = [];
  let obligation: Obligation | null = null;

  for (const rule of BINDING) {
    if (rule.re.test(sentence)) {
      markers.push(rule.label);
      obligation = "Mandatory";
      break;
    }
  }
  for (const rule of DESIRABLE) {
    if (rule.re.test(sentence)) {
      if (!markers.includes(rule.label)) markers.push(rule.label);
      if (obligation !== "Mandatory") obligation = "Desirable";
      break;
    }
  }

  if (obligation === null && listItem && IMPERATIVE.test(sentence)) {
    markers.push("imperative");
    obligation = "Mandatory";
  }

  if (obligation === null && DATE_STATEMENT.test(sentence) && extractDeadline(sentence) !== null) {
    markers.push("submission date");
    obligation = "Mandatory";
  }

  // The obligation carried by a form field's value rather than by a verb.
  if (obligation === null && FIELD_REQUIRED.test(sentence)) {
    markers.push("required field");
    obligation = "Mandatory";
  }
  if (obligation === null && FIELD_PROHIBITED.test(sentence)) {
    markers.push("not allowed field");
    obligation = "Mandatory";
  }
  if (obligation === null && FIELD_DESIRABLE.test(sentence)) {
    markers.push("optional field");
    obligation = "Desirable";
  }

  return { isRequirement: obligation !== null, obligation, markers };
}

/* ------------------------------------------------------------------ */
/* Categorisation                                                      */
/* ------------------------------------------------------------------ */

/** Weighted keyword table. Multi-word phrases weigh more than single words. */
const CATEGORY_KEYWORDS: Record<Category, string[]> = {
  Technical: [
    "technical",
    "solution",
    "system",
    "systems",
    "platform",
    "software",
    "application",
    "applications",
    "integration",
    "integrate",
    "api",
    "apis",
    "restful",
    "rest api",
    "webhook",
    "webhooks",
    "microservice",
    "microservices",
    "migrating",
    "architecture",
    "infrastructure",
    "hosting",
    "hosted",
    "cloud",
    "uptime",
    "service level",
    "sla",
    "performance",
    "scalability",
    "scalable",
    "latency",
    "availability",
    "security",
    "encryption",
    "encrypted",
    "penetration test",
    "backup",
    "disaster recovery",
    "migration",
    "data",
    "database",
    "reporting",
    "analytics",
    "accessibility",
    "wcag",
    "user interface",
    "browser",
    "mobile",
    "device",
    "network",
    "support",
    "maintenance",
    "monitoring",
    "testing",
    "quality assurance",
    "documentation",
    "deliverable",
    "implementation",
    "configuration",
    "onboarding",
    "training",
    "source code",
    "environment",
    "single sign-on",
    "sso",
    "workflow",
    // Construction / works tenders: the scope itself.
    "lift",
    "lifts",
    "elevator",
    "elevators",
    "install",
    "installed",
    "installation",
    "equipment",
    "material",
    "materials",
    "plant",
    "workmanship",
    "commissioning",
    "specification",
    "specifications",
    "drawing",
    "drawings",
    "site",
    "work",
    "works",
    "conform",
    "engineer",
    "architect",
    "mechanical",
    "electrical",
    "voltage",
    "spare parts",
  ],
  Commercial: [
    "price",
    "pricing",
    "priced",
    "cost",
    "costs",
    "fee",
    "fees",
    "hidden fees",
    "charge",
    "charges",
    "tco",
    "total cost of ownership",
    "invoice",
    "invoicing",
    "payment",
    "payments",
    "payable",
    "budget",
    "commercial",
    "contract value",
    "quotation",
    "quote",
    "rate card",
    "day rate",
    "discount",
    "vat",
    "currency",
    "financial",
    "turnover",
    "insurance",
    "bond",
    "guarantee",
    "warranty",
    "liquidated damages",
    "purchase order",
    "billing",
    "subscription",
    "expenses",
    "margin",
    "total price",
    "deadline",
    "submission",
    "clarification",
    "closing date",
    "timetable",
    // Procurement process vocabulary, most of a public-sector ITT is this,
    // and without it those sentences fell through to the Technical default.
    // Deliberately no bare "tender"/"tenderer": the actor's name appears in
    // almost every sentence and would swamp the other three categories.
    "procuring entity",
    "tender document",
    "tender documents",
    "form of tender",
    "bill of quantities",
    "bills of quantities",
    "tender security",
    "tender-securing declaration",
    "tender validity",
    "validity",
    "remain valid",
    "electronic ordering",
    "electronic invoicing",
    "electronic submission",
    "tds",
    "itt",
    "evaluation",
    "evaluated",
    "award",
    "letter of award",
    "addendum",
    "addenda",
    "clarifications",
    "exchange rate",
    "exchange rates",
    "tax",
    "taxes",
    "duties",
    "retention",
    "advance payment",
    "performance security",
    "standstill period",
    "responsiveness",
    "responsive",
    "quantities",
    "prices",
    "tender opening",
    "opening of tenders",
  ],
  Legal: [
    "legal",
    "law",
    "lawful",
    "legislation",
    "statutory",
    "regulation",
    "regulations",
    "regulatory",
    "compliance",
    "comply",
    "gdpr",
    "data protection",
    "privacy",
    "confidentiality",
    "confidential",
    "non-disclosure",
    "intellectual property",
    "copyright",
    "trademark",
    "liability",
    "indemnity",
    "indemnify",
    "termination",
    "governing law",
    "jurisdiction",
    "dispute",
    "arbitration",
    "audit",
    "freedom of information",
    "safeguarding",
    "health and safety",
    "equality",
    "anti-bribery",
    "bribery",
    "corruption",
    "sanctions",
    "modern slavery",
    "subcontract",
    "subcontracts",
    "subcontractor",
    "subcontractors",
    "subcontracting",
    "prior written approval",
    "written approval",
    "assignment",
    "variation",
    "consent",
    // Contract-law vocabulary of a works tender. No bare "contract"/
    // "contractor": the parties' names are in most sentences and would pull
    // every experience and specification row into Legal.
    "employer",
    "clause",
    "sub-clause",
    "breach",
    "force majeure",
    "arbitration",
    "dispute",
    "jurisdiction",
    "corrupt",
    "fraudulent",
    "coercive",
    "collusive",
    "obstructive",
    "declaration",
    "eligibility",
    "ineligible",
    "disqualified",
    "sanction",
    "debarred",
    "conflict of interest",
    "defects liability",
    "penalty",
    "penalties",
    "damages",
    "statutory",
    "legislation",
  ],
  Experience: [
    "experience",
    "track record",
    "proven",
    "references",
    "referee",
    "referees",
    "case study",
    "case studies",
    "past performance",
    "previous",
    "prior",
    "similar project",
    "similar contract",
    "comparable",
    "years of experience",
    "cv",
    "cvs",
    "curriculum vitae",
    "personnel",
    "key staff",
    "qualifications",
    "qualified",
    "accreditation",
    "accredited",
    "certification",
    "certified",
    "iso 9001",
    "iso 27001",
    "testimonials",
    "portfolio",
    "demonstrate",
    "demonstrated",
    "award",
    "awards",
    "client base",
    "contracts delivered",
    // Evidence a bid manager actually has to assemble.
    "similar contracts",
    "similar works",
    "similar nature",
    "completion certificate",
    "key personnel",
    "personnel",
    "registered",
    "registration",
    "certificate of incorporation",
    "nca",
    "track-record",
    "past performance",
    "successfully completed",
    "substantially completed",
    "technical staff",
    "technician",
    "staff",
  ],
};

/**
 * Single words that name a category outright and so carry the weight of a
 * two-word phrase. Without this a row saying "experience" once loses to any
 * sentence that mentions the site or the works.
 */
const STRONG_SINGLE_WORDS: Record<string, number> = {
  experience: 2,
  references: 2,
  personnel: 2,
  qualifications: 2,
  certification: 2,
  insurance: 2,
  indemnity: 2,
  confidentiality: 2,
  compliance: 2,
  charge: 2,
  restful: 2,
  webhook: 2,
  webhooks: 2,
  subcontractor: 2,
  subcontractors: 2,
  subcontracting: 2,
  tco: 2,
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A keyword also matches its common inflections, so "charge" catches "charges"
 * and "priced", and "fee" catches "fees". Matching is whole-word, so "work"
 * never fires inside "network" and "contract" never fires inside "contractor".
 */
function keywordPattern(phrase: string): RegExp {
  const words = phrase.toLowerCase().split(/\s+/).map(escapeRe);
  const last = words.pop() as string;
  const stem = last.endsWith("e") ? last.slice(0, -1) : last;
  const tail =
    stem === last ? `${last}(?:s|es|ed|ing)?` : `(?:${last}(?:s|d)?|${stem}(?:ed|ing|es))`;
  return new RegExp(`\\b${[...words, tail].join("\\s+")}\\b`, "i");
}

const PATTERNS = new Map<string, RegExp>();

function patternFor(phrase: string): RegExp {
  let re = PATTERNS.get(phrase);
  if (!re) {
    re = keywordPattern(phrase);
    PATTERNS.set(phrase, re);
  }
  return re;
}

const anyMatch = (phrases: readonly string[], text: string) =>
  phrases.some((phrase) => patternFor(phrase).test(text));

const WEIGHTED: { category: Category; re: RegExp; weight: number }[] = CATEGORIES.flatMap(
  (category) =>
    CATEGORY_KEYWORDS[category].map((phrase) => ({
      category,
      re: patternFor(phrase),
      weight: STRONG_SINGLE_WORDS[phrase] ?? (phrase.includes(" ") ? 2 : 1),
    })),
);

export interface Classification {
  category: Category;
  score: number;
}

/**
 * Submission and clarification deadline lines are procurement-commercial
 * information, not solution detail. They read like requirements ("must be
 * submitted by…") but carry no technical content, so they are pinned to
 * Commercial rather than falling through to the Technical default.
 */
const EXPLICIT_DEADLINE =
  /\b(?:deadline|closing\s+(?:date|time)|cut-?off|submission\s+(?:date|time)|opening\s+(?:date|time)|clarification\s+(?:deadline|period|date)|timetable)\b/i;

/** Words that put a dated sentence in the submission/clarification process. */
const SUBMISSION_CONTEXT =
  /\b(?:submission|submit|submitted|closing|clarification|clarifications|questions?|quer(?:y|ies)|responses?|tenders?|bid\s+return|quotation|quotes)\b/i;

/** True when the sentence is a submission/clarification deadline line. */
export function isSubmissionDeadline(sentence: string): boolean {
  if (EXPLICIT_DEADLINE.test(sentence)) return true;
  if (!SUBMISSION_CONTEXT.test(sentence)) return false;
  // A dated sentence in submission context: "responses must be submitted by…".
  // Relative service timescales ("within 10 working days") stay with the topic.
  return extractDeadline(sentence)?.iso != null;
}

/**
 * Category priority, strongest first. Used both for the hard overrides below
 * and to settle a keyword tie: Legal beats Commercial beats Technical beats
 * Experience.
 */
const PRIORITY: Category[] = ["Legal", "Commercial", "Technical", "Experience"];

/** Legal signals that outrank Technical and Experience outright. */
const LEGAL_SIGNALS = [
  "subcontract",
  "subcontracts",
  "subcontractor",
  "subcontractors",
  "subcontracting",
  "indemnify",
  "indemnity",
  "indemnities",
  "indemnification",
  "liability",
  "liabilities",
  "insurance",
  "insured",
  "gdpr",
  "data protection",
  "governing law",
  "jurisdiction",
];

/** Commercial signals that outrank Technical. */
const COMMERCIAL_SIGNALS = [
  "fee",
  "charge",
  "hidden fees",
  "pricing",
  "day rate",
  "invoice",
  "payment",
  "tco",
  "total cost of ownership",
];

/**
 * "payment API", "payment gateway": payment used as an adjective on a
 * technical noun describes the integration, not the commercial terms, so it
 * must not drag the sentence out of Technical on its own.
 */
const PAYMENT_AS_MODIFIER =
  /\bpayment\s+(?:api|apis|gateway|gateways|integration|integrations|service|services|system|systems|platform|endpoint|endpoints|provider|module|processor|network|scheme|flow|flows)\b/i;

/**
 * Wording that names the contract's own terms, "contract terms", "conditions
 * of contract", "agreement terms", is Legal even when the sentence carries no
 * other legal vocabulary. "Bidders cannot vary the contract terms." used to
 * match nothing and fall through to the Technical default.
 */
const CONTRACT_TERMS =
  /\b(?:contract\s+(?:terms?|clauses?|conditions)|(?:terms|conditions)\s+of\s+(?:the\s+|this\s+|that\s+|any\s+)?contract|agreement\s+(?:terms?|clauses?|conditions))\b/i;

/** "vary the contract", "amend the contract terms", "variation of the contract". */
const AMEND_CONTRACT =
  /\b(?:var(?:y|ies|ied|ying|iation|iations)|amend(?:s|ed|ing|ments?)?)\b(?:\s+\w+){0,5}\s+contract\b/i;

/** "prior written approval" only counts as Legal when it governs the contract. */
const APPROVAL_PHRASE = /\b(?:prior\s+written\s+approval|written\s+approval|approval\s+in\s+writing)\b/i;

/**
 * Access control, identity and audit-logging wording describes the solution, not
 * the contract. "Audit" sits in the Legal keyword table (for audits of the
 * supplier's records), so "immutable audit logs retained for 7 years" used to
 * score Legal and win the tie against "system". These signals pin such rows to
 * Technical instead, unless the sentence cites a privacy law, a contract clause
 * or governing law, in which case the legal subject still wins.
 */
const ACCESS_CONTROL_SIGNALS = [
  "role-based access control",
  "role based access control",
  "rbac",
  "access control",
  "access controls",
  "access management",
  "single sign-on",
  "single sign on",
  "sso",
  "authentication",
  "multi-factor authentication",
  "multi factor authentication",
  "mfa",
  "two-factor",
  "2fa",
  "identity provider",
  "identity management",
  "privileged access",
  "least privilege",
  "password policy",
  "audit log",
  "audit logs",
  "audit trail",
  "audit trails",
  "audit logging",
  "immutable log",
  "immutable logs",
  "session timeout",
  "user permissions",
  "permission model",
];

/**
 * Accessibility and WCAG wording describes the solution, not the contract.
 * "compliance" is a Legal keyword and weighs 2 against "accessibility"'s 1, so
 * "accessibility and WCAG 2.2 AA compliance" scored Legal and won the tie.
 * These signals pin such rows to Technical instead, unless the sentence cites
 * a privacy law, a contract clause or governing law, in which case the legal
 * subject still wins. A bare "comply with the Regulations" row has none of
 * these signals and stays Legal.
 */
const ACCESSIBILITY_SIGNALS = [
  "accessibility",
  "accessible",
  "wcag",
  "assistive technology",
  "assistive technologies",
  "screen reader",
  "screen readers",
  "section 508",
  "en 301 549",
  "aoda",
  "inclusive design",
];

/**
 * A citation that keeps an accessibility sentence Legal. Regulatory words
 * ("regulations", "statutory") are deliberately absent: "comply with the
 * accessibility regulations" is still a requirement on the solution.
 */
const ACCESSIBILITY_LEGAL_CITATION =
  /\b(?:gdpr|hipaa|ccpa|california\s+consumer\s+privacy|data\s+protection|governing\s+law|jurisdiction|applicable\s+law|clause|sub-?clause|contract\s+terms?|terms\s+of\s+(?:the\s+)?contract|indemn\w*|liabilit\w*)\b/i;

/** A citation that makes an access-control sentence legal after all. */
const LEGAL_CITATION =
  /\b(?:gdpr|hipaa|ccpa|california\s+consumer\s+privacy|data\s+protection|governing\s+law|jurisdiction|applicable\s+law|statute|statutory|legislation|regulation|regulatory|clause|sub-?clause|contract\s+terms?|terms\s+of\s+(?:the\s+)?contract)\b/i;

const GOVERNANCE_CONTEXT =
  /\b(?:subcontract\w*|contract|contractual|agreement|clause|terms|consent|indemn\w*|liabilit\w*|insurance|gdpr|data\s+protection|governing\s+law|jurisdiction)\b/i;

/** Technical stack/architecture terms that beat a bare "experience". */
const TECHNICAL_STACK = [
  "api",
  "restful",
  "rest api",
  "webhook",
  "webhooks",
  "sso",
  "single sign-on",
  "encryption",
  "encrypted",
  "cloud",
  "cloud-hosted",
  "migrating",
  "migration",
  "microservice",
  "microservices",
];

/** Evidence-of-past-performance wording that keeps a sentence in Experience. */
const EXPERIENCE_ANCHORS = [
  "case study",
  "case studies",
  "references",
  "referee",
  "referees",
  "track record",
  "track-record",
  "years of experience",
  "iso 9001",
  "iso 27001",
  "certification",
  "certified",
  "accreditation",
  "accredited",
  "curriculum vitae",
  "cv",
  "testimonials",
];

function isLegalSignal(text: string): boolean {
  if (anyMatch(LEGAL_SIGNALS, text)) return true;
  return APPROVAL_PHRASE.test(text) && GOVERNANCE_CONTEXT.test(text);
}

function isCommercialSignal(text: string): boolean {
  const hits = COMMERCIAL_SIGNALS.filter((phrase) => patternFor(phrase).test(text));
  if (hits.length === 0) return false;
  if (hits.every((phrase) => phrase === "payment") && PAYMENT_AS_MODIFIER.test(text)) return false;
  return true;
}

/**
 * A form row whose value is a yes/no permission ("Electronic submission:
 * Required", "Electronic catalogue: Not allowed"). These describe how the bid
 * is submitted or paid for, so they are Commercial whatever the label says.
 */
const FIELD_VALUE_MARKER =
  /^[A-Z][^:]{1,80}:\s*(?:required|mandatory|compulsory|obligatory|not\s+allowed|not\s+permitted|prohibited|not\s+accepted|forbidden|optional|desirable|preferred|advantageous|recommended)\s*\.?$/i;

/**
 * Score each category by keyword hits, then apply the priority order:
 * Legal > Commercial > Technical > Experience. Legal and Commercial override
 * on their own signals; Technical overrides Experience when stack terms appear,
 * unless the sentence asks for evidence of past performance. Ties go to the
 * higher-priority category; a sentence that matches nothing stays Technical.
 */
export function classify(sentence: string): Classification {
  if (isSubmissionDeadline(sentence)) {
    return { category: "Commercial", score: 100 };
  }

  if (FIELD_VALUE_MARKER.test(sentence)) {
    return { category: "Commercial", score: 100 };
  }

  const haystack = ` ${sentence.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ")} `;
  const scores: Record<Category, number> = {
    Technical: 0,
    Commercial: 0,
    Legal: 0,
    Experience: 0,
  };

  for (const { category, re, weight } of WEIGHTED) {
    if (re.test(haystack)) scores[category] += weight;
  }

  // Access control, SSO, authentication and audit logging are Technical unless
  // the sentence cites a privacy law, a contract clause or governing law.
  if (anyMatch(ACCESS_CONTROL_SIGNALS, haystack)) {
    if (LEGAL_CITATION.test(haystack)) {
      return { category: "Legal", score: Math.max(scores.Legal, 1) };
    }
    // ...and unless it is asking for evidence of past performance, which stays
    // with Experience exactly as the technical-stack rule below decides.
    return anyMatch(EXPERIENCE_ANCHORS, haystack)
      ? { category: "Experience", score: Math.max(scores.Experience, 1) }
      : { category: "Technical", score: Math.max(scores.Technical, 1) };
  }

  // Accessibility and WCAG wording is solution detail; "compliance" would
  // otherwise outscore it and hand the row to Legal.
  if (anyMatch(ACCESSIBILITY_SIGNALS, haystack)) {
    if (ACCESSIBILITY_LEGAL_CITATION.test(haystack)) {
      return { category: "Legal", score: Math.max(scores.Legal, 1) };
    }
    return anyMatch(EXPERIENCE_ANCHORS, haystack)
      ? { category: "Experience", score: Math.max(scores.Experience, 1) }
      : { category: "Technical", score: Math.max(scores.Technical, 1) };
  }

  // The contract's own terms, and varying or amending them, are Legal whatever
  // else the sentence mentions.
  if (CONTRACT_TERMS.test(haystack) || AMEND_CONTRACT.test(haystack)) {
    return { category: "Legal", score: Math.max(scores.Legal, 1) };
  }

  if (isLegalSignal(haystack)) {
    return { category: "Legal", score: Math.max(scores.Legal, 1) };
  }

  if (isCommercialSignal(haystack)) {
    return { category: "Commercial", score: Math.max(scores.Commercial, 1) };
  }

  if (anyMatch(TECHNICAL_STACK, haystack)) {
    // Stack terms pull the sentence to Technical, unless it explicitly asks for
    // evidence of past performance (case study, references, track record, a
    // certification), then the subject is still the bidder's record.
    return anyMatch(EXPERIENCE_ANCHORS, haystack)
      ? { category: "Experience", score: Math.max(scores.Experience, 1) }
      : { category: "Technical", score: Math.max(scores.Technical, 1) };
  }

  const max = Math.max(...CATEGORIES.map((category) => scores[category]));
  if (max === 0) return { category: "Technical", score: 0 };
  const best = PRIORITY.find((category) => scores[category] === max) ?? "Technical";

  return { category: best, score: max };
}
