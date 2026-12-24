/**
 * Compliance profile engine, public surface.
 *
 * Everything here is pure: no I/O, no clock, no network. The store persists
 * ComplianceFact rows; this module only reads them.
 */

export {
  countVerdicts,
  emptyVerdictCounts,
  evaluateProject,
  projectsDependingOn,
  requirementDependsOn,
  type ComplianceRequirement,
  type DependentProject,
  type ProjectQuotes,
  type RequirementCompliance,
  type VerdictCounts,
} from "./apply";
export {
  FACT_CATALOGUE,
  factDefinition,
  factLabel,
  isFactType,
  type FactDefinition,
} from "./catalogue";
export {
  evaluateRequirement,
  isExpired,
  isExpiringSoon,
  dayNumber,
  EXPIRING_WINDOW_DAYS,
  type Today,
} from "./evaluate";
export { keywordPattern, matchFactType, matchKeyword } from "./match";
export { CURRENCY_SYMBOL, findThresholdAmount, parseMoney } from "./money";
export {
  FACT_GROUPS,
  FACT_TYPES,
  VERDICTS,
  type ComplianceFact,
  type ComplianceFactInput,
  type Currency,
  type FactGroup,
  type FactType,
  type MoneyAmount,
  type RequirementLike,
  type Verdict,
  type VerdictResult,
} from "./types";
