import { createFileRoute } from "@tanstack/react-router";

import privacyMarkdown from "../../content/legal/privacy.md?raw";
import { LegalPage } from "~/components/legal-page";
import { seoHead } from "~/lib/seo";

export const Route = createFileRoute("/privacy")({
  head: () =>
    seoHead({
      path: "/privacy",
      title: "Privacy policy | TenderShred",
      description:
        "What TenderShred stores, why, who processes it, how long it is kept, and how to exercise your rights.",
    }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return <LegalPage markdown={privacyMarkdown} />;
}
