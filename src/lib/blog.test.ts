import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import {
  POSTS,
  allPosts,
  formatPostDate,
  furtherReading,
  parseBlocks,
  parseFaq,
  postBySlug,
  postPath,
} from "./blog";

const POST1 = "tender-compliance-matrix";
const POST2 = "how-to-read-a-tender-document";
const POST3 = "bid-no-bid-dealbreakers";
const POST4 = "mandatory-vs-desirable-requirements";
const POST5 = "loopio-pricing";

describe("blog data", () => {
  test("post 1 is present with its schema fields", () => {
    const post = postBySlug(POST1);
    expect(post).toBeDefined();
    expect(post?.slug).toBe(POST1);
    expect(post?.title).toBe("What is a tender compliance matrix? (with a free template)");
    expect(post?.description.length).toBeGreaterThan(80);
    expect(post?.date).toBe("2026-12-23");
    expect(post?.targetQuery).toBe("tender compliance matrix");
    expect(post?.relatedPages).toContain("/resources/compliance-matrix-template");
    expect(post?.relatedPages).toContain("/compare/excel");
    expect(post?.relatedPages).toContain("/examples/karu-lift-tender");
    expect(postPath(post!)).toBe("/blog/tender-compliance-matrix");
    expect(formatPostDate(post!.date)).toBe("23 December 2026");
  });

  test("post 2 is present with its schema fields and FAQ", () => {
    const post = postBySlug(POST2);
    expect(post).toBeDefined();
    expect(post?.slug).toBe(POST2);
    expect(post?.title).toBe(
      "How to read a tender document: what to extract before you write a word",
    );
    expect(post?.description.length).toBeGreaterThan(80);
    expect(post?.date).toBe("2026-12-23");
    expect(post?.targetQuery).toBe("how to read a tender document");
    expect(post?.relatedPages).toContain("/solutions/bid-consultancies");
    expect(post?.relatedPages).toContain("/blog/tender-compliance-matrix");
    expect(postPath(post!)).toBe("/blog/how-to-read-a-tender-document");
    expect(post!.body.trimStart().startsWith("# ")).toBe(false);
    expect(post!.body).not.toContain("\u2014");
    const faq = parseFaq(post!.body);
    expect(faq).toHaveLength(3);
    for (const item of faq) {
      expect(item.question.endsWith("?")).toBe(true);
      expect(item.answer.length).toBeGreaterThan(40);
      expect(item.answer).not.toContain("**");
    }
  });

  test("post 3 is present with its schema fields and FAQ", () => {
    const post = postBySlug(POST3);
    expect(post).toBeDefined();
    expect(post?.slug).toBe(POST3);
    expect(post?.title).toBe("Bid or no-bid: the three dealbreakers that decide whether to bid");
    expect(post?.description.length).toBeGreaterThan(80);
    expect(post?.date).toBe("2026-12-24");
    expect(post?.targetQuery).toBe("bid no bid decision");
    expect(post?.relatedPages).toContain("/solutions/bid-consultancies");
    expect(post?.relatedPages).toContain("/blog/how-to-read-a-tender-document");
    expect(postPath(post!)).toBe("/blog/bid-no-bid-dealbreakers");
    expect(formatPostDate(post!.date)).toBe("24 December 2026");
    expect(post!.body.trimStart().startsWith("# ")).toBe(false);
    expect(post!.body).not.toContain("\u2014");
    const faq = parseFaq(post!.body);
    expect(faq).toHaveLength(4);
    for (const item of faq) {
      expect(item.question.endsWith("?")).toBe(true);
      expect(item.answer.length).toBeGreaterThan(40);
      expect(item.answer).not.toContain("**");
    }
  });

  test("post 4 is present with its schema fields and FAQ", () => {
    const post = postBySlug(POST4);
    expect(post).toBeDefined();
    expect(post?.slug).toBe(POST4);
    expect(post?.title).toBe(
      "Mandatory vs desirable tender requirements: what they mean and how to answer them",
    );
    expect(post?.description.length).toBeGreaterThan(80);
    expect(post?.date).toBe("2026-12-24");
    expect(post?.targetQuery).toBe("mandatory vs desirable requirements");
    expect(post?.relatedPages).toContain("/solutions/public-sector-health");
    expect(post?.relatedPages).toContain("/solutions/construction-and-facilities");
    expect(post?.relatedPages).toContain("/blog/bid-no-bid-dealbreakers");
    expect(postPath(post!)).toBe("/blog/mandatory-vs-desirable-requirements");
    expect(formatPostDate(post!.date)).toBe("24 December 2026");
    expect(post!.body.trimStart().startsWith("# ")).toBe(false);
    expect(post!.body).not.toContain("\u2014");
    const faq = parseFaq(post!.body);
    expect(faq).toHaveLength(3);
    for (const item of faq) {
      expect(item.question.endsWith("?")).toBe(true);
      expect(item.answer.length).toBeGreaterThan(40);
      expect(item.answer).not.toContain("**");
    }
    const blocks = parseBlocks(post!.body);
    expect(blocks.some((block) => block.kind === "table")).toBe(true);
    expect(blocks.some((block) => block.kind === "ol")).toBe(true);
    expect(blocks.some((block) => block.kind === "ul")).toBe(true);
  });

  test("post 5 is present with its schema fields and FAQ", () => {
    const post = postBySlug(POST5);
    expect(post).toBeDefined();
    expect(post?.slug).toBe(POST5);
    expect(post?.title).toBe("Loopio pricing: what its pricing page says (and does not)");
    expect(post?.description.length).toBeGreaterThan(80);
    expect(post?.date).toBe("2026-12-28");
    expect(post?.targetQuery).toBe("Loopio pricing");
    expect(post?.image).toBe("/images/blog/loopio-pricing.png");
    expect(post?.relatedPages).toContain("/compare/loopio");
    expect(post?.relatedPages).toContain("/pricing");
    expect(post?.relatedPages).toContain("/compare");
    expect(postPath(post!)).toBe("/blog/loopio-pricing");
    expect(formatPostDate(post!.date)).toBe("28 December 2026");
    expect(post!.body.trimStart().startsWith("# ")).toBe(false);
    expect(post!.body).not.toContain("\u2014");
    expect(post!.body).toContain("loopio.com/pricing");
    expect(post!.body).toContain("$49");
    expect(post!.body).toContain("$499");
    const faq = parseFaq(post!.body);
    expect(faq).toHaveLength(3);
    for (const item of faq) {
      expect(item.question.endsWith("?")).toBe(true);
      expect(item.answer.length).toBeGreaterThan(40);
      expect(item.answer).not.toContain("**");
    }
    const blocks = parseBlocks(post!.body);
    expect(blocks.some((block) => block.kind === "table")).toBe(true);
    expect(blocks.some((block) => block.kind === "ol")).toBe(true);
    expect(blocks.some((block) => block.kind === "ul")).toBe(true);
  });

  test("allPosts is newest first and slugs are unique", () => {
    const slugs = POSTS.map((post) => post.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    const dates = allPosts().map((post) => post.date);
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(postBySlug("no-such-post")).toBeUndefined();
  });

  test("post 1 has four FAQ items and keeps the fingerprints byte-exact", () => {
    const post = postBySlug(POST1)!;
    const faq = parseFaq(post.body);
    expect(faq).toHaveLength(4);
    for (const item of faq) {
      expect(item.question.endsWith("?")).toBe(true);
      expect(item.answer.length).toBeGreaterThan(40);
      expect(item.answer).not.toContain("**");
    }
    expect(post.body).toContain(
      "d78ceae337fbc119a4412cfd2d0bea4ddb803b226a1496bf040870020f900027",
    );
    expect(post.body).toContain(
      "6a1967e38dd5397c58f924f0ded619ab3fb84243965f42da622d2f1ad34f1f40",
    );
    // No em dashes in post copy.
    expect(post.body).not.toContain("\u2014");
  });

  test("the body parses into the expected blocks", () => {
    const blocks = parseBlocks(postBySlug(POST1)!.body);
    const kinds = blocks.map((block) => block.kind);
    expect(kinds).toContain("code");
    expect(kinds).toContain("table");
    expect(kinds).toContain("ul");
    expect(kinds).toContain("ol");
    expect(kinds).toContain("faq");
    const table = blocks.find((block) => block.kind === "table");
    expect(table && table.kind === "table" ? table.rows.length : 0).toBe(5);
    const code = blocks.find((block) => block.kind === "code");
    expect(code && code.kind === "code" ? code.text.split("\n").length : 0).toBe(4);
    const faq = blocks.find((block) => block.kind === "faq");
    expect(faq && faq.kind === "faq" ? faq.items.length : 0).toBe(4);
    // The H1 is the page title, never a second one in the body.
    expect(postBySlug(POST1)!.body.trimStart().startsWith("# ")).toBe(false);
  });

  test("furtherReading lists only published posts", () => {
    for (const path of [
      "/compare/excel",
      "/compare/tenderlake",
      "/solutions/education",
      "/examples/karu-lift-tender",
    ]) {
      expect(furtherReading(path).map((post) => post.slug)).toEqual([POST1]);
    }
    // Post 4 lights up the four sector pages that already named its slug.
    for (const path of [
      "/solutions/local-government",
      "/solutions/construction-and-facilities",
      "/solutions/public-sector-health",
      "/solutions/it-and-digital-services",
    ]) {
      expect(furtherReading(path).map((post) => post.slug)).toEqual([POST4]);
    }
    // Post 5 lights up the Loopio comparison page that already named its slug.
    expect(furtherReading("/compare/loopio").map((post) => post.slug)).toEqual([POST5]);
    // Planned slugs are filtered out until their post lands.
    expect(furtherReading("/compare/autogenai")).toEqual([]);
    expect(furtherReading("/solutions/bid-consultancies").map((post) => post.slug)).toEqual([
      POST2,
      POST3,
    ]);
    expect(furtherReading("/no-such-page")).toEqual([]);
  });

  test("sitemap lists the blog index, post 1 and the template page", () => {
    const sitemap = readFileSync(
      new URL("../../public/sitemap.xml", import.meta.url),
      "utf8",
    );
    expect(sitemap).toContain("<loc>https://www.tendershred.com/blog</loc>");
    expect(sitemap).toContain(
      "<loc>https://www.tendershred.com/blog/tender-compliance-matrix</loc>",
    );
    expect(sitemap).toContain(
      "<loc>https://www.tendershred.com/blog/how-to-read-a-tender-document</loc>",
    );
    expect(sitemap).toContain(
      "<loc>https://www.tendershred.com/blog/bid-no-bid-dealbreakers</loc>",
    );
    expect(sitemap).toContain(
      "<loc>https://www.tendershred.com/blog/mandatory-vs-desirable-requirements</loc>",
    );
    expect(sitemap).toContain("<loc>https://www.tendershred.com/blog/loopio-pricing</loc>");
    expect(sitemap).toContain(
      "<loc>https://www.tendershred.com/resources/compliance-matrix-template</loc>",
    );
    expect(sitemap.match(/<url>/g)?.length).toBe(28);
  });
});
