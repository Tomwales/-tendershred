/**
 * Pricing copy consistency: every page that quotes a price must match the
 * plans module (Free, Single $49 once, Solo $199 a month, Bid Pro $499 a month).
 */

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { POSTS } from "./blog";
import { COMPARISONS } from "./comparisons";
import { karuFiguresFromParse } from "./examples/karu-figures";
import { buildLlmsTxt } from "./llms";
import { parseTender } from "./parser";
import type { PageSpan } from "./parser";
import { PLANS } from "./plans";
import { HOME_JSON_LD } from "./seo";
import { PRICING_SENTENCE } from "./solutions";

const read = (relative: string): string =>
  readFileSync(new URL(relative, import.meta.url), "utf8");

// /llms.txt is served at request time from the parse of the Karu tender.
const karuPages = JSON.parse(
  read("../../fixtures/karu-lift-tender.pages.json"),
) as { pages: number; pageSpans: PageSpan[] };
const karuParsed = parseTender(read("../../fixtures/karu-lift-tender.txt"), {
  pageSpans: karuPages.pageSpans,
});
const llms = buildLlmsTxt(karuFiguresFromParse(karuParsed, karuPages.pages));
const terms = read("../../content/legal/terms.md");
const refunds = read("../../content/legal/refunds.md");

describe("pricing copy matches the plans module", () => {
  test("the homepage JSON-LD offers every plan at the plans module price", () => {
    const graph = HOME_JSON_LD["@graph"];
    const app = graph.find((node) => node["@type"] === "SoftwareApplication") as {
      offers: { name: string; price: string; priceSpecification?: { billingDuration: string } }[];
    };
    expect(app.offers.map((offer) => offer.name)).toEqual([
      PLANS.free.name,
      PLANS.single.name,
      PLANS.solo.name,
      PLANS.bid_pro.name,
    ]);
    expect(app.offers.map((offer) => offer.price)).toEqual(["0.00", "49.00", "199.00", "499.00"]);
    expect(app.offers[2].priceSpecification?.billingDuration).toBe("P1M");
    expect(app.offers[3].priceSpecification?.billingDuration).toBe("P1M");
  });

  test("llms.txt lists the four plans and their prices", () => {
    expect(llms).toContain("Free: 0 USD");
    expect(llms).toContain("Single Tender Pack: 49 USD one-time");
    expect(llms).toContain("Solo: 199 USD per month");
    expect(llms).toContain("Bid Pro Workspace: 499 USD per month");
    expect(llms).toContain("the four plans");
    expect(llms).not.toContain("two tiers");
    expect(llms).not.toContain("Both prices");
  });

  test("the shared pricing sentence quotes all four plans", () => {
    expect(PRICING_SENTENCE).toContain("Free");
    expect(PRICING_SENTENCE).toContain("$49");
    expect(PRICING_SENTENCE).toContain("$199 a month");
    expect(PRICING_SENTENCE).toContain("5 active tenders");
    expect(PRICING_SENTENCE).toContain("$499 a month");
    expect(PRICING_SENTENCE).toContain("15 active tenders");
  });

  test("every comparison meta description that quotes a price names the Solo price too", () => {
    const priced = COMPARISONS.filter((comparison) => comparison.metaDescription.includes("$49"));
    expect(priced.length).toBe(5);
    for (const comparison of priced) {
      expect(comparison.metaDescription).toContain("$199/month for 5 active tenders");
    }
  });

  test("every blog post quotes the Solo price", () => {
    for (const post of POSTS) {
      expect(post.body).toContain("$199");
    }
  });

  test("the legal pages use the current plan names and prices", () => {
    expect(terms).not.toContain("Team, at");
    expect(terms).toContain("$49 once");
    expect(terms).toContain("$199 per month");
    expect(terms).toContain("5 active tenders");
    expect(terms).toContain("$499 per month");
    expect(terms).toContain("15 active tenders");
    expect(refunds).toContain("Single Tender Pack ($49 once)");
    expect(refunds).toContain("Solo and Bid Pro Workspace");
  });
});
