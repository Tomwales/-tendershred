/**
 * What a compliance fact's uploaded document may be. Pure: no I/O, no server
 * imports, so the profile page and the server functions share one rule.
 */

/** 10MB: a certificate scan or a policy PDF, not a document dump. */
export const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024;

/** The only types accepted, and the label shown when one is refused. */
export const EVIDENCE_TYPES: Record<string, string> = {
  "application/pdf": "PDF",
  "image/jpeg": "JPG",
  "image/png": "PNG",
};

export const EVIDENCE_ACCEPT = ".pdf,.jpg,.jpeg,.png";
export const EVIDENCE_LABEL = "PDF, JPG or PNG";

export function formatEvidenceSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

/** One plain sentence for a refused file, or null when it is acceptable. */
export function checkEvidenceFile(contentType: string, size: number): string | null {
  if (!EVIDENCE_TYPES[contentType]) return `Attach a ${EVIDENCE_LABEL} file.`;
  if (size <= 0) return "That file is empty.";
  if (size > MAX_EVIDENCE_BYTES)
    return `That file is ${formatEvidenceSize(size)}. The limit is ${formatEvidenceSize(MAX_EVIDENCE_BYTES)}.`;
  return null;
}

/** A stored name, trimmed to something a row can show: no path, no control chars. */
export function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[\u0000-\u001f\u007f"]/g, "").trim();
  return cleaned.slice(0, 200) || "evidence";
}
