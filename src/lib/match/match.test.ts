import { describe, expect, test } from "bun:test";

import { COVER_THRESHOLD, scoreRequirement, scoreRequirements } from "./index";
import type { EvidenceLike } from "./types";
import { normaliseToken, tokenize } from "./tokenize";

const CASE_STUDY: EvidenceLike = {
  id: "ev-1",
  title: "NHS case management platform — 500 concurrent users",
  type: "case-study",
  body:
    "We delivered a cloud-hosted case management platform for an NHS trust. The system supported 500 concurrent users, integrated with Active Directory for single sign-on, and encrypted all data at rest and in transit. Delivered in 2023.",
  tags: ["NHS", "health", "case management"],
};

const POLICY: EvidenceLike = {
  id: "ev-2",
  title: "Data protection and GDPR policy",
  type: "policy",
  body:
    "Our information security policy covers data protection legislation, confidentiality, retention and subprocessor due diligence. Reviewed annually by our DPO.",
  tags: ["GDPR", "data protection", "security"],
};

const CERT: EvidenceLike = {
  id: "ev-3",
  title: "ISO 27001 certification",
  type: "certification",
  body:
    "Certificate 12345, valid until 2026. Scope: hosted software development and support. Independent audit by a UKAS-accredited body.",
  tags: ["ISO 27001", "accreditation", "audit"],
};

const PRICING: EvidenceLike = {
  id: "ev-4",
  title: "Commercial pricing model",
  type: "other",
  body:
    "Fixed price per annum with a 3% indexation cap, invoice within 30 days, and a day rate for additional development work.",
  tags: ["pricing", "fees"],
};

const LIBRARY = [CASE_STUDY, POLICY, CERT, PRICING];

describe("tokenize", () => {
  test("drops tender boilerplate and folds plurals", () => {
    expect(tokenize("The Supplier must provide two references.")).toEqual([
      "two",
      "reference",
    ]);
  });

  test("folds phrases and aliases onto one term", () => {
    expect(tokenize("single sign-on via SAML")).toEqual(["sso"]);
    expect(tokenize("GDPR")).toEqual(["dataprotection"]);
    expect(tokenize("cloud-hosted")).toEqual(["host"]);
    expect(normaliseToken("certifications")).toBe("certif");
  });

  test("keeps numbers, which carry real signal", () => {
    expect(tokenize("ISO 27001")).toEqual(["iso", "iso27001"]);
    expect(tokenize("at least 500 concurrent users")).toEqual(["500", "concurrent", "user"]);
  });
});

describe("scoreRequirement", () => {
  test("matches a technical row to the case study", () => {
    const result = scoreRequirement(
      {
        quote:
          "The Supplier shall provide a cloud-hosted case management system supporting at least 500 concurrent users.",
        category: "Technical",
      },
      LIBRARY,
    );
    expect(result.evidenceId).toBe(CASE_STUDY.id);
    expect(result.score).toBeGreaterThan(60);
    expect(result.score).toBeLessThanOrEqual(100);
    expect(result.matchedTerms.length).toBeGreaterThan(0);
  });

  test("matches a legal row to the policy", () => {
    const result = scoreRequirement(
      {
        quote:
          "The Supplier must comply with all applicable data protection legislation, including GDPR.",
        category: "Legal",
      },
      LIBRARY,
    );
    expect(result.evidenceId).toBe(POLICY.id);
    expect(result.score).toBeGreaterThanOrEqual(COVER_THRESHOLD);
  });

  test("matches an accreditation row to the certificate", () => {
    const result = scoreRequirement(
      {
        quote: "The Supplier must hold ISO 27001 certification and provide evidence of accreditation.",
        category: "Experience",
      },
      LIBRARY,
    );
    expect(result.evidenceId).toBe(CERT.id);
    expect(result.score).toBeGreaterThan(50);
  });

  test("matches a pricing row to the commercial item", () => {
    const result = scoreRequirement(
      {
        quote: "The total price must be submitted using the pricing schedule and be fixed for 24 months.",
        category: "Commercial",
      },
      LIBRARY,
    );
    expect(result.evidenceId).toBe(PRICING.id);
  });

  test("scores zero when nothing overlaps, even with a well-fitting type", () => {
    const result = scoreRequirement(
      { quote: "The Supplier shall maintain a London office.", category: "Legal" },
      LIBRARY,
    );
    expect(result.score).toBe(0);
    expect(result.evidenceId).toBeNull();
    expect(result.evidenceTitle).toBeNull();
  });

  test("an empty library covers nothing", () => {
    const result = scoreRequirement(
      { quote: "The Supplier shall provide a helpdesk.", category: "Technical" },
      [],
    );
    expect(result.score).toBe(0);
    expect(result.evidenceId).toBeNull();
  });

  test("is deterministic and bounded 0–100", () => {
    const quote =
      "The Supplier shall provide a cloud-hosted case management system supporting at least 500 concurrent users, integrated with Active Directory for single sign-on, encrypted at rest and in transit.";
    const first = scoreRequirement({ quote, category: "Technical" }, LIBRARY);
    const second = scoreRequirement({ quote, category: "Technical" }, LIBRARY);
    expect(first).toEqual(second);
    expect(first.score).toBeGreaterThanOrEqual(0);
    expect(first.score).toBeLessThanOrEqual(100);
  });

  test("category signal separates two otherwise similar matches", () => {
    const quote =
      "The Supplier shall evidence a data protection policy covering confidentiality and retention.";
    const legal = scoreRequirement({ quote, category: "Legal" }, LIBRARY);
    const technical = scoreRequirement({ quote, category: "Technical" }, LIBRARY);
    expect(legal.categoryScore).toBeGreaterThan(technical.categoryScore);
    expect(legal.score).toBeGreaterThan(technical.score);
  });
});

describe("scoreRequirements", () => {
  test("scores every row in order and records the covering item", () => {
    const results = scoreRequirements(
      [
        {
          quote: "The Supplier must hold ISO 27001 certification and provide evidence of accreditation.",
          category: "Experience",
        },
        { quote: "Bidders should describe their approach to accessibility.", category: "Technical" },
      ],
      LIBRARY,
    );
    expect(results.length).toBe(2);
    expect(results[0]?.evidenceId).toBe(CERT.id);
    expect(results[1]?.evidenceId).toBeNull();
    expect(results[1]?.score).toBe(0);
  });

  test("batch and single scoring agree", () => {
    const rows = [
      { quote: "The Supplier must hold ISO 27001 certification.", category: "Legal" as const },
      {
        quote: "The solution must integrate with Active Directory for single sign-on.",
        category: "Technical" as const,
      },
    ];
    const batch = scoreRequirements(rows, LIBRARY);
    rows.forEach((row, index) => {
      expect(batch[index]).toEqual(scoreRequirement(row, LIBRARY));
    });
  });
});
