import { Link, createFileRoute } from "@tanstack/react-router";

import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import { allPosts, formatPostDate, postPath } from "~/lib/blog";
import { karuFigureStrings } from "~/lib/examples/karu-figures";
import { getKaruLiftProof } from "~/lib/examples/karu-lift";
import { blogJsonLd, breadcrumbTrailJsonLd, seoHead } from "~/lib/seo";

const PAGE_TITLE = "The TenderShred blog";
const PAGE_DESCRIPTION =
  "Practical guides to tender compliance matrices and bid management: what goes in a matrix, how to build one by hand, the five compliance verdicts, and a worked row from a real tender. Free template included.";

export const Route = createFileRoute("/blog/")({
  // The worked-example page count comes from the parse of the stored tender.
  loader: async () => karuFigureStrings(await getKaruLiftProof()),
  head: () => {
    const featured = allPosts()[0];
    return seoHead({
      path: "/blog",
      title: `${PAGE_TITLE} | TenderShred`,
      description: PAGE_DESCRIPTION,
      og: true,
      image: featured?.image,
      imageAlt: featured?.imageAlt,
      jsonLd: [
        blogJsonLd(
          PAGE_TITLE,
          "/blog",
          allPosts().map((post) => ({
            title: post.title,
            path: postPath(post),
            date: post.date,
          })),
        ),
        breadcrumbTrailJsonLd([{ name: "Blog", path: "/blog" }]),
      ],
    });
  },
  component: BlogIndexPage,
});

function BlogIndexPage() {
  const posts = allPosts();
  const figures = Route.useLoaderData();

  return (
    <div className="min-h-dvh bg-paper text-ink selection:bg-brand/20">
      <SiteHeader active="blog" maxWidth="max-w-4xl" />

      <main className="mx-auto max-w-4xl px-5 pb-24 pt-14 sm:px-8">
        <section className="max-w-3xl">
          <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
            Blog
          </p>
          <h1 className="mt-4 text-balance text-4xl font-semibold leading-[1.05] tracking-tight text-ink sm:text-5xl">
            The TenderShred blog<span className="text-brand">.</span>
          </h1>
          <p className="mt-5 text-[16px] leading-relaxed text-strong">
            How tender compliance matrices are built, how to read a tender without
            missing a requirement, and what to do when the document changes. Every
            post is dated, quotes the real numbers, and links to the page it is
            about.
          </p>
        </section>

        <section className="mt-12 flex flex-col gap-4" aria-label="Posts">
          {posts.map((post) => (
            <article
              key={post.slug}
              className="card-elevated card-interactive p-6 sm:flex sm:items-start sm:gap-6"
            >
              <Link
                to="/blog/$slug"
                params={{ slug: post.slug }}
                tabIndex={-1}
                aria-hidden="true"
                className="mb-4 block shrink-0 overflow-hidden rounded-lg border border-line sm:mb-0 sm:w-56"
              >
                <img
                  src={post.image}
                  alt=""
                  width={1536}
                  height={1024}
                  loading="lazy"
                  className="aspect-[3/2] w-full object-cover"
                />
              </Link>
              <div className="min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-soft">
                  {formatPostDate(post.date)}
                </p>
                <h2 className="mt-2 text-xl font-semibold leading-snug tracking-tight text-ink">
                  <Link
                    to="/blog/$slug"
                    params={{ slug: post.slug }}
                    className="transition hover:text-brand"
                  >
                    {post.title}
                  </Link>
                </h2>
                <p className="mt-2 max-w-3xl text-[14.5px] leading-relaxed text-body">
                  {post.description}
                </p>
                <Link
                  to="/blog/$slug"
                  params={{ slug: post.slug }}
                  className="mt-4 inline-block font-mono text-[11px] uppercase tracking-[0.16em] text-ink underline underline-offset-4 transition hover:text-brand"
                >
                  Read the post
                  <span aria-hidden="true" className="ml-1 inline-block">
                    →
                  </span>
                </Link>
              </div>
            </article>
          ))}
        </section>

        <section className="mt-16 border-t border-hairline pt-10">
          <h2 className="text-2xl font-semibold tracking-tight text-ink">
            The pages behind the posts
          </h2>
          <p className="mt-4 max-w-3xl text-[14.5px] leading-relaxed text-body">
            Every post links to a page that shows the work: the live demo, the
            worked example on a real {figures.pages}-page tender, the comparisons,
            and the pricing.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link to="/" className="btn btn-primary btn-md">
              Shred a tender, no signup
            </Link>
            <Link to="/pricing" className="btn btn-secondary btn-md">
              See pricing
            </Link>
            <Link to="/compare" className="btn btn-secondary btn-md">
              All comparisons
            </Link>
            <Link to="/solutions" className="btn btn-secondary btn-md">
              Solutions
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter maxWidth="max-w-4xl" />
    </div>
  );
}
