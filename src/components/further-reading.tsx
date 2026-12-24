import { Link } from "@tanstack/react-router";

import { formatPostDate, furtherReading } from "~/lib/blog";

/**
 * "Further reading" block for the compare, solutions and worked example pages.
 * Driven by furtherReading(path) in blog.ts: only posts that exist in POSTS are
 * listed, so a planned slug never links to a 404 and the block appears by itself
 * the day its post is published.
 */
export function FurtherReading({ path }: { path: string }) {
  const posts = furtherReading(path);
  if (posts.length === 0) return null;

  return (
    <section
      aria-labelledby="further-reading"
      className="mt-16 border-t border-hairline pt-10"
    >
      <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-soft">
        Further reading
      </p>
      <h2 id="further-reading" className="mt-3 text-2xl font-semibold tracking-tight text-ink">
        Further reading
      </h2>
      <ul className="mt-6 grid gap-4 md:grid-cols-2">
        {posts.map((post) => (
          <li key={post.slug} className="h-full">
            <Link
              to="/blog/$slug"
              params={{ slug: post.slug }}
              className="card-elevated card-interactive group flex h-full flex-col p-5"
            >
              <span className="text-[15px] font-semibold leading-snug text-ink transition group-hover:text-brand">
                {post.title}
              </span>
              <span className="mt-2 text-[13.5px] leading-relaxed text-body">
                {post.description}
              </span>
              <span className="mt-4 font-mono text-[10px] uppercase tracking-[0.16em] text-soft">
                {formatPostDate(post.date)} · Read the post{" "}
                <span
                  aria-hidden="true"
                  className="inline-block transition-transform duration-150 ease-out group-hover:translate-x-0.5"
                >
                  →
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
