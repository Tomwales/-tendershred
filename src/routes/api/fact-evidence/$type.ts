/**
 * GET /api/fact-evidence/:type, a fresh, short-lived link to one fact's
 * uploaded document.
 *
 * The database holds a storage key, never a URL, because links expire. The row
 * on /profile links here, and each visit mints a new five-minute link after
 * checking the session and that the key belongs to this account.
 */

import { createFileRoute } from "@tanstack/react-router";

import { currentUser } from "~/lib/auth/session";
import { fileUrl, isStorageSetUp } from "~/files";
import { isFactType } from "~/lib/compliance/catalogue";
import { getStore } from "~/lib/store";

export const Route = createFileRoute("/api/fact-evidence/$type")({
  server: {
    handlers: {
      GET: async ({ params }: { params: { type: string } }) => {
        const user = await currentUser();
        if (!user) return new Response("Sign in first.", { status: 401 });
        if (!isStorageSetUp()) return new Response("File storage is not set up.", { status: 404 });
        if (!isFactType(params.type)) return new Response("Not found.", { status: 404 });

        const fact = await getStore().compliance.find(user.id, params.type);
        const key = fact?.evidenceKey;
        // Only this account's own prefix is ever addressable.
        if (!key || !key.startsWith(`${user.id}/`)) {
          return new Response("No document attached to this fact.", { status: 404 });
        }

        const url = await fileUrl(key, fact?.evidenceFileName);
        return new Response(null, {
          status: 302,
          headers: { location: url, "cache-control": "no-store" },
        });
      },
    },
  },
});
