/**
 * The coverage scorer: how well does one requirement row match the evidence
 * library?
 *
 * Two deterministic signals are blended:
 *   1. keyword overlap, normalised terms shared by the requirement and the
 *      evidence item, weighted towards title and tags, with a small bonus when
 *      a two-word phrase from the requirement appears intact;
 *   2. category signal, what kind of proof point it is (a case study speaks to
 *      Experience, a policy to Legal) plus how many words from that category's
 *      vocabulary the item uses.
 *
 * A row with no shared keyword scores 0 however well its type fits: type alone
 * is not coverage.
 */

import type { Category } from "~/lib/parser/types";
import type { EvidenceType } from "~/lib/store/types";
import { tokenSequence, tokenize } from "./tokenize";
import type { EvidenceLike, MatchResult, RequirementLike } from "./types";

/** Below this a row counts as uncovered, the item is not named on the row. */
export const COVER_THRESHOLD = 25;

/** Weighting of the two components in the final 0–100 score. */
const KEYWORD_WEIGHT = 0.78;
const CATEGORY_WEIGHT = 0.22;

/** How much each evidence type speaks to each requirement category. */
const TYPE_AFFINITY: Record<EvidenceType, Record<Category, number>> = {
  "case-study": { Technical: 0.4, Commercial: 0.25, Legal: 0.15, Experience: 0.9 },
  certification: { Technical: 0.6, Commercial: 0.2, Legal: 0.6, Experience: 0.55 },
  policy: { Technical: 0.35, Commercial: 0.2, Legal: 0.95, Experience: 0.25 },
  other: { Technical: 0.3, Commercial: 0.3, Legal: 0.3, Experience: 0.3 },
};

/** Vocabulary that signals each category. Terms are post-normalisation. */
const CATEGORY_SIGNALS: Record<Category, string[]> = {
  Technical: [
    "api", "encrypt", "host", "platform", "integrat", "sso", "availab", "sla",
    "scal", "backup", "recovery", "monitor", "accessib", "wcag", "network",
    "security", "patch", "database", "migrat", "helpdesk", "support", "tenant",
  ],
  Commercial: [
    "price", "cost", "fee", "rate", "invoice", "payment", "budget", "discount",
    "renewal", "indexation", "licence", "license", "subscription", "tco", "roi",
    "sav", "commercial", "margin",
  ],
  Legal: [
    "dataprotection", "liability", "indemnity", "insurance", "confidentiality",
    "warranty", "breach", "audit", "governance", "jurisdiction", "iso27001",
    "iso9001", "compliance", "subprocessor", "retention", "termination", "law",
  ],
  Experience: [
    "reference", "casestudy", "track", "record", "sector", "client", "customer",
    "deliver", "delivery", "similar", "comparable", "certif", "accredit",
    "testimonial", "award", "contract", "year", "team", "cv", "experience",
  ],
};

interface PreparedEvidence {
  item: EvidenceLike;
  /** Title and tags, strong signal. */
  strongTerms: Set<string>;
  /** Body, weaker signal. */
  bodyTerms: Set<string>;
  allTerms: Set<string>;
  sequence: string[];
}

function prepare(item: EvidenceLike): PreparedEvidence {
  const strongTerms = new Set(tokenize(`${item.title} ${item.tags.join(" ")}`));
  const bodyTerms = new Set(tokenize(item.body));
  const allTerms = new Set([...strongTerms, ...bodyTerms]);
  return {
    item,
    strongTerms,
    bodyTerms,
    allTerms,
    sequence: tokenSequence(`${item.title} ${item.body}`),
  };
}

function bigrams(sequence: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < sequence.length - 1; i += 1) out.push(`${sequence[i]} ${sequence[i + 1]}`);
  return out;
}

interface Candidate {
  score: number;
  keywordScore: number;
  categoryScore: number;
  matchedTerms: string[];
  item: EvidenceLike;
}

function scoreOne(
  requirement: RequirementLike,
  reqTerms: string[],
  reqBigrams: string[],
  prepared: PreparedEvidence,
): Candidate {
  let found = 0;
  const matched: string[] = [];
  for (const term of reqTerms) {
    if (prepared.strongTerms.has(term)) {
      found += 1;
      matched.push(term);
    } else if (prepared.bodyTerms.has(term)) {
      found += 0.8;
      matched.push(term);
    }
  }

  let keywordScore = reqTerms.length === 0 ? 0 : Math.min(1, found / reqTerms.length);
  if (keywordScore > 0 && reqBigrams.length > 0) {
    const evidenceBigrams = new Set(bigrams(prepared.sequence));
    const hits = reqBigrams.filter((pair) => evidenceBigrams.has(pair)).length;
    if (hits > 0) keywordScore = Math.min(1, keywordScore + Math.min(0.15, hits * 0.05));
  }

  const signals = CATEGORY_SIGNALS[requirement.category];
  const signalHits = signals.filter((term) => prepared.allTerms.has(term)).length;
  const signalRatio = Math.min(1, signalHits / 3);
  const categoryScore =
    0.55 * TYPE_AFFINITY[prepared.item.type][requirement.category] + 0.45 * signalRatio;

  const score =
    keywordScore === 0
      ? 0
      : Math.round(
          100 *
            Math.min(1, KEYWORD_WEIGHT * keywordScore + CATEGORY_WEIGHT * categoryScore),
        );

  return { score, keywordScore, categoryScore, matchedTerms: matched, item: prepared.item };
}

const EMPTY: MatchResult = {
  score: 0,
  evidenceId: null,
  evidenceTitle: null,
  evidenceType: null,
  keywordScore: 0,
  categoryScore: 0,
  matchedTerms: [],
};

/** Score one requirement against a library of evidence items. */
export function scoreRequirement(
  requirement: RequirementLike,
  evidence: EvidenceLike[],
): MatchResult {
  return scoreRequirements([requirement], evidence)[0] ?? { ...EMPTY };
}

/** Score a batch of requirements, preparing each evidence item once. */
export function scoreRequirements(
  requirements: RequirementLike[],
  evidence: EvidenceLike[],
): MatchResult[] {
  const prepared = evidence.map(prepare);
  return requirements.map((requirement) => {
    const reqTerms = tokenize(requirement.quote);
    if (reqTerms.length === 0 || prepared.length === 0) return { ...EMPTY };
    const reqBigrams = bigrams(tokenSequence(requirement.quote));

    let best: Candidate | null = null;
    for (const item of prepared) {
      const candidate = scoreOne(requirement, reqTerms, reqBigrams, item);
      if (!best || candidate.score > best.score) best = candidate;
    }

    if (!best || best.score < COVER_THRESHOLD) {
      return {
        score: best ? best.score : 0,
        evidenceId: null,
        evidenceTitle: null,
        evidenceType: null,
        keywordScore: best ? best.keywordScore : 0,
        categoryScore: best ? best.categoryScore : 0,
        matchedTerms: [],
      };
    }
    return {
      score: best.score,
      evidenceId: best.item.id,
      evidenceTitle: best.item.title,
      evidenceType: best.item.type,
      keywordScore: best.keywordScore,
      categoryScore: best.categoryScore,
      matchedTerms: best.matchedTerms.slice(0, 6),
    };
  });
}
