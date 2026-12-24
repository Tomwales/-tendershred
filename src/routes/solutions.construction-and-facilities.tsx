import { createFileRoute } from "@tanstack/react-router";

import { SolutionPageView } from "~/components/solution-page";
import { breadcrumbTrailJsonLd, seoHead } from "~/lib/seo";
import { solutionBySlug } from "~/lib/solutions";

const page = solutionBySlug("construction-and-facilities");

export const Route = createFileRoute("/solutions/construction-and-facilities")({
  head: () =>
    seoHead({
      path: page.path,
      title: page.seoTitle,
      description: page.metaDescription,
      og: true,
      jsonLd: [
        breadcrumbTrailJsonLd([
          { name: "Solutions", path: "/solutions" },
          { name: page.label, path: page.path },
        ]),
      ],
    }),
  component: () => <SolutionPageView page={page} />,
});
