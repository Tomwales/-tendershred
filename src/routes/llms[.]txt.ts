import { createFileRoute } from "@tanstack/react-router";

import { karuLiftFigures } from "~/lib/examples/karu-lift";
import { buildLlmsTxt } from "~/lib/llms";

export const Route = createFileRoute("/llms.txt")({
  server: {
    handlers: {
      // Served at request time so the worked-example counts come from the parse.
      GET: () =>
        new Response(buildLlmsTxt(karuLiftFigures()), {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
          },
        }),
    },
  },
});
