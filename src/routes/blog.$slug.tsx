import { Link, createFileRoute, notFound } from "@tanstack/react-router";

import { BlogBody } from "~/components/blog-post";
import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { formatPostDate, parseBlocks, parseFaq, postBySlug, postPath } from "~/lib/blog";
import {
  blogPostingJsonLd,
  breadcrumbTrailJsonLd,
  faqPageJsonLd,
  seoHead,
} from "~/lib/seo";

export const Route = createFileRoute("/blog/$slug")({
  loader: ({ params }) => {
    const post = postBySlug(params.slug);
    if (!post) throw notFound();
    return post;
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return seoHead({
        path: "/blog",
        title: "Post not found | TenderShred",
        description: "That blog post does not exist.",
        noindex: true,
      });
    }
    const post = loaderData;
    const path = postPath(post);
    const faq = parseFaq(post.body);
    return seoHead({
      path,
      title: `${post.title} | TenderShred`,
      description: post.description,
      og: true,
      image: post.image,
      imageAlt: post.imageAlt,
      jsonLd: [
        blogPostingJsonLd({
          title: post.title,
          description: post.description,
          date: post.date,
          updated: post.updated,
          path,
          image: post.image,
        }),
        breadcrumbTrailJsonLd([
          { name: "Blog", path: "/blog" },
          { name: post.title, path },
        ]),
        ...(faq.length ? [faqPageJsonLd(faq)] : []),
      ],
    });
  },
  component: BlogPostPage,
});

function BlogPostPage() {
  const post = Route.useLoaderData();
  const blocks = parseBlocks(post.body);

  return (
    <div className="min-h-dvh bg-paper text-ink selection:bg-brand/20">
      <SiteHeader active="blog" maxWidth="max-w-4xl" />

      <main className="mx-auto max-w-4xl px-5 pb-24 pt-14 sm:px-8">
        <nav
          aria-label="Breadcrumb"
          className="font-mono text-[11px] uppercase tracking-[0.2em] text-soft"
        >
          <Link to="/blog" className="transition hover:text-ink">
            Blog
          </Link>
          <span aria-hidden className="mx-2">
            ›
          </span>
          <span className="text-ink">{formatPostDate(post.date)}</span>
        </nav>

        <article className="mt-6">
          <header className="max-w-3xl">
            <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
              Blog // {post.targetQuery}
            </p>
            <h1 className="mt-4 text-balance text-4xl font-semibold leading-[1.05] tracking-tight text-ink sm:text-5xl">
              {post.title}
            </h1>
          </header>

          <img
            src={post.image}
            alt={post.imageAlt}
            width={1536}
            height={1024}
            className="mt-8 aspect-[3/2] w-full rounded-xl border border-line object-cover"
          />

          <BlogBody blocks={blocks} />
        </article>

        <section className="mt-16 border-t border-hairline pt-10">
          <h2 className="text-2xl font-semibold tracking-tight text-ink">
            Try it on your own tender
          </h2>
          <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
            Paste a tender or drop the PDF into the free demo (no account, no email
            address) and look at the matrix it returns. When you want the matrix as
            a permanent record: a{" "}
            <strong className="font-mono text-ink">$49</strong> Single Tender Pack
            buys one tender shred with the exports,{" "}
            <strong className="font-mono text-ink">$199 a month</strong> is Solo with up
            to 5 active tenders, and{" "}
            <strong className="font-mono text-ink">$499 a month</strong> is the Bid Pro
            Workspace with up to 15 active tenders, the evidence library and coverage
            scoring. One person per account, prices in USD.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link to="/" className="btn btn-primary btn-md">
              Shred a tender, no signup
            </Link>
            <Link to="/pricing" className="btn btn-secondary btn-md">
              See pricing
            </Link>
            <Link to="/blog" className="btn btn-secondary btn-md">
              All posts
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter maxWidth="max-w-4xl" />
    </div>
  );
}
