/**
 * The verdict engine.
 *
 * Pure: same requirement + same facts + same `today` = same verdict, always.
 * The clock is never read here, `today` is an argument.
 *
 * The rule this file must never break: a verdict is never inferred. `met` is
 * only ever returned for a fact the account holder stored themselves.
 */

import { factLabel } from "./catalogue";
import { matchFactType } from "./match";
import { CURRENCY_SYMBOL, findThresholdAmount, parseMoney } from "./money";
import type {
  ComplianceFact,
  FactType,
  MoneyAmount,
  RequirementLike,
  VerdictResult,
} from "./types";

/** How close an expiry has to be before it is flagged. */
export const EXPIRING_WINDOW_DAYS = 60;

const DAY_MS = 86_400_000;

/** `today` may be a Date or an ISO string; either way it is read as a UTC day. */
export type Today = string | Date;

/** Whole days since the epoch for a date or ISO timestamp. Throws when unreadable. */
export function dayNumber(value: Today): number {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new Error("Invalid date passed as today");
    return Math.floor(value.getTime() / DAY_MS);
  }
  const trimmed = value.trim();
  const parsed = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T00:00:00Z` : trimmed);
  if (Number.isNaN(parsed)) throw new Error(`Unreadable date: ${value}`);
  return Math.floor(parsed / DAY_MS);
}

/** True when the fact carries an expiry that has already passed. */
export function isExpired(fact: ComplianceFact, today: Today): boolean {
  if (!fact.expiresAt) return false;
  return dayNumber(fact.expiresAt) < dayNumber(today);
}

/** True when the fact expires within the next EXPIRING_WINDOW_DAYS days. */
export function isExpiringSoon(fact: ComplianceFact, today: Today): boolean {
  if (!fact.expiresAt) return false;
  const days = dayNumber(fact.expiresAt) - dayNumber(today);
  return days >= 0 && days <= EXPIRING_WINDOW_DAYS;
}

function currencyName(currency: MoneyAmount["currency"]): string {
  return currency ? `${CURRENCY_SYMBOL[currency]} (${currency})` : "no currency";
}

/** One sentence, with the comparison note folded in rather than bolted on. */
function sentence(reason: string, note?: string): string {
  if (!note) return reason;
  return `${reason.replace(/\.$/, "")}; ${note}.`;
}

/**
 * Evaluate one requirement against the account's stored facts.
 *
 * Rules, in order: find the fact type → not held → no fact → expired →
 * amount shortfall → expiring soon → met.
 */
export function evaluateRequirement(
  requirement: RequirementLike,
  facts: readonly ComplianceFact[],
  today: Today,
): VerdictResult {
  const type: FactType | null = matchFactType(requirement.quote ?? "");

  if (!type) {
    return {
      verdict: "needs_answer",
      reason:
        "No compliance fact in your profile covers this requirement, so it needs an answer of its own.",
    };
  }

  const label = factLabel(type);
  const fact = facts.find((candidate) => candidate.type === type) ?? null;

  if (fact && !fact.held) {
    return {
      verdict: "not_met",
      factType: type,
      factId: fact.id,
      reason: `You marked ${label} as not held in your profile.`,
    };
  }

  if (!fact) {
    return {
      verdict: "needs_answer",
      factType: type,
      reason: `${label} is not recorded in your profile yet, so this one needs an answer.`,
    };
  }

  if (isExpired(fact, today)) {
    return {
      verdict: "expired",
      factType: type,
      factId: fact.id,
      reason: `${label} expired on ${fact.expiresAt}.`,
    };
  }

  const threshold = findThresholdAmount(requirement.quote ?? "");
  const amountRequired = threshold?.raw;
  const amountHeld = fact.value?.trim() || undefined;

  let note: string | undefined;

  if (threshold) {
    const held = parseMoney(fact.value ?? "");
    if (held) {
      const currenciesClash =
        threshold.currency !== null &&
        held.currency !== null &&
        threshold.currency !== held.currency;

      if (currenciesClash) {
        note = `amounts were not compared because the tender asks in ${currencyName(
          threshold.currency,
        )} and your recorded value is in ${currencyName(held.currency)}`;
      } else if (held.minorUnits < threshold.minorUnits) {
        return {
          verdict: "not_met",
          factType: type,
          factId: fact.id,
          reason: `You recorded ${amountHeld} but the tender asks for at least ${amountRequired}.`,
          amountRequired,
          amountHeld,
        };
      }
    }
  }

  if (isExpiringSoon(fact, today)) {
    return {
      verdict: "expiring_soon",
      factType: type,
      factId: fact.id,
      reason: sentence(
        `${label} expires on ${fact.expiresAt}, within ${EXPIRING_WINDOW_DAYS} days`,
        note,
      ),
      amountRequired,
      amountHeld,
    };
  }

  const reference = fact.reference?.trim();
  const detail = reference ? ` (${reference})` : "";
  const validity = fact.expiresAt
    ? `, valid until ${fact.expiresAt}`
    : ", with no expiry date recorded";

  return {
    verdict: "met",
    factType: type,
    factId: fact.id,
    reason: sentence(`Your profile records ${label}${detail}${validity}`, note),
    amountRequired,
    amountHeld,
  };
}
