import { createFileRoute } from "@tanstack/react-router";

import { SolutionPageView } from "~/components/solution-page";
import { karuFigureStrings } from "~/lib/examples/karu-figures";
import { getKaruLiftProof } from "~/lib/examples/karu-lift";
import { breadcrumbTrailJsonLd, seoHead } from "~/lib/seo";
import { solutionBySlug } from "~/lib/solutions";

export const Route = createFileRoute("/solutions/education")({
  // The worked-example figures in this page's copy come from the parse.
  loader: async () => karuFigureStrings(await getKaruLiftProof()),
  head: ({ loaderData }) => {
    const page = solutionBySlug("education", loaderData);
    return seoHead({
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
    });
  },
  component: EducationSolutionPage,
});

function EducationSolutionPage() {
  const page = solutionBySlug("education", Route.useLoaderData());
  return <SolutionPageView page={page} />;
}
