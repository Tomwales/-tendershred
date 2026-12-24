/**
 * Text normalisation for the matcher.
 *
 * Everything here is a fixed, ordered set of rules, no randomness, no model.
 * The goal is that "Data Protection" in a requirement and "GDPR / data-protection"
 * in an evidence item collapse onto the same term.
 */

/** Words that carry no matching signal in tender prose. */
const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "nor", "but", "if", "then", "than", "so",
  "of", "to", "in", "on", "at", "by", "for", "with", "from", "into", "onto",
  "about", "over", "under", "per", "via", "as", "is", "are", "was", "were",
  "be", "been", "being", "am", "do", "does", "did", "done", "have", "has",
  "had", "having", "it", "its", "this", "that", "these", "those", "there",
  "their", "they", "them", "we", "our", "us", "you", "your", "i", "he", "she",
  "his", "her", "who", "whom", "which", "what", "when", "where", "how", "why",
  "all", "any", "both", "each", "either", "every", "some", "such", "no", "not",
  "only", "own", "same", "other", "more", "most", "much", "many", "very",
  "also", "well", "just", "within", "without", "upon", "across", "between",
  // Tender boilerplate: present in almost every row and every body, so it
  // would inflate every score equally and tell the reader nothing.
  "shall", "must", "should", "will", "would", "can", "could", "may", "might",
  "require", "requires", "required", "requirement", "requirements", "mandatory",
  "desirable", "preferred", "preferably", "supplier", "suppliers", "bidder",
  "bidders", "tender", "tenderer", "tenderers", "offeror", "contractor",
  "provide", "provides", "provided", "providing", "submit", "submits",
  "submitted", "submission", "include", "includes", "included", "including",
  "ensure", "ensures", "ensuring", "describe", "describes", "outline",
  "detail", "details", "state", "confirm", "demonstrate", "demonstrates",
  "give", "show", "evidence", "evidenced", "response", "respond", "bid",
  "bidding", "procurement", "authority", "organisation", "organization",
  "company", "able", "need", "needs", "needed", "make", "makes", "made",
  "using", "use", "used", "accordance", "respect", "regard", "regards",
  "section", "schedule", "clause", "appendix", "annex", "page", "word",
  "words", "maximum", "minimum", "least",
]);

/** Multi-word phrases folded to one term before tokenising. */
const PHRASES: [RegExp, string][] = [
  [/\bsingle[\s-]*sign[\s-]*on\b/gi, " sso "],
  [/\bdata[\s-]*protection\b/gi, " dataprotection "],
  [/\bcase[\s-]*management\b/gi, " casemanagement "],
  [/\bcase[\s-]*stud(?:y|ies)\b/gi, " casestudy "],
  [/\bdisaster[\s-]*recovery\b/gi, " disasterrecovery "],
  [/\bmachine[\s-]*learning\b/gi, " machinelearning "],
  [/\bartificial[\s-]*intelligence\b/gi, " ai "],
  [/\bhelp[\s-]*desk\b/gi, " helpdesk "],
  [/\bsingle[\s-]*tenan(?:t|cy)\b/gi, " singletenant "],
  [/\bmulti[\s-]*tenan(?:t|cy)\b/gi, " multitenant "],
  [/\bthird[\s-]*party\b/gi, " thirdparty "],
];

/** Single tokens that mean the same thing as another token. */
const ALIASES: Record<string, string> = {
  gdpr: "dataprotection",
  dpa: "dataprotection",
  saml: "sso",
  oidc: "sso",
  oauth: "sso",
  multifactor: "mfa",
  twofactor: "mfa",
  iso27001: "iso27001",
  "27001": "iso27001",
  "9001": "iso9001",
  encryption: "encrypt",
  encrypted: "encrypt",
  encrypting: "encrypt",
  accessibility: "accessib",
  accessible: "accessib",
  pricing: "price",
  prices: "price",
  priced: "price",
  costing: "cost",
  costs: "cost",
  fees: "fee",
  references: "reference",
  referee: "reference",
  referees: "reference",
  certification: "certif",
  certifications: "certif",
  certified: "certif",
  certificate: "certif",
  accreditations: "accredit",
  accredited: "accredit",
  integration: "integrat",
  integrations: "integrat",
  integrated: "integrat",
  integrate: "integrat",
  migrating: "migrat",
  migration: "migrat",
  migrations: "migrat",
  scalable: "scal",
  scalability: "scal",
  scaling: "scal",
  availability: "availab",
  uptime: "availab",
  hosted: "host",
  hosting: "host",
  cloud: "host",
  software: "platform",
  application: "platform",
  system: "platform",
  systems: "platform",
};

/** A gentle, deterministic stemmer, enough to fold plurals and -ing forms. */
function stem(word: string): string {
  if (word.length > 5 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 6 && word.endsWith("ing")) return word.slice(0, -3);
  if (word.length > 5 && word.endsWith("ed")) return word.slice(0, -2);
  if (word.length > 5 && word.endsWith("ly")) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

/** Normalise one token: alias first, then stem, then alias again. */
export function normaliseToken(raw: string): string {
  const lower = raw.toLowerCase();
  const alias = ALIASES[lower];
  if (alias) return alias;
  const stemmed = stem(lower);
  return ALIASES[stemmed] ?? stemmed;
}

/**
 * Split text into normalised terms.
 *
 * Digits are kept (ISO 27001, WCAG 2.2, 500 users all matter), stopwords and
 * one-letter fragments are dropped, and duplicates are removed in first-seen
 * order so the output is stable.
 */
export function tokenize(text: string): string[] {
  let prepared = text;
  for (const [re, replacement] of PHRASES) prepared = prepared.replace(re, replacement);

  const seen = new Set<string>();
  const out: string[] = [];
  for (const piece of prepared.toLowerCase().split(/[^a-z0-9]+/)) {
    if (piece.length < 2) continue;
    if (STOPWORDS.has(piece)) continue;
    const term = normaliseToken(piece);
    if (term.length < 2 || STOPWORDS.has(term)) continue;
    if (seen.has(term)) continue;
    seen.add(term);
    out.push(term);
  }
  return out;
}

/** Terms in order, with repeats kept, used for phrase (bigram) matching. */
export function tokenSequence(text: string): string[] {
  let prepared = text;
  for (const [re, replacement] of PHRASES) prepared = prepared.replace(re, replacement);
  const out: string[] = [];
  for (const piece of prepared.toLowerCase().split(/[^a-z0-9]+/)) {
    if (piece.length < 2 || STOPWORDS.has(piece)) continue;
    const term = normaliseToken(piece);
    if (term.length < 2 || STOPWORDS.has(term)) continue;
    out.push(term);
  }
  return out;
}
