/**
 * Expiry rules for a compliance fact.
 *
 * Pure: no I/O, no clock, no server imports, the fact row, the save handler and
 * the tests all read the same wording and the same rule from here, so an empty
 * expiry can never be silent.
 */

/** Shown on a fact row that could never raise an alert. */
export const NO_EXPIRY_WARNING = "no expiry recorded: this fact will never alert you";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar date in YYYY-MM-DD form, or null when the field is blank. */
export function readDate(value: string): string | null | undefined {
  if (value.length === 0) return null;
  if (!DATE_RE.test(value)) return undefined;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return undefined;
  return value;
}

export interface ExpiryInput {
  /** false = we do not hold this, so nothing of ours can expire. */
  held: boolean;
  /** The "does not expire" tick. */
  noExpiry: boolean;
  issuedAt: string;
  expiresAt: string;
}

/** Why this fact's expiry cannot be saved, or null when it can. */
export function validateExpiry(input: ExpiryInput): string | null {
  // A ticked fact has no expiry to check; any typed date is ignored.
  if (input.noExpiry) return null;

  const issued = readDate(input.issuedAt);
  if (issued === undefined) return "Issued date must be a real date in YYYY-MM-DD form.";
  const expires = readDate(input.expiresAt);
  if (expires === undefined) return "Expiry date must be a real date in YYYY-MM-DD form.";

  if (input.held && !expires) {
    return `${NO_EXPIRY_WARNING}. Add an expiry date, or tick “does not expire”.`;
  }
  if (issued && expires && expires < issued) {
    return "The expiry date cannot be before the issued date.";
  }
  return null;
}

/** True when a held fact has neither an expiry date nor the "does not expire" tick. */
export function isExpiryMissing(input: ExpiryInput): boolean {
  return input.held && !input.noExpiry && input.expiresAt.trim().length === 0;
}
