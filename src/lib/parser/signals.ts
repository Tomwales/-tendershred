/**
 * Potential dealbreakers and trigger keywords.
 *
 * Both are fixed rule tables over the requirement's own quote, no model, no
 * network, no context beyond the sentence. A hit is recorded with the phrase
 * that fired it, so a bid manager can see why a row was flagged and check the
 * wording themselves. The quote itself is never altered: trigger keywords are
 * stored as character offsets only.
 */

import { isExemptionWording, isNonDisqualifyingWording } from "./classify";
import type { TriggerKeyword } from "./types";

/* ------------------------------------------------------------------ */
/* Trigger keywords                                                    */
/* ------------------------------------------------------------------ */

/** Month names, long and short, as they appear in a date phrase. */
const MONTH =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

/** A calendar date a "by …" phrase can carry. */
const DATE_PHRASE = [
  String.raw`\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?${MONTH}\s*,?\s*\d{4}`,
  String.raw`${MONTH}\s+\d{1,2}(?:st|nd|rd|th)?\s*,?\s*\d{4}`,
  String.raw`\d{4}-\d{2}-\d{2}`,
  String.raw`\d{1,2}[/.]\d{1,2}[/.]\d{2,4}`,
].join("|");

/**
 * The fixed trigger list. Each pattern is global so every occurrence in the
 * quote is found, in document order.
 */
const TRIGGER_PATTERNS: RegExp[] = [
  /\bshall\b/gi,
  /\bmust\b/gi,
  /\bmandatory\b/gi,
  /\bminimum\b/gi,
  /\bno\s+more\s+than\b/gi,
  /\bmaximum\b/gi,
  /\bat\s+least\b/gi,
  new RegExp(String.raw`\bby\s+(?:${DATE_PHRASE})`, "gi"),
  /\bwithin\s+\d{1,3}\s+(?:working\s+|business\s+|calendar\s+)?(?:days?|weeks?|months?)\b/gi,
];

/**
 * Every trigger phrase in a quote, with character offsets into that quote.
 * Offsets are the only thing stored, so the verbatim text stays byte-identical
 * for export and copy.
 */
export function extractTriggers(quote: string): TriggerKeyword[] {
  const found: TriggerKeyword[] = [];

  for (const pattern of TRIGGER_PATTERNS) {
    for (const match of quote.matchAll(pattern)) {
      if (match.index === undefined) continue;
      found.push({
        phrase: match[0],
        start: match.index,
        end: match.index + match[0].length,
      });
    }
  }

  // Document order; a longer phrase wins where two start at the same place.
  found.sort((a, b) => a.start - b.start || b.end - a.end);

  const triggers: TriggerKeyword[] = [];
  for (const hit of found) {
    const last = triggers[triggers.length - 1];
    if (last && hit.start < last.end) continue;
    triggers.push(hit);
  }
  return triggers;
}

/* ------------------------------------------------------------------ */
/* Potential dealbreakers                                              */
/* ------------------------------------------------------------------ */

export interface DealbreakerRule {
  /** What kind of disqualifier this is, the start of the reason string. */
  kind: string;
  /** Fires only on the requirement's own quote. */
  re: RegExp;
}

/**
 * The fixed potential-dealbreaker table, strongest evidence first. A row is
 * flagged when one of these fires, and the reason names the phrase that did it.
 *
 * Deliberately conservative: a hit needs the phrase in the requirement's own
 * quote, so nothing is inferred from neighbouring rows or the document title.
 * Accessibility/WCAG wording and "comply with the Regulations" are not here:
 * they are requirements on the solution, not proof the bid can be thrown out.
 * Nor is negated wording: see `detectDealbreaker`.
 */
export const DEALBREAKER_RULES: readonly DealbreakerRule[] = [
  // Certifications and standards.
  { kind: "Certification or standard", re: /\bISO\s*27001(?::\d{4})?\b/i },
  { kind: "Certification or standard", re: /\bISO\s*9001(?::\d{4})?\b/i },
  { kind: "Certification or standard", re: /\bCyber\s*Essentials(?:\s+Plus)?\b/i },
  { kind: "Certification or standard", re: /\bSOC\s*2(?:\s+Type\s*(?:I|II|1|2))?\b/i },
  { kind: "Certification or standard", re: /\bGDPR\b/i },
  { kind: "Accreditation", re: /\baccredit(?:ed|ation|ations)\b/i },

  // Financial and insurance minimums.
  {
    kind: "Insurance minimum",
    re: /\b(?:indemnity|professional\s+indemnity|public\s+liability|employers?['’]?\s*liability|cyber)\s+insurance\b/i,
  },
  { kind: "Insurance minimum", re: /\binsurance\s+cover\s+of\b/i },
  { kind: "Turnover minimum", re: /\b(?:minimum|annual|required|average)\s+turnover\b/i },
  {
    kind: "Turnover minimum",
    re: /\bturnover\s+of\s+(?:at\s+least\s+|not\s+less\s+than\s+|no\s+less\s+than\s+)?[£$€]\s?\d/i,
  },
  {
    kind: "Financial threshold",
    re: /\b(?:minimum|at\s+least|not\s+less\s+than|no\s+less\s+than|threshold\s+of|in\s+excess\s+of|exceeding)\b[^.!?]{0,40}?[£$€]\s?\d/i,
  },
  {
    kind: "Financial threshold",
    re: /[£$€]\s?\d[\d,]*(?:\.\d+)?\s*(?:million|billion|m|k)?\s*(?:minimum|or\s+more|or\s+above|or\s+greater)/i,
  },

  // Hard deadlines and pass/fail phrasing.
  { kind: "Pass/fail wording", re: /\bmust\s+hold\b/i },
  { kind: "Pass/fail wording", re: /\bmandatory\b/i },
  { kind: "Pass/fail wording", re: /\b(?:will|shall|may)\s+be\s+disqualified\b/i },
  { kind: "Pass/fail wording", re: /\bdisqualif(?:y|ies|ied|ication)\b/i },
  {
    kind: "Years-of-experience minimum",
    re: /\b(?:minimum|at\s+least|no\s+less\s+than|not\s+less\s+than)\s+(?:of\s+)?\d{1,2}\s+years?\b/i,
  },
  {
    kind: "Hard submission deadline",
    re: /\b(?:must|shall)\s+be\s+(?:submitted|received|returned|delivered|lodged)\s+(?:by|before|no\s+later\s+than)\b/i,
  },
  {
    kind: "Hard submission deadline",
    re: /\b(?:late|overdue)\s+(?:submissions?|tenders?|bids?|responses?)\s+(?:will|shall)\s+(?:not\s+be|be)\b/i,
  },

  // A prohibition on the bidder is a valid negative obligation and a risk: it
  // limits how the work can be delivered rather than excusing the bidder.
  {
    kind: "Subcontracting restriction",
    re: /\b(?:shall|must|may|will)\s+not\s+sub-?contract\b|\b(?:cannot|can\s+not|is\s+not\s+permitted\s+to|are\s+not\s+permitted\s+to|is\s+prohibited\s+from|are\s+prohibited\s+from)\s+(?:\w+\s+){0,2}sub-?contract/i,
  },
];

export interface Dealbreaker {
  potentialDealbreaker: boolean;
  /** Names the phrase that fired, e.g. `Certification or standard: "ISO 27001"`. */
  reason: string | null;
}

/**
 * Does this quote hit the potential-dealbreaker table, and on which phrase?
 *
 * A potential dealbreaker needs non-negated bidder/supplier risk wording. A
 * quote that exempts the bidder ("shall not be required to hold ISO 27001") or
 * says the matter is not a disqualifier ("will not be a cause for
 * disqualification") raises nothing, however many trigger words it contains.
 * A prohibition on the bidder ("must not subcontract") is not an exemption and
 * still raises the flag.
 */
export function detectDealbreaker(quote: string): Dealbreaker {
  if (isExemptionWording(quote) || isNonDisqualifyingWording(quote)) {
    return { potentialDealbreaker: false, reason: null };
  }
  for (const rule of DEALBREAKER_RULES) {
    const match = rule.re.exec(quote);
    if (!match) continue;
    return {
      potentialDealbreaker: true,
      reason: `${rule.kind}: "${match[0].replace(/\s+/g, " ").trim()}"`,
    };
  }
  return { potentialDealbreaker: false, reason: null };
}
