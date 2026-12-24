/**
 * Money parsing, deterministic, no locale library.
 *
 * Accepts the forms a tender or a company profile actually uses:
 *   £5m · £5M · £5,000,000 · 5000000 · £2.4 million · €1.5m · $250,000
 * Values are held as integer minor units (pence / cents) so comparisons are
 * exact and never a floating-point coin toss.
 */

import type { Currency, MoneyAmount } from "./types";

const SYMBOLS: Record<string, Currency> = {
  "£": "GBP",
  "€": "EUR",
  "$": "USD",
  gbp: "GBP",
  eur: "EUR",
  usd: "USD",
};

export const CURRENCY_SYMBOL: Record<Currency, string> = {
  GBP: "£",
  EUR: "€",
  USD: "$",
};

const MULTIPLIERS: Record<string, number> = {
  k: 1_000,
  thousand: 1_000,
  m: 1_000_000,
  mn: 1_000_000,
  million: 1_000_000,
  bn: 1_000_000_000,
  billion: 1_000_000_000,
};

/** Currency prefix (optional), number, optional magnitude. */
const MONEY_SOURCE =
  "(?<currency>£|€|\\$|\\bgbp\\b|\\beur\\b|\\busd\\b)?\\s*" +
  "(?<number>\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.(?<fraction>\\d+))?\\s*" +
  // Longest word first, so "£2.4 million" is not read as "£2.4 m".
  "(?<magnitude>million|billion|thousand|mn|bn|k|m)?";

function moneyRegex(): RegExp {
  return new RegExp(MONEY_SOURCE, "gi");
}

/**
 * A bare number is only money when it is unambiguous: it carries a currency,
 * or a magnitude ("5m"), or is long enough to be an amount rather than a count
 * ("5000000"). This keeps "5 years" and "2 references" out of the maths.
 */
function isPlausibleAmount(
  digits: string,
  fraction: string | undefined,
  currency: Currency | null,
  multiplier: number,
): boolean {
  if (currency || multiplier > 1) return true;
  const integerDigits = digits.replace(/,/g, "").length;
  return integerDigits >= 4 || (integerDigits >= 1 && fraction !== undefined);
}

interface Hit {
  amount: MoneyAmount;
  start: number;
  end: number;
}

function scan(text: string): Hit[] {
  const hits: Hit[] = [];
  const regex = moneyRegex();
  for (const match of text.matchAll(regex)) {
    const groups = match.groups ?? {};
    const raw = match[0].trim();
    if (!raw) continue;
    const currencyWord = (groups.currency ?? "").toLowerCase();
    const currency = currencyWord ? (SYMBOLS[currencyWord] ?? null) : null;
    const digits = groups.number ?? "";
    const fraction = groups.fraction;
    const magnitudeWord = (groups.magnitude ?? "").toLowerCase();
    const multiplier = magnitudeWord ? (MULTIPLIERS[magnitudeWord] ?? 1) : 1;

    if (!isPlausibleAmount(digits, fraction, currency, multiplier)) continue;

    const whole = Number(`${digits.replace(/,/g, "")}${fraction ? `.${fraction}` : ""}`);
    if (!Number.isFinite(whole)) continue;
    const minorUnits = Math.round(whole * multiplier * 100);
    if (minorUnits <= 0) continue;

    hits.push({
      amount: { minorUnits, currency, raw },
      start: match.index ?? 0,
      end: (match.index ?? 0) + match[0].length,
    });
  }
  return hits;
}

/** The first money amount in `text`, or null when it holds none. */
export function parseMoney(text: string): MoneyAmount | null {
  return scan(text)[0]?.amount ?? null;
}

const PRECEDING_CUE =
  /(?:at\s+least|minimum(?:\s+of)?|no\s+less\s+than|not\s+less\s+than|in\s+excess\s+of|greater\s+than|more\s+than|over|exceeding)\s*$/i;

const FOLLOWING_CUE = /^\s*(?:or\s+more|or\s+above|or\s+greater|minimum|at\s+minimum|plus)/i;

/**
 * The threshold a requirement states ("at least £5m", "minimum £5,000,000",
 * "no less than £10m"), or null when the quote sets no explicit minimum.
 * Only cue-marked amounts count: a bare figure in prose is not a bar to clear.
 */
export function findThresholdAmount(text: string): MoneyAmount | null {
  for (const hit of scan(text)) {
    const before = text.slice(Math.max(0, hit.start - 40), hit.start);
    const after = text.slice(hit.end, hit.end + 20);
    if (PRECEDING_CUE.test(before) || FOLLOWING_CUE.test(after)) return hit.amount;
  }
  return null;
}
