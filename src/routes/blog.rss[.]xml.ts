/**
 * GET /blog/rss.xml: an RSS 2.0 feed of every published post, newest first.
 * Read straight from src/lib/blog.ts, so a new post appears here the moment it
 * is in POSTS.
 */
import { createFileRoute } from "@tanstack/react-router";

import { allPosts, postPath } from "~/lib/blog";
import { SITE_NAME, canonicalUrl } from "~/lib/seo";

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildFeed(): string {
  const items = allPosts()
    .map((post) => {
      const url = canonicalUrl(postPath(post));
      const pubDate = new Date(`${post.date}T00:00:00Z`).toUTCString();
      return [
        "    <item>",
        `      <title>${escapeXml(post.title)}</title>`,
        `      <link>${escapeXml(url)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(url)}</guid>`,
        `      <description>${escapeXml(post.description)}</description>`,
        `      <pubDate>${pubDate}</pubDate>`,
        "    </item>",
      ].join("\n");
    })
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0">',
    "  <channel>",
    `    <title>${escapeXml(`${SITE_NAME} blog`)}</title>`,
    `    <link>${escapeXml(canonicalUrl("/blog"))}</link>`,
    `    <description>${escapeXml("Guides to tender compliance matrices and bid management from TenderShred.")}</description>`,
    "    <language>en</language>",
    `    <atom:link xmlns:atom="http://www.w3.org/2005/Atom" href="${escapeXml(canonicalUrl("/blog/rss.xml"))}" rel="self" type="application/rss+xml"/>`,
    items,
    "  </channel>",
    "</rss>",
    "",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

export const Route = createFileRoute("/blog/rss.xml")({
  server: {
    handlers: {
      GET: () =>
        new Response(buildFeed(), {
          headers: {
            "Content-Type": "application/rss+xml; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
          },
        }),
    },
  },
});
