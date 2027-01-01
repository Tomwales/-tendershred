/**
 * POST /api/analytics, record one first-party usage event.
 *
 * Body: JSON `{ name, anonId?, props? }`, at most 1 KB. The name and every
 * prop key and value are checked against the allowlist in
 * `~/lib/analytics/events`; anything unknown is refused with 400. The signed-in
 * account (if any) is read from the session on the server, never from the
 * body. No document text, filename, email, hash or IP address is stored.
 */

import { createFileRoute } from "@tanstack/react-router";

import { MAX_BODY_BYTES, readAnonId, validateAnalyticsPayload } from "~/lib/analytics/events";
import { recordEvent } from "~/lib/analytics/server";
import { currentUser } from "~/lib/auth/session";
import { getStore } from "~/lib/store";

function refuse(error: string, status: number): Response {
  return Response.json({ ok: false, error }, { status });
}

export const Route = createFileRoute("/api/analytics")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const raw = await request.text();
        if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
          return refuse("body too large", 413);
        }

        let payload: unknown;
        try {
          payload = JSON.parse(raw);
        } catch {
          return refuse("body is not JSON", 400);
        }

        const check = validateAnalyticsPayload(payload);
        if (!check.ok) return refuse(check.error, 400);

        const body = payload as { anonId?: unknown };
        // The browser cannot say who it is: the account comes from the session.
        const user = await currentUser().catch(() => null);
        await recordEvent(getStore(), {
          name: check.event.name,
          props: check.event.props,
          anonId: readAnonId(body.anonId),
          userId: user?.id ?? null,
        });
        return Response.json({ ok: true }, { status: 202 });
      },
    },
  },
});
