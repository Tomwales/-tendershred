# TenderShred site: notes for agents

TenderShred is a B2B SaaS tool that turns raw tender/RFP text into a scored compliance matrix.
This folder is the whole site and app: TanStack Start (React 19 + Vite + Tailwind v4) on port 3000.

## Commands

- `bun run dev` starts the dev server on http://localhost:3000. It must be running for the working copy to answer.
- `bun run test` runs the unit test suite (parser, matrix, matching, summary, extraction, billing, compliance, share, store, auth, export, amendments, blog). Run it before reporting a code change done.
- `bun run build` produces the production build. `bun run start` serves it.
- Do NOT run `bun run publish` or `bun run go-live`: publishing is done by the team lead from the platform, never by a member.

## Layout

- `src/routes/` holds the pages: `index.tsx` (landing), `pricing.tsx`, `blog.index.tsx`, `blog.$slug.tsx`, `solutions.*`, `compare.*`, `examples.*`, plus the signed-in app routes (dashboard, profile, projects).
- `src/lib/` holds the deterministic engine: parser, matrix, matching, summary, extract, compliance, billing, share, store, auth, export, amendments, and `blog.ts` (all four posts, bodies and FAQ live in that one file).
- `src/components/` holds shared UI (header, footer, legal-page, matrix components).
- `content/legal/` holds policy text; `public/` holds static assets (sitemap.xml, llms.txt, robots.txt, images).
- `fixtures/` holds test tenders, including the 93-page Karu lift tender used by the worked example and blog posts.

## Conventions

- Everything is deterministic code. No LLM calls, no vector APIs. The same tender text always yields the same matrix.
- No em dashes in any site copy, export or content string.
- Visual language: `#FAFAFA` canvas, white cards with 1px `#E5E7EB` border and soft shadow, Inter for text, self-hosted JetBrains Mono for IDs and hashes. Red is only for primary CTAs and Mandatory / Dealbreaker flags.
- Public copy must stay truthful: never claim customer logos, testimonials, ratings or certifications; never state a figure that is not derived from real code or a real parse.
- Blog posts: add to `src/lib/blog.ts` (POSTS entry, body, FAQ), keep the slug in `public/sitemap.xml` and `public/llms.txt`, and extend `src/lib/blog.test.ts`.

## Data and secrets

- Postgres via `DATABASE_URL` in the environment (managed Postgres); an embedded JSON store in `.data/` is the local fallback. Never commit `.env` files, `.data/`, or any secret.
- Secrets come from environment variables only (`PADDLE_*`, `STORAGE_*`, `DATABASE_URL`). Never print or commit their values.
- `src/routeTree.gen.ts`, `dist/`, `.run/`, `node_modules/` are generated and git-ignored.

## Workflow

- Branch from `main`, commit, push the feature branch and open a pull request. The lead reviews and merges.
- Leave the default branch checked out with a clean tree when you finish.
- Verify changes on the working site (http://localhost:3000) before reporting done.
