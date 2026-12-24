import { describe, expect, test } from "bun:test";

import { NO_EXPIRY_WARNING, isExpiryMissing, readDate, validateExpiry } from "./expiry";

const BASE = { held: true, noExpiry: false, issuedAt: "", expiresAt: "" };

describe("readDate", () => {
  test("blank is null, a real date is itself, a bad date is undefined", () => {
    expect(readDate("")).toBeNull();
    expect(readDate("2026-03-31")).toBe("2026-03-31");
    expect(readDate("2026-02-30")).toBeUndefined();
    expect(readDate("31/03/2026")).toBeUndefined();
    expect(readDate("2026-3-1")).toBeUndefined();
  });
});

describe("validateExpiry", () => {
  test("an empty expiry with no tick is refused, in the row's own words", () => {
    const problem = validateExpiry(BASE);
    expect(problem).not.toBeNull();
    expect(problem).toContain(NO_EXPIRY_WARNING);
  });

  test("a ticked fact with no date saves, and so does a dated one", () => {
    expect(validateExpiry({ ...BASE, noExpiry: true })).toBeNull();
    expect(validateExpiry({ ...BASE, expiresAt: "2027-01-31" })).toBeNull();
  });

  test("the tick beats a typed date: the date is ignored", () => {
    expect(validateExpiry({ ...BASE, noExpiry: true, expiresAt: "2020-01-01", issuedAt: "2026-01-01" })).toBeNull();
  });

  test("an expiry before the issued date is refused", () => {
    expect(validateExpiry({ ...BASE, issuedAt: "2026-06-01", expiresAt: "2026-05-31" })).toBe(
      "The expiry date cannot be before the issued date.",
    );
    // The same day is not earlier.
    expect(validateExpiry({ ...BASE, issuedAt: "2026-06-01", expiresAt: "2026-06-01" })).toBeNull();
  });

  test("an expiry with no issued date is fine", () => {
    expect(validateExpiry({ ...BASE, expiresAt: "2027-01-31" })).toBeNull();
  });

  test("a malformed date is refused", () => {
    expect(validateExpiry({ ...BASE, expiresAt: "2026-02-30" })).toBe(
      "Expiry date must be a real date in YYYY-MM-DD form.",
    );
    expect(validateExpiry({ ...BASE, issuedAt: "31/03/2026", expiresAt: "2027-01-31" })).toBe(
      "Issued date must be a real date in YYYY-MM-DD form.",
    );
  });

  test("a fact we do not hold needs no expiry", () => {
    expect(validateExpiry({ ...BASE, held: false })).toBeNull();
  });
});

describe("isExpiryMissing", () => {
  test("true only for a held fact with neither a date nor the tick", () => {
    expect(isExpiryMissing(BASE)).toBe(true);
    expect(isExpiryMissing({ ...BASE, noExpiry: true })).toBe(false);
    expect(isExpiryMissing({ ...BASE, expiresAt: "2027-01-31" })).toBe(false);
    expect(isExpiryMissing({ ...BASE, held: false })).toBe(false);
  });
});
