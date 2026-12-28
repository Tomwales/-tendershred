/**
 * The version of the parser's *output*.
 *
 * Bump this whenever a change to the parser changes what it extracts from the
 * same tender text: a new rule, a new dealbreaker trigger, a new category
 * signal, a new provenance field. Cosmetic changes and refactors that leave the
 * matrix byte-identical do not need a bump.
 *
 * Every saved project stamps the version its matrix was built with, and a
 * project whose stamp is behind is re-derived from its own stored source text
 * the next time it is opened (see `~/lib/matrix/rederive`). That is what keeps a
 * matrix saved months ago showing today's dealbreaker count and effort estimate
 * instead of the numbers it was saved with.
 *
 * 1, the first stamp: parser versioning introduced alongside re-derivation.
 * 2, requirement typing: every row carries requirementType, actor, polarity,
 * responseType, reviewStatus, extractionReason and evaluationCriteria, the
 * dealbreaker flag became potentialDealbreaker with a negation guard, and the
 * writing estimate counts narrative responses only. Saved matrices re-derive.
 */
export const PARSER_VERSION = 2;
