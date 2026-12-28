/**
 * Requirement typing: what kind of requirement a sentence is, who it binds,
 * whether it is positive, a prohibition or an exemption, what response it asks
 * for, and why the rules said so.
 *
 * Fixed wording rules only: no model, no network, no context beyond the
 * sentence. Every verdict carries the phrase that fired it, so a bid manager
 * can read the reason and check the wording themselves.
 */

import { isSubmissionDeadline } from "./detect";
import type {
  Actor,
  EvaluationCriterion,
  ExtractionReason,
  Obligation,
  Polarity,
  RequirementType,
  ResponseType,
} from "./types";

/* ------------------------------------------------------------------ */
/* Evaluation criteria and weights                                     */
/* ------------------------------------------------------------------ */

/** Criterion names a tender uses for scored evaluation. A bare percentage is
 * only read as a weight when the wording around it names one of these. */
const CRITERIA_VOCAB = [
  "technical",
  "price",
  "cost",
  "commercial",
  "quality",
  "social value",
  "sustainability",
  "environmental",
  "environment",
  "experience",
  "methodology",
  "approach",
  "delivery",
  "past performance",
  "track record",
  "innovation",
  "presentation",
  "interview",
  "workforce",
  "skills",
  "management",
  "capability",
  "references",
  "health and safety",
  "community",
  "programme",
  "understanding",
  "service",
  "solution",
  "support",
  "implementation",
  "mobilisation",
  "mobilization",
  "risk",
  "warranty",
];

/** Words that sit between a criterion name and its percentage. */
const JOINER_WORDS =
  "and|or|the|a|an|for|of|with|to|on|in|is|are|be|at|by|as|its|their|this|that|will|shall|would|can|may|has|have|weighted|weighting|weight|worth|carries|carry|accounts?|given|allocated|assigned|applied";

const TRAILING_JOINERS = new RegExp(`(?:^|\\s)(?:${JOINER_WORDS})$`, "i");

function stripTrailingJoiners(text: string): string {
  let out = text;
  for (let i = 0; i < 8; i += 1) {
    const next = out.replace(/[\s:=–—,-]+$/i, "").replace(TRAILING_JOINERS, "");
    if (next === out) break;
    out = next;
  }
  return out.replace(/[\s:=–—,-]+$/i, "");
}

function cleanCriterionName(raw: string): string | null {
  let words = raw.trim().split(/\s+/).filter(Boolean);
  while (words.length > 0 && TRAILING_JOINERS.test(` ${words[0]}`)) words = words.slice(1);
  while (words.length > 0 && TRAILING_JOINERS.test(` ${words[words.length - 1]}`)) {
    words = words.slice(0, -1);
  }
  if (words.length === 0 || words.length > 4) return null;
  const phrase = words.join(" ").replace(/[^A-Za-z&/ -]/g, "").trim();
  if (phrase.length < 3) return null;
  const lower = phrase.toLowerCase();
  if (!CRITERIA_VOCAB.some((term) => lower.includes(term))) return null;
  return `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)}`;
}

const NAME_WORDS = String.raw`[A-Za-z][A-Za-z&/'-]*(?:\s+[A-Za-z][A-Za-z&/'-]*){0,3}`;

interface NameHit {
  name: string;
  /** Offset of the name inside the segment searched. */
  offset: number;
  length: number;
}

/** The criterion name written just before a percentage: "Technical 60%". */
function nameBefore(segment: string): NameHit | null {
  const trimmed = stripTrailingJoiners(segment);
  const m = new RegExp(`(${NAME_WORDS})\\s*$`).exec(trimmed);
  if (!m || m.index === undefined) return null;
  const name = cleanCriterionName(m[1]);
  if (!name) return null;
  const offset = m.index + m[0].length - m[1].length;
  return { name, offset, length: m[1].length };
}

/** The criterion name written just after a percentage: "60% technical". */
function nameAfter(segment: string): NameHit | null {
  const leading = /^[\s:=–—,-]*/.exec(segment)?.[0].length ?? 0;
  const rest = segment.slice(leading);
  const m = new RegExp(`^(${NAME_WORDS})`).exec(rest);
  if (!m) return null;
  const name = cleanCriterionName(m[1]);
  if (!name) return null;
  return { name, offset: leading, length: m[1].length };
}

/**
 * Every "criterion N%" or "N% criterion" phrase in a text, in document order.
 *
 * One style is picked per text from the first percentage that names a
 * criterion: tenders write either "Technical 60%, price 40%" or "60% technical,
 * 40% price", never both in one sentence, and reading the second percentage in
 * the wrong direction would hand 40% to the criterion that has 60%.
 */
export function extractEvaluationCriteria(text: string): EvaluationCriterion[] {
  const out: EvaluationCriterion[] = [];
  const seen = new Set<string>();
  let style: "before" | "after" | null = null;
  let prevEnd = 0;
  const pct = /(\d{1,3}(?:\.\d+)?)\s*%/g;
  let m: RegExpExecArray | null;

  while ((m = pct.exec(text)) !== null) {
    const weight = Number(m[1]);
    const start = m.index;
    const end = start + m[0].length;
    const segStart = prevEnd;
    const beforeSegment = text.slice(segStart, start);
    const afterSegment = text.slice(end, end + 60);
    prevEnd = end;
    if (!Number.isFinite(weight) || weight <= 0 || weight > 100) continue;

    const before = nameBefore(beforeSegment);
    const after = nameAfter(afterSegment);
    if (style === null) style = before ? "before" : after ? "after" : null;
    const chosen =
      style === "before"
        ? (before ?? after)
        : style === "after"
          ? (after ?? before)
          : null;
    if (!chosen) continue;

    const key = chosen.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const rawStart = chosen === before ? segStart + chosen.offset : start;
    const rawEnd = chosen === before ? end : end + chosen.offset + chosen.length;
    out.push({
      name: chosen.name,
      weight,
      raw: text.slice(rawStart, rawEnd).replace(/\s+/g, " ").trim(),
    });
  }

  return out;
}

/* ------------------------------------------------------------------ */
/* Actor                                                               */
/* ------------------------------------------------------------------ */

const AUTHORITY_NOUNS =
  "contracting\\s+authority|procuring\\s+entity|authority|government|ministry|department|agency|council|university|college|committee|board";
const BUYER_NOUNS = "buyer|purchaser|client|employer|owner|commissioner|contracting\\s+body";
const BIDDER_NOUNS = "bidders?|tenderers?|proposers?|respondents?|applicants?|offerors?";
const SUPPLIER_NOUNS =
  "suppliers?|contractors?|service\\s+provider|provider|vendor|seller|operator|consultant";
const SOLUTION_NOUNS =
  "solution|system|platform|service|software|product|application|portal|website|helpdesk|tool";

const subjectRe = (nouns: string) =>
  new RegExp(`^(?:(?:the|a|an|each|every|all|any)\\s+)?(?:${nouns})(?:'s|’s)?\\b`, "i");

const AUTHORITY_SUBJECT = subjectRe(AUTHORITY_NOUNS);
const BUYER_SUBJECT = subjectRe(BUYER_NOUNS);
const BIDDER_SUBJECT = subjectRe(BIDDER_NOUNS);
const SUPPLIER_SUBJECT = subjectRe(SUPPLIER_NOUNS);
const SOLUTION_SUBJECT = subjectRe(SOLUTION_NOUNS);

const PASSIVE_BY = /\bby\s+(?:the\s+)?(contracting\s+authority|procuring\s+entity|authority|buyer|purchaser|client|employer|council|university|college)\b/i;

/** Who the sentence binds, read from its subject (or a passive "by …"). */
export function detectActor(quote: string): Actor {
  const head = quote.trim();
  if (AUTHORITY_SUBJECT.test(head)) return "authority";
  if (BUYER_SUBJECT.test(head)) return "buyer";
  if (BIDDER_SUBJECT.test(head)) return "bidder";
  if (SUPPLIER_SUBJECT.test(head) || SOLUTION_SUBJECT.test(head)) return "supplier";
  if (PASSIVE_BY.test(quote)) return "authority";
  return "none";
}

/* ------------------------------------------------------------------ */
/* Polarity                                                            */
/* ------------------------------------------------------------------ */

/** Wording that exempts the bidder from a requirement. */
const EXEMPTION_PATTERNS: RegExp[] = [
  /\b(?:shall|will|would|is|are|does|do)\s+not\s+(?:be\s+)?(?:required|obliged|obligated|expected|necessary)\b/i,
  /\bnot\s+required\s+to\b/i,
  /\b(?:shall|will|does|do)\s+not\s+(?:need|have)\s+to\b/i,
  /\bneed\s+not\b/i,
  /\bno\s+(?:requirement|obligation|need)\s+(?:to|for)\b/i,
  /\b(?:is|are)\s+not\s+(?:mandatory|compulsory|a\s+requirement)\b/i,
  /\bnot\s+(?:mandatory|compulsory)\b/i,
  /\bexempt(?:ed|ion)?\s+from\b/i,
];

/** Wording that says a matter does NOT disqualify a bid. */
const NON_DISQUALIFYING_PATTERNS: RegExp[] = [
  /\b(?:shall|will|would|does|do|is|are)\s+not\s+(?:be\s+)?(?:a\s+)?(?:cause|ground|reason|basis)\s+for\s+(?:disqualification|exclusion|rejection|elimination)\b/i,
  /\bnot\s+(?:be\s+)?(?:a\s+)?(?:cause|ground|reason|basis)\s+for\s+(?:disqualification|exclusion|rejection|elimination)\b/i,
  /\b(?:shall|will|would|does|do)\s+not\s+(?:disqualif\w*|exclud\w*|reject\w*|preclude\w*)\b/i,
  /\b(?:will|shall)\s+not\s+be\s+(?:considered\s+)?(?:non-?responsive|non-?compliant)\b/i,
  /\b(?:does|do|will)\s+not\s+(?:render|make)\s+.{0,40}\b(?:non-?responsive|ineligible|disqualified)\b/i,
];

/** Prohibition wording: a valid negative obligation on the bidder. */
const PROHIBITION_PATTERNS: RegExp[] = [
  /\b(?:shall|must|will|may)\s+not\b/i,
  /\b(?:cannot|can\s+not)\b/i,
  /\b(?:is|are)\s+not\s+(?:permitted|allowed|entitled)\s+to\b/i,
  /\bprohibited\s+from\b/i,
  /\bnot\s+(?:permitted|allowed)\b/i,
  /\b(?:shall|must)\s+not\s+be\s+(?:submitted|included|accepted|used)\b/i,
];

function firstMatch(patterns: readonly RegExp[], text: string): string | null {
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) return m[0].replace(/\s+/g, " ").trim();
  }
  return null;
}

/** True when the wording exempts the bidder from a requirement. */
export function isExemptionWording(quote: string): boolean {
  return firstMatch(EXEMPTION_PATTERNS, quote) !== null;
}

/** True when the wording says the matter is not a disqualifier. */
export function isNonDisqualifyingWording(quote: string): boolean {
  return firstMatch(NON_DISQUALIFYING_PATTERNS, quote) !== null;
}

export function detectPolarity(quote: string): Polarity {
  if (isExemptionWording(quote)) return "exempt";
  if (isNonDisqualifyingWording(quote)) return "exempt";
  if (firstMatch(PROHIBITION_PATTERNS, quote) !== null) return "negative";
  return "positive";
}

/* ------------------------------------------------------------------ */
/* Requirement type                                                    */
/* ------------------------------------------------------------------ */

const EVALUATION_STRONG =
  /\b(?:(?:will|shall|may|must|is\s+to)\s+be\s+(?:evaluated|scored|assessed|weighted|marked)|(?:evaluated|scored|assessed|weighted|marked)\s+(?:on|against|out\s+of|using))\b/i;
const EVALUATION_WEAK =
  /\b(?:evaluation\s+criteria|award\s+criteria|evaluation\s+matrix|scoring\s+matrix|technical\s+score|price\s+score|quality\s+score|weighting\s+(?:of|for))\b/i;

const OPTIONAL_MAY =
  /\b(?:may|might|can)\s+(?:submit|provide|request|attend|offer|include|propose|ask|raise|choose|opt|seek|send|upload|attach|append|supply)\b/i;
const OPTIONAL_WORDING =
  /\b(?:optional|at\s+(?:the\s+|its\s+)?(?:bidder|supplier|tenderer)(?:'s|’s)?\s+discretion|if\s+(?:you|the\s+bidder|the\s+supplier|the\s+tenderer)\s+(?:wish|wishes|choose|chooses)|not\s+compulsory)\b/i;

const EVIDENCE_NOUNS =
  "evidence|proof|references?|referees?|certificates?|certified\\s+cop(?:y|ies)|accreditations?|registration\\s+(?:certificate|documents?)|insurance\\s+certificate|financial\\s+statements?|audited\\s+accounts|curriculum\\s+vitae|cvs?|testimonials?|completion\\s+certificate|supporting\\s+documents?|certificate\\s+of\\s+incorporation|tax\\s+clearance|bank\\s+statement|licen[cs]es?";
const EVIDENCE_PROVIDE = new RegExp(
  `\\b(?:provide|submit|attach|supply|include|enclose|send|furnish|upload|present)\\b[^.]{0,60}\\b(?:${EVIDENCE_NOUNS})\\b`,
  "i",
);
const EVIDENCE_COUNT = /\b(?:two|three|four|five|six|\d{1,2})\s+(?:references|referees|copies|certificates|case\s+studies)\b/i;
const EVIDENCE_OF = /\b(?:evidence|proof)\s+of\b/i;
const EVIDENCE_DEMONSTRATE =
  /\bdemonstrat(?:e|es|ing)\b[^.]{0,40}\b(?:experience|track\s+record|track-record|capability|delivery|competence|compliance)\b/i;

const NARRATIVE_VERB =
  /\b(?:describe|explain|outline|detail|set\s+out|tell\s+us|narrate|summarise|summarize|comment\s+on|state\s+how)\b/i;
const NARRATIVE_NOUN =
  /\b(?:method\s+statement|written\s+(?:response|answer|submission|statement)|your\s+approach|narrative|essay|technical\s+response|quality\s+response|case\s+study|supporting\s+statement|response\s+to\s+(?:the\s+)?(?:question|requirement))\b/i;

const SUBMISSION_WORDING =
  /\b(?:submitt\w*|upload\w*|lodg\w*|tender\s+return|bid\s+return|portal|sealed\s+envelope|hard\s+cop(?:y|ies)|electronic\s+submission|number\s+of\s+copies|marked\s+(?:clearly\s+)?with|late\s+(?:submissions?|tenders?|bids?|responses?))\b/i;
const SUBMISSION_OBJECT =
  /\b(?:tender|tenders|bid|bids|proposal|proposals|response|responses|quotation|quotations|questions?|quer(?:y|ies)|form|forms|document|documents|schedule|schedules|return|returns|envelope|portal|copy|copies)\b/i;

const CONTRACTUAL_WORDING =
  /\b(?:the\s+contract|this\s+contract|the\s+agreement|the\s+conditions\s+of\s+contract)\s+(?:will|shall)\s+be\b|\bgoverned\s+by\s+(?:the\s+)?(?:law|laws)\b|\b(?:payment|payments|invoices?)\s+(?:will|shall)\s+be\s+(?:made|paid|settled)\b|\bwill\s+be\s+paid\s+within\b|\bpaid\s+within\s+\d+\s+days\b/i;

function isSubmissionWording(quote: string): boolean {
  if (isSubmissionDeadline(quote)) return true;
  if (SUBMISSION_WORDING.test(quote) && SUBMISSION_OBJECT.test(quote)) return true;
  return false;
}

export interface RequirementInput {
  quote: string;
  obligation: Obligation;
  wordLimit: number | null;
}

export interface RequirementClassification {
  requirementType: RequirementType;
  actor: Actor;
  polarity: Polarity;
  responseType: ResponseType;
  extractionReason: ExtractionReason;
  evaluationCriteria: EvaluationCriterion[];
}

const QUOTE_CHARS = 60;

function clip(phrase: string): string {
  return phrase.length > QUOTE_CHARS ? `${phrase.slice(0, QUOTE_CHARS - 1)}…` : phrase;
}

/**
 * Classify one sentence: type, actor, polarity, response type and the reason
 * the rule fired. First matching rule wins, in the order below.
 */
export function classifyRequirement(input: RequirementInput): RequirementClassification {
  const quote = input.quote;
  const evaluationCriteria = extractEvaluationCriteria(quote);
  let actor = detectActor(quote);
  const polarity = detectPolarity(quote);

  const finish = (
    requirementType: RequirementType,
    reason: ExtractionReason,
  ): RequirementClassification => {
    const responseType: ResponseType =
      requirementType === "narrative response"
        ? "narrative"
        : requirementType === "evidence response"
          ? "evidence"
          : "none";
    if (
      actor === "none" &&
      (requirementType === "submission instruction" ||
        requirementType === "narrative response" ||
        requirementType === "evidence response" ||
        requirementType === "optional action")
    ) {
      actor = "bidder";
    }
    return {
      requirementType,
      actor,
      polarity,
      responseType,
      extractionReason: reason,
      evaluationCriteria,
    };
  };

  // 1. Exemption: "shall not be required to", "need not", "exempt from".
  const exemption = firstMatch(EXEMPTION_PATTERNS, quote);
  if (exemption) {
    return finish("exemption", {
      code: "exemption-wording",
      text: `Exemption wording: "${exemption}".`,
    });
  }

  // 2. A statement that something is not a disqualifier.
  const nonDisq = firstMatch(NON_DISQUALIFYING_PATTERNS, quote);
  if (nonDisq) {
    return finish("informational clause", {
      code: "non-disqualifying",
      text: `States the matter is not a disqualifier: "${nonDisq}".`,
    });
  }

  // 3. Evaluation criteria and weights.
  const evaluationStrong = EVALUATION_STRONG.exec(quote);
  const evaluationWeak = EVALUATION_WEAK.exec(quote);
  const buyerActor = actor === "buyer" || actor === "authority";
  if (evaluationStrong || evaluationCriteria.length > 0 || (evaluationWeak && !buyerActor)) {
    const phrase =
      evaluationStrong?.[0] ??
      evaluationCriteria[0]?.raw ??
      evaluationWeak?.[0] ??
      "evaluation criteria";
    return finish("evaluation criterion", {
      code: "evaluation-criterion",
      text: `Evaluation wording: "${phrase.replace(/\s+/g, " ").trim()}".`,
    });
  }

  // 4. Buyer / authority obligation: "The Authority will provide…".
  if (buyerActor) {
    const subject =
      new RegExp(`^(?:(?:the|a|an|each|every|all|any)\\s+)?(?:${AUTHORITY_NOUNS}|${BUYER_NOUNS})`, "i").exec(
        quote.trim(),
      )?.[0] ?? (actor === "authority" ? "the authority" : "the buyer");
    return finish("buyer obligation", {
      code: "buyer-obligation",
      text: `The ${actor} is the actor: "${clip(subject.trim())}".`,
    });
  }

  // 5. Optional action: "Bidders may submit questions…".
  const optional = firstMatch([OPTIONAL_MAY, OPTIONAL_WORDING], quote);
  if (optional) {
    return finish("optional action", {
      code: "optional-action",
      text: `Permissive wording: "${optional}".`,
    });
  }

  // 6. Evidence response: references, certificates, proof.
  const evidence = firstMatch(
    [EVIDENCE_PROVIDE, EVIDENCE_COUNT, EVIDENCE_OF, EVIDENCE_DEMONSTRATE],
    quote,
  );
  if (evidence) {
    return finish("evidence response", {
      code: "evidence-response",
      text: `Asks for evidence: "${clip(evidence)}".`,
    });
  }

  // 7. Narrative response: describe / explain, a method statement, a word limit.
  const narrative = firstMatch([NARRATIVE_VERB, NARRATIVE_NOUN], quote);
  if (narrative || input.wordLimit !== null) {
    return finish("narrative response", {
      code: narrative ? "narrative-wording" : "narrative-word-limit",
      text: narrative
        ? `Asks for a written answer: "${clip(narrative)}".`
        : `Word limit stated: "${clip(`${input.wordLimit} words`)}".`,
    });
  }

  // 8. Submission instruction: how and by when the bid is handed over.
  if (isSubmissionWording(quote)) {
    const phrase = SUBMISSION_WORDING.exec(quote)?.[0] ?? "submission deadline";
    return finish("submission instruction", {
      code: "submission-instruction",
      text: `Submission wording: "${clip(phrase)}".`,
    });
  }

  // 9. Contract and payment terms: statements, not writing work.
  const contractual = CONTRACTUAL_WORDING.exec(quote);
  if (contractual) {
    return finish("informational clause", {
      code: "contractual-terms",
      text: `Contract or payment term: "${clip(contractual[0])}".`,
    });
  }

  // 10. Everything else binds the supplier.
  if (polarity === "negative") {
    const prohibition = firstMatch(PROHIBITION_PATTERNS, quote) ?? "not";
    return finish("supplier obligation", {
      code: "supplier-prohibition",
      text: `Prohibition wording: "${prohibition}".`,
    });
  }
  return finish("supplier obligation", {
    code: "supplier-obligation",
    text: `Obligation wording: "${clip(quote)}".`,
  });
}

/**
 * True when the row asks for prose a person has to write. Only these rows
 * count toward the writing-effort estimate.
 */
export function isNarrativeResponse(input: {
  requirementType?: RequirementType;
  responseType?: ResponseType;
}): boolean {
  if (input.responseType) {
    return input.responseType === "narrative" && input.requirementType !== "evidence response";
  }
  return input.requirementType === "narrative response";
}
