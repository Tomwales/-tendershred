/**
 * Per-route SEO metadata: exact titles and descriptions, canonical links,
 * Open Graph / Twitter cards and JSON-LD structured data.
 *
 * Every value here is plain data returned from a route's `head()`, nothing in
 * this file runs in the browser or calls a service.
 */

import { PLANS } from "~/lib/plans";

export const SITE_URL = "https://www.tendershred.com";
export const SITE_NAME = "TenderShred";

/** Absolute canonical URL for a path. No trailing slash except the homepage. */
export function canonicalUrl(path: string): string {
  if (path === "/") return `${SITE_URL}/`;
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

export interface PageSeo {
  /** Route path, e.g. "/pricing". Used for canonical and og:url. */
  path: string;
  title: string;
  description: string;
  /** Add Open Graph + Twitter card tags (marketing pages only). */
  og?: boolean;
  /** Social preview image path under public/, e.g. "/images/blog/<slug>.png". */
  image?: string;
  /** Alt text for the social preview image. */
  imageAlt?: string;
  /** noindex,nofollow and no canonical (app pages). */
  noindex?: boolean;
  /** JSON-LD documents rendered as <script type="application/ld+json">. */
  jsonLd?: object[];
}

function jsonLdScript(data: object) {
  return {
    type: "application/ld+json",
    // `<` is escaped so a string can never close the script tag early.
    children: JSON.stringify(data).replace(/</g, "\\u003c"),
  };
}

export function seoHead(seo: PageSeo) {
  const url = canonicalUrl(seo.path);
  return {
    meta: [
      { title: seo.title },
      { name: "description", content: seo.description },
      ...(seo.noindex
        ? [{ name: "robots", content: "noindex,nofollow" }]
        : []),
      ...(seo.og
        ? [
            { property: "og:title", content: seo.title },
            { property: "og:description", content: seo.description },
            { property: "og:type", content: "website" },
            { property: "og:url", content: url },
            { property: "og:site_name", content: SITE_NAME },
            ...(seo.image
              ? [
                  { property: "og:image", content: canonicalUrl(seo.image) },
                  ...(seo.imageAlt
                    ? [{ property: "og:image:alt", content: seo.imageAlt }]
                    : []),
                  { name: "twitter:card", content: "summary_large_image" },
                  { name: "twitter:image", content: canonicalUrl(seo.image) },
                  ...(seo.imageAlt
                    ? [{ name: "twitter:image:alt", content: seo.imageAlt }]
                    : []),
                ]
              : [{ name: "twitter:card", content: "summary" }]),
          ]
        : []),
    ],
    links: seo.noindex
      ? []
      : [{ rel: "canonical", href: url }],
    ...(seo.jsonLd && seo.jsonLd.length
      ? { scripts: seo.jsonLd.map(jsonLdScript) }
      : {}),
  };
}

const PLAN_OFFER_DESCRIPTIONS = {
  free: "The live demo and the sample export: paste a tender, get the matrix, no account needed.",
  single: "One tender credit: one shred, matrix, coverage and gap list, outline export.",
  solo: `Up to ${PLANS.solo.activeTenders} active tenders, evidence library and coverage scoring, executive summary, all exports, billed monthly.`,
  bid_pro: `The full pipeline for up to ${PLANS.bid_pro.activeTenders} active tenders, billed monthly.`,
} as const;

/** One Offer per plan, read from the plans module so prices cannot drift. */
const PLAN_OFFERS = Object.values(PLANS).map((plan) => {
  const price = plan.priceUsd.toFixed(2);
  const offer = {
    "@type": "Offer",
    name: plan.name,
    description: PLAN_OFFER_DESCRIPTIONS[plan.id],
    price,
    priceCurrency: "USD",
  };
  if (plan.billing === "month") {
    return {
      ...offer,
      priceSpecification: {
        "@type": "UnitPriceSpecification",
        price,
        priceCurrency: "USD",
        billingDuration: "P1M",
      },
    };
  }
  return offer;
});

export const HOME_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      name: SITE_NAME,
      url: SITE_URL,
    },
    {
      "@type": "WebSite",
      name: SITE_NAME,
      url: SITE_URL,
    },
    {
      "@type": "SoftwareApplication",
      name: SITE_NAME,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: SITE_URL,
      offers: PLAN_OFFERS,
    },
  ],
};

/** Multi-level breadcrumb: Home > ...items, in order. */
export function breadcrumbTrailJsonLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: canonicalUrl("/"),
      },
      ...items.map((item, index) => ({
        "@type": "ListItem",
        position: index + 2,
        name: item.name,
        item: canonicalUrl(item.path),
      })),
    ],
  };
}

/** The TenderShred Organization node, used as a blog post's author and publisher. */
export const ORGANIZATION_JSON_LD = {
  "@type": "Organization",
  name: SITE_NAME,
  url: SITE_URL,
};

export interface BlogPostingInput {
  title: string;
  description: string;
  /** ISO date, e.g. "2026-12-23". */
  date: string;
  updated?: string;
  path: string;
  /** Featured image path under public/; made absolute in the JSON-LD. */
  image?: string;
}

/**
 * BlogPosting for a single post. The author and publisher are the TenderShred
 * Organization, never a made-up person, and mainEntityOfPage is the canonical
 * URL. No Review or AggregateRating: there are no reviews.
 */
export function blogPostingJsonLd(post: BlogPostingInput) {
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.description,
    datePublished: post.date,
    dateModified: post.updated ?? post.date,
    author: ORGANIZATION_JSON_LD,
    publisher: ORGANIZATION_JSON_LD,
    mainEntityOfPage: canonicalUrl(post.path),
    ...(post.image ? { image: canonicalUrl(post.image) } : {}),
  };
}

/** The /blog index: name, url and every post with its URL and datePublished. */
export function blogJsonLd(
  name: string,
  path: string,
  posts: { title: string; path: string; date: string }[],
) {
  return {
    "@context": "https://schema.org",
    "@type": "Blog",
    name,
    url: canonicalUrl(path),
    blogPost: posts.map((post) => ({
      "@type": "BlogPosting",
      headline: post.title,
      url: canonicalUrl(post.path),
      datePublished: post.date,
    })),
  };
}

/**
 * FAQPage built from the same questions and answers visible on the page.
 * Markup is for machine readers; no FAQ item is added that a visitor cannot see.
 */
export function faqPageJsonLd(items: { question: string; answer: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

/** Home > page breadcrumb for a top-level marketing page. */
export function breadcrumbJsonLd(path: string, name: string) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: canonicalUrl("/"),
      },
      {
        "@type": "ListItem",
        position: 2,
        name,
        item: canonicalUrl(path),
      },
    ],
  };
}
