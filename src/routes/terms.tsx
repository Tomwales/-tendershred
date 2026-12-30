import { createFileRoute } from "@tanstack/react-router";

import termsMarkdown from "../../content/legal/terms.md?raw";
import { LegalPage } from "~/components/legal-page";
import { seoHead } from "~/lib/seo";

export const Route = createFileRoute("/terms")({
  head: () =>
    seoHead({
      path: "/terms",
      title: "Terms of service | TenderShred",
      description:
        "The terms that govern a TenderShred account and the Free, Single Tender Pack, Solo and Bid Pro Workspace plans.",
    }),
  component: TermsPage,
});

function TermsPage() {
  return <LegalPage markdown={termsMarkdown} />;
}
