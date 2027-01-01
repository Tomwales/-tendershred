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

/** First-party analytics disclosure, kept in step with the implementation. */
const ANALYTICS_SECTION = `
## Analytics

TenderShred uses first-party analytics only: a small set of anonymous usage events, such as a demo shred running or an export being made, recorded on our own server. The browser keeps one random anonymous event id in local storage, and events from a signed-in account are linked to that account's id on the server. Events never include document text, quotes, filenames, evidence, hashes, email addresses or card data, and we use no advertising cookies. Events are deleted after 90 days.
`;

function PrivacyPage() {
  return <LegalPage markdown={`${privacyMarkdown}${ANALYTICS_SECTION}`} />;
}
