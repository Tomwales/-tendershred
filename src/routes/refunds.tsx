import { createFileRoute } from "@tanstack/react-router";

import refundsMarkdown from "../../content/legal/refunds.md?raw";
import { LegalPage } from "~/components/legal-page";
import { seoHead } from "~/lib/seo";

export const Route = createFileRoute("/refunds")({
  head: () =>
    seoHead({
      path: "/refunds",
      title: "Refund and cancellation policy | TenderShred",
      description:
        "How refunds and cancellations work for the $49 Single Tender Pack, the $199 Solo plan and the $499 Bid Pro Workspace.",
    }),
  component: RefundsPage,
});

function RefundsPage() {
  return <LegalPage markdown={refundsMarkdown} />;
}
