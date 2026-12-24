import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { JsonStore } from "~/lib/store/json";

import { evaluateRequirement, isExpired, isExpiringSoon } from "./evaluate";
import { matchFactType } from "./match";
import { findThresholdAmount, parseMoney } from "./money";
import type { ComplianceFact } from "./types";

const TODAY = "2026-12-06";

function fact(overrides: Partial<ComplianceFact> & Pick<ComplianceFact, "type">): ComplianceFact {
  return {
    id: "fact-1",
    accountId: "acct-1",
    held: true,
    updatedAt: "2026-11-01T09:00:00.000Z",
    ...overrides,
  };
}

const PI_QUOTE =
  "The Supplier shall maintain professional indemnity insurance of at least £5m for the duration of the Contract.";

describe("money parsing", () => {
  test("accepts the forms a tender uses", () => {
    expect(parseMoney("£5m")?.minorUnits).toBe(500_000_000);
    expect(parseMoney("£5M")?.minorUnits).toBe(500_000_000);
    expect(parseMoney("£5,000,000")?.minorUnits).toBe(500_000_000);
    expect(parseMoney("5000000")?.minorUnits).toBe(500_000_000);
    expect(parseMoney("£2.4 million")?.minorUnits).toBe(240_000_000);
  });

  test("keeps the currency it was given and null when none was named", () => {
    expect(parseMoney("£5m")?.currency).toBe("GBP");
    expect(parseMoney("€1.5m")?.currency).toBe("EUR");
    expect(parseMoney("$250,000")?.currency).toBe("USD");
    expect(parseMoney("5000000")?.currency).toBeNull();
    expect(parseMoney("£2.4 million")?.raw).toBe("£2.4 million");
  });

  test("does not treat small bare counts as money", () => {
    expect(parseMoney("5 years")).toBeNull();
    expect(parseMoney("two million")).toBeNull();
    expect(parseMoney("no amount stated")).toBeNull();
  });

  test("finds a threshold only when the quote marks one", () => {
    expect(findThresholdAmount("minimum £5,000,000")?.minorUnits).toBe(500_000_000);
    expect(findThresholdAmount("no less than £10m")?.minorUnits).toBe(1_000_000_000);
    expect(findThresholdAmount(PI_QUOTE)?.raw).toBe("£5m");
    expect(findThresholdAmount("Our office is at 12 High Street, London")).toBeNull();
  });
});

describe("fact type matcher", () => {
  test("matches case-insensitively and across hyphen/space variants", () => {
    expect(matchFactType(PI_QUOTE)).toBe("insurance.professional_indemnity");
    expect(matchFactType("Professional-Indemnity cover is required")).toBe(
      "insurance.professional_indemnity",
    );
    expect(matchFactType("Certified to ISO/IEC 27001")).toBe("cert.iso_27001");
    expect(matchFactType("a current SOC2 report")).toBe("cert.soc2");
    expect(matchFactType("Cyber Essentials Plus certification")).toBe("cert.cyber_essentials");
  });

  test("word boundaries hold", () => {
    expect(matchFactType("Please describe your knowledge transfer plan")).toBeNull();
    expect(matchFactType("The reference period is twelve months")).toBeNull();
  });
});

describe("evaluateRequirement", () => {
  test("met: a recorded fact with a valid expiry", () => {
    const result = evaluateRequirement(
      { quote: PI_QUOTE },
      [
        fact({
          type: "insurance.professional_indemnity",
          value: "£10m",
          reference: "Policy AX-1192",
          expiresAt: "2027-06-30",
        }),
      ],
      TODAY,
    );
    expect(result.verdict).toBe("met");
    expect(result.factType).toBe("insurance.professional_indemnity");
    expect(result.factId).toBe("fact-1");
    expect(result.amountRequired).toBe("£5m");
    expect(result.amountHeld).toBe("£10m");
    expect(result.reason).toContain("Policy AX-1192");
  });

  test("expired: expiresAt before today", () => {
    const result = evaluateRequirement(
      { quote: PI_QUOTE },
      [fact({ type: "insurance.professional_indemnity", value: "£10m", expiresAt: "2026-01-15" })],
      TODAY,
    );
    expect(result.verdict).toBe("expired");
    expect(result.reason).toContain("2026-01-15");
  });

  test("expiring_soon: inside the 60-day window, including the boundary", () => {
    const inside = evaluateRequirement(
      { quote: PI_QUOTE },
      [fact({ type: "insurance.professional_indemnity", value: "£10m", expiresAt: "2027-02-04" })],
      TODAY,
    );
    expect(inside.verdict).toBe("expiring_soon");

    const outside = evaluateRequirement(
      { quote: PI_QUOTE },
      [fact({ type: "insurance.professional_indemnity", value: "£10m", expiresAt: "2027-02-05" })],
      TODAY,
    );
    expect(outside.verdict).toBe("met");
  });

  test("not_met: the account holder marked the fact as not held", () => {
    const result = evaluateRequirement(
      { quote: PI_QUOTE },
      [fact({ type: "insurance.professional_indemnity", held: false })],
      TODAY,
    );
    expect(result.verdict).toBe("not_met");
    expect(result.reason).toContain("not held");
  });

  test("needs_answer: nothing recorded for the matched type", () => {
    const result = evaluateRequirement({ quote: PI_QUOTE }, [], TODAY);
    expect(result.verdict).toBe("needs_answer");
    expect(result.factType).toBe("insurance.professional_indemnity");
    expect(result.factId).toBeUndefined();
  });

  test("needs_answer: no catalogue fact covers the requirement", () => {
    const result = evaluateRequirement(
      { quote: "Describe your approach to knowledge transfer and handover." },
      [fact({ type: "insurance.professional_indemnity", value: "£10m" })],
      TODAY,
    );
    expect(result.verdict).toBe("needs_answer");
    expect(result.factType).toBeUndefined();
  });

  test("amount shortfall: held is less than the stated minimum", () => {
    const result = evaluateRequirement(
      {
        quote: "Annual turnover must be a minimum of £5,000,000 in the last financial year.",
      },
      [fact({ type: "fin.turnover", value: "£2m" })],
      TODAY,
    );
    expect(result.verdict).toBe("not_met");
    expect(result.amountRequired).toBe("£5,000,000");
    expect(result.amountHeld).toBe("£2m");
  });

  test("amount met: equal or greater passes the comparison", () => {
    const result = evaluateRequirement(
      { quote: "Annual turnover of no less than £10m is required." },
      [fact({ type: "fin.turnover", value: "£10m" })],
      TODAY,
    );
    expect(result.verdict).toBe("met");
  });

  test("an unparsed number never fails the bid", () => {
    const result = evaluateRequirement(
      { quote: "Annual turnover of at least £5m." },
      [fact({ type: "fin.turnover", value: "roughly a couple of million" })],
      TODAY,
    );
    expect(result.verdict).toBe("met");
    expect(result.amountHeld).toBe("roughly a couple of million");
  });

  test("currency mismatch: comparison is skipped and noted, never failed", () => {
    const result = evaluateRequirement(
      { quote: "Annual turnover of at least €5m." },
      [fact({ type: "fin.turnover", value: "£1m" })],
      TODAY,
    );
    expect(result.verdict).toBe("met");
    expect(result.reason).toContain("not compared");
    expect(result.amountRequired).toBe("€5m");
  });

  test("expiry is checked before the amount comparison", () => {
    const result = evaluateRequirement(
      { quote: "Annual turnover of at least £5m." },
      [fact({ type: "fin.turnover", value: "£2m", expiresAt: "2026-01-01" })],
      TODAY,
    );
    expect(result.verdict).toBe("expired");
  });

  test("deterministic: same inputs, same verdicts", () => {
    const facts = [
      fact({ type: "insurance.professional_indemnity", value: "£10m", expiresAt: "2027-01-01" }),
    ];
    expect(evaluateRequirement({ quote: PI_QUOTE }, facts, TODAY)).toEqual(
      evaluateRequirement({ quote: PI_QUOTE }, facts, TODAY),
    );
    expect(isExpired(facts[0], TODAY)).toBe(false);
    expect(isExpiringSoon(facts[0], TODAY)).toBe(true);
  });
});

describe("ComplianceFact persistence (json driver)", () => {
  test("upsert keeps one fact per type, clears omitted fields, and scopes by account", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "tendershred-compliance-"));
    const store = new JsonStore(path.join(dir, "store.json"));
    try {
      await store.init();
      const created = await store.compliance.upsert("acct-1", "insurance.professional_indemnity", {
        held: true,
        value: "£10m",
        reference: "AX-1192",
        expiresAt: "2027-06-30",
      });
      expect(created.id).toBeTruthy();
      expect(created.held).toBe(true);

      const updated = await store.compliance.upsert("acct-1", "insurance.professional_indemnity", {
        held: true,
        value: "£12m",
      });
      expect(updated.id).toBe(created.id);
      expect(updated.value).toBe("£12m");
      expect(updated.reference).toBeUndefined();
      expect(updated.expiresAt).toBeUndefined();

      await store.compliance.upsert("acct-1", "cert.iso_27001", { held: false });
      await store.compliance.upsert("acct-2", "cert.iso_27001", { held: true });

      const list = await store.compliance.listByAccount("acct-1");
      expect(list.map((f) => f.type)).toEqual([
        "insurance.professional_indemnity",
        "cert.iso_27001",
      ]);
      expect((await store.compliance.find("acct-2", "cert.iso_27001"))?.held).toBe(true);
      expect(await store.compliance.find("acct-1", "cert.soc2")).toBeNull();

      expect(await store.compliance.remove("acct-1", "cert.iso_27001")).toBe(true);
      expect(await store.compliance.remove("acct-1", "cert.iso_27001")).toBe(false);
      expect(await store.compliance.listByAccount("acct-1")).toHaveLength(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
