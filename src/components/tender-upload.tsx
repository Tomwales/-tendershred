/**
 * Document upload control.
 *
 * Posts one PDF/DOCX/TXT file to /api/extract and hands the cleaned text plus
 * the parsed matrix back to the page. Validation happens here for instant
 * feedback and again on the server, which is the only one that matters.
 */

import { useCallback, useRef, useState } from "react";
import { Loader2, Upload } from "lucide-react";

import type { PageSpan, ParseResult } from "~/lib/parser/types";
import {
  ACCEPT_ATTRIBUTE,
  ACCEPTED_EXTENSIONS,
  formatBytes,
  MAX_UPLOAD_BYTES,
} from "~/lib/extract/types";

export interface ExtractedDocument {
  fileName: string;
  kind: "pdf" | "docx" | "txt";
  pages: number | null;
  /** Where each PDF page starts in `text`, the parser turns these into row provenance. */
  pageSpans: PageSpan[];
  text: string;
  notes: string[];
  parse: ParseResult;
}

interface ExtractApiResponse {
  ok: boolean;
  error?: string;
  fileName?: string;
  kind?: "pdf" | "docx" | "txt";
  pages?: number | null;
  pageSpans?: PageSpan[];
  text?: string;
  notes?: string[];
  parse?: ParseResult;
}

function validate(file: File): string | null {
  if (file.size === 0) return "That file is empty.";
  if (file.size > MAX_UPLOAD_BYTES) {
    return `That file is ${formatBytes(file.size)}. The limit is ${formatBytes(MAX_UPLOAD_BYTES)}. Split the tender or upload a smaller export.`;
  }
  const name = file.name.toLowerCase();
  const supported = ACCEPTED_EXTENSIONS.some((ext) => name.endsWith(ext));
  const looksPlain = file.type === "text/plain" && name.indexOf(".") === -1;
  if (!supported && !looksPlain) {
    return `“${file.name}” is not a supported file. Upload a PDF, DOCX or TXT file.`;
  }
  return null;
}

export function TenderUpload({
  onExtracted,
  disabled = false,
  hint = "PDF, DOCX or TXT · up to 10 MB",
  actionLabel = "Upload tender file",
}: {
  onExtracted: (document: ExtractedDocument) => void;
  disabled?: boolean;
  hint?: string;
  actionLabel?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const upload = useCallback(
    async (file: File) => {
      const problem = validate(file);
      if (problem) {
        setError(problem);
        return;
      }

      setBusy(true);
      setError(null);
      try {
        const body = new FormData();
        body.append("file", file);
        const response = await fetch("/api/extract", { method: "POST", body });
        const payload = (await response.json().catch(() => null)) as ExtractApiResponse | null;

        if (!response.ok || !payload?.ok || !payload.text || !payload.parse) {
          setError(payload?.error ?? "That document could not be read. Try another export.");
          return;
        }

        onExtracted({
          fileName: payload.fileName ?? file.name,
          kind: payload.kind ?? "txt",
          pages: payload.pages ?? null,
          pageSpans: payload.pageSpans ?? [],
          text: payload.text,
          notes: payload.notes ?? [],
          parse: payload.parse,
        });
      } catch {
        setError("The upload did not reach the server. Check the file and try again.");
      } finally {
        setBusy(false);
        if (inputRef.current) inputRef.current.value = "";
      }
    },
    [onExtracted],
  );

  return (
    <div
      onDragOver={(event) => {
        if (disabled || busy) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (disabled || busy) return;
        const file = event.dataTransfer.files?.[0];
        if (file) void upload(file);
      }}
      className={`inline-flex max-w-full flex-wrap items-center gap-2 rounded-lg border border-dashed px-1.5 py-1.5 transition ${
        dragging
          ? "border-ink bg-well"
          : "border-line bg-surface"
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_ATTRIBUTE}
        className="sr-only"
        aria-label="Tender document"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={disabled || busy}
        className="btn-ui btn-ui-secondary btn-ui-sm"
      >
        {busy ? (
          <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Upload aria-hidden className="h-3.5 w-3.5" />
        )}
        {busy ? "Reading file…" : actionLabel}
      </button>
      <span className="pr-1.5 text-[12px] text-meta">{hint}</span>
      {error ? (
        <p role="alert" className="basis-full px-1.5 pb-1 text-[12px] text-brand">
          {error}
        </p>
      ) : null}
    </div>
  );
}
