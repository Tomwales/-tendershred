/**
 * POST /api/extract, upload a tender document, get cleaned text + matrix.
 *
 * multipart/form-data with a single `file` field. The bytes never leave this
 * server: extraction and parsing both happen here, in deterministic code.
 */

import { createFileRoute } from "@tanstack/react-router";

import {
  ExtractError,
  extractDocument,
  formatBytes,
  MAX_UPLOAD_BYTES,
  SUPPORTED_LABEL,
} from "~/lib/extract";
import { parseTender } from "~/lib/parser";
import type { PageSpan } from "~/lib/parser";

export interface ExtractResponse {
  ok: boolean;
  error?: string;
  fileName?: string;
  kind?: "pdf" | "docx" | "txt";
  pages?: number | null;
  pageSpans?: PageSpan[];
  text?: string;
  notes?: string[];
  parse?: ReturnType<typeof parseTender>;
}

function fail(message: string, status: number): Response {
  return Response.json({ ok: false, error: message } satisfies ExtractResponse, { status });
}

export const Route = createFileRoute("/api/extract")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return fail("Upload a file as multipart/form-data.", 400);
        }

        const file = form.get("file");
        if (!(file instanceof File)) {
          return fail(`Choose a ${SUPPORTED_LABEL} file to upload.`, 400);
        }
        if (file.size === 0) {
          return fail("That file is empty.", 400);
        }
        if (file.size > MAX_UPLOAD_BYTES) {
          return fail(
            `That file is ${formatBytes(file.size)}. The limit is ${formatBytes(MAX_UPLOAD_BYTES)}. Split the tender or upload a smaller export.`,
            413,
          );
        }

        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          const extraction = await extractDocument({
            fileName: file.name,
            mimeType: file.type,
            bytes,
          });
          const parse = parseTender(extraction.text, { pageSpans: extraction.pageSpans });

          return Response.json({
            ok: true,
            fileName: extraction.fileName,
            kind: extraction.kind,
            pages: extraction.pages,
            pageSpans: extraction.pageSpans,
            text: extraction.text,
            notes: extraction.notes,
            parse,
          } satisfies ExtractResponse);
        } catch (error) {
          if (error instanceof ExtractError) return fail(error.message, 400);
          return fail("That document could not be read. Try another export.", 500);
        }
      },
    },
  },
});
