import { createServerFn } from "@tanstack/react-start";

import { parseTender } from "~/lib/parser";
import type { ParseResult } from "~/lib/parser";

/**
 * Server function that runs the deterministic parser.
 * POST so the gateway never replays the same paste.
 */
export const shredTender = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const text =
      typeof input === "object" && input !== null && "text" in input
        ? String((input as { text: unknown }).text ?? "")
        : "";
    return { text };
  })
  .handler(async ({ data }): Promise<ParseResult> => {
    return parseTender(data.text);
  });
