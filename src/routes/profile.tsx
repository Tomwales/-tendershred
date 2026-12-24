import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";

import { PageShell } from "~/components/page-shell";
import { getViewer } from "~/lib/auth/actions";
import { FACT_CATALOGUE, isExpired, isExpiringSoon } from "~/lib/compliance";
import type { ComplianceFact, FactDefinition, FactGroup } from "~/lib/compliance";
import { NO_EXPIRY_WARNING, isExpiryMissing, validateExpiry } from "~/lib/compliance/expiry";
import {
  attachFactEvidence,
  createFactEvidenceUpload,
  removeFactEvidence,
} from "~/lib/compliance/evidence-file";
import {
  checkEvidenceFile,
  cleanFileName,
  EVIDENCE_ACCEPT,
  EVIDENCE_LABEL,
  formatEvidenceSize,
  MAX_EVIDENCE_BYTES,
} from "~/lib/compliance/evidence-limits";
import { getComplianceProfile, saveComplianceFact } from "~/lib/compliance/profile";
import { seoHead } from "~/lib/seo";

export const Route = createFileRoute("/profile")({
  head: () =>
    seoHead({
      path: "/profile",
      title: "Compliance profile | TenderShred",
      description: "The 28 company compliance facts evaluated against every tender requirement.",
      noindex: true,
    }),
  component: ProfilePage,
});

/** The honesty paragraph from the spec, verbatim. Never soften it. */
const HONESTY_PARAGRAPH =
  'A "Met" means you told us you hold this, with the reference and expiry you entered. We do not verify certificates with the issuer. A wrong fact produces a wrong verdict: the matrix quotes the tender, it does not audit you.';

/** An uploaded document that is not yet saved on a fact (the fact did not exist). */
interface PendingFile {
  key: string;
  fileName: string;
  contentType: string;
  size: number;
}

interface Draft {
  held: boolean;
  value: string;
  reference: string;
  issuedAt: string;
  expiresAt: string;
  noExpiry: boolean;
  evidenceName: string;
}

const EMPTY_DRAFT: Draft = {
  held: true,
  value: "",
  reference: "",
  issuedAt: "",
  expiresAt: "",
  noExpiry: false,
  evidenceName: "",
};

function draftFrom(fact: ComplianceFact | undefined): Draft {
  if (!fact) return EMPTY_DRAFT;
  return {
    held: fact.held,
    value: fact.value ?? "",
    reference: fact.reference ?? "",
    issuedAt: fact.issuedAt ?? "",
    expiresAt: fact.expiresAt ?? "",
    noExpiry: fact.noExpiry === true,
    evidenceName: fact.evidenceName ?? "",
  };
}

function draftFromForm(form: HTMLFormElement): Draft {
  const data = new FormData(form);
  const read = (key: string) => String(data.get(key) ?? "").trim();
  return {
    held: data.get("held") !== null,
    value: read("value"),
    reference: read("reference"),
    issuedAt: read("issuedAt"),
    expiresAt: read("expiresAt"),
    noExpiry: data.get("noExpiry") !== null,
    evidenceName: read("evidenceName"),
  };
}

const FIELD =
  "mt-1.5 w-full rounded-lg border border-ink bg-paper px-2.5 py-2 text-[12.5px] text-ink outline-none placeholder:text-muted focus:border-brand focus:ring-1 focus:ring-brand/20";
const FIELD_LABEL = "font-mono text-[10px] uppercase tracking-[0.16em] text-soft";

function FactRow({
  definition,
  fact,
  today,
  onSaved,
}: {
  definition: FactDefinition;
  fact: ComplianceFact | undefined;
  today: string;
  onSaved: (fact: ComplianceFact, today: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [held, setHeld] = useState<boolean>(draftFrom(fact).held);
  const [noExpiry, setNoExpiry] = useState<boolean>(draftFrom(fact).noExpiry);
  const [expiresAt, setExpiresAt] = useState<string>(draftFrom(fact).expiresAt);
  const [pending, setPending] = useState<PendingFile | null>(null);
  const [uploading, setUploading] = useState(false);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);

  useEffect(() => {
    const draft = draftFrom(fact);
    setHeld(draft.held);
    setNoExpiry(draft.noExpiry);
    setExpiresAt(draft.expiresAt);
  }, [fact]);

  const expired = fact ? isExpired(fact, today) : false;
  const expiring = fact ? isExpiringSoon(fact, today) : false;

  // The row's own warning, live: shown before the save is refused and after a
  // fact has been stored with neither a date nor the tick.
  const expiryMissing = isExpiryMissing({ held, noExpiry, issuedAt: "", expiresAt });

  // Two steps, as storage requires: ask the server for a signed PUT link and a
  // key, upload straight to the bucket, then save the key on the fact.
  async function onFileChosen(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file || uploading) return;
    setEvidenceError(null);
    setNotice(null);

    const problem = checkEvidenceFile(file.type, file.size);
    if (problem) {
      setEvidenceError(problem);
      input.value = "";
      return;
    }

    setUploading(true);
    try {
      const ticket = await createFactEvidenceUpload({
        data: { type: definition.type, contentType: file.type, size: file.size },
      });
      if (!ticket.ok || !ticket.uploadUrl || !ticket.key) {
        setEvidenceError(ticket.error ?? "Could not start that upload.");
        return;
      }
      const put = await fetch(ticket.uploadUrl, {
        method: "PUT",
        body: file,
        headers: { "content-type": file.type },
      });
      if (!put.ok) {
        setEvidenceError("The upload did not reach storage. Try again.");
        return;
      }
      const result = await attachFactEvidence({
        data: {
          type: definition.type,
          key: ticket.key,
          fileName: file.name,
          contentType: file.type,
          size: file.size,
        },
      });
      if (result.ok && result.fact) {
        setPending(null);
        setNotice("Document attached");
        onSaved(result.fact, today);
      } else if (result.needsFact) {
        // Nothing to attach to yet: hold the key and save it with the fact.
        setPending({
          key: ticket.key,
          fileName: cleanFileName(file.name),
          contentType: file.type,
          size: file.size,
        });
        setNotice(result.error ?? "Uploaded. Press Save to attach it.");
      } else {
        setEvidenceError(result.error ?? "Could not attach that document.");
      }
    } catch {
      setEvidenceError("The upload failed. Try again.");
    } finally {
      setUploading(false);
      input.value = "";
    }
  }

  async function onRemoveEvidence() {
    if (uploading) return;
    setUploading(true);
    setEvidenceError(null);
    setNotice(null);
    try {
      const result = await removeFactEvidence({ data: { type: definition.type } });
      if (!result.ok || !result.fact) {
        setEvidenceError(result.error ?? "Could not remove that document.");
        return;
      }
      setPending(null);
      setNotice("Document removed");
      onSaved(result.fact, today);
    } catch {
      setEvidenceError("Could not remove that document. Sign in again.");
    } finally {
      setUploading(false);
    }
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const draft = draftFromForm(form);
    // Refuse locally first so the row says why before the round trip; the
    // server applies the same rule.
    const problem = validateExpiry(draft);
    if (problem) {
      setError(problem);
      setNotice(null);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await saveComplianceFact({
        data: {
          type: definition.type,
          ...draft,
          // A document uploaded before the fact existed rides along with the save.
          evidenceKey: pending?.key ?? "",
          evidenceFileName: pending?.fileName ?? "",
          evidenceContentType: pending?.contentType ?? "",
          evidenceSize: pending?.size ?? 0,
        },
      });
      if (!result.ok || !result.fact) {
        setError(result.error ?? "Could not save this fact.");
        return;
      }
      setHeld(result.fact.held);
      setPending(null);
      setNotice("Saved");
      onSaved(result.fact, result.today);
    } catch {
      setError("Could not save this fact. Sign in again.");
    } finally {
      setBusy(false);
    }
  }

  const status = !fact
    ? { text: "not recorded", style: "border-rule bg-panel text-soft" }
    : !fact.held
      ? { text: "not held", style: "border-tint-border bg-tint text-brand" }
      : expired
        ? { text: "expired", style: "border-tint-border bg-tint text-brand" }
        : expiring
          ? { text: "expiring soon", style: "border-warn-border bg-warn-bg text-warn" }
          : { text: "held", style: "border-ok-border bg-ok-bg text-ok" };

  return (
    <li
      id={definition.type}
      className="scroll-mt-24 rounded-[2px] border border-ink bg-paper p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[14.5px] font-medium text-ink">{definition.label}</h3>
          <p className="mt-1 font-mono text-[10px] tracking-[0.08em] text-muted">
            {definition.type}
          </p>
        </div>
        <span
          className={`inline-block shrink-0 rounded-[2px] border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] ${status.style}`}
        >
          {status.text}
        </span>
      </div>

      <form onSubmit={onSubmit} className="mt-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-[2px] border border-rule px-2.5 py-1.5">
            <input
              type="checkbox"
              name="held"
              checked={held}
              onChange={(e) => setHeld(e.target.checked)}
              className="h-3.5 w-3.5 accent-brand"
            />
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-body">
              Held
            </span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-[2px] border border-rule px-2.5 py-1.5">
            <input
              type="checkbox"
              name="noExpiry"
              checked={noExpiry}
              onChange={(e) => {
                setNoExpiry(e.target.checked);
                if (e.target.checked) setExpiresAt("");
              }}
              className="h-3.5 w-3.5 accent-brand"
            />
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-body">
              Does not expire
            </span>
          </label>
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
            {held ? "we hold this" : "we do not hold this"}
          </span>
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <label className="block">
            <span className={FIELD_LABEL}>Value</span>
            <input
              name="value"
              defaultValue={fact?.value ?? ""}
              maxLength={120}
              placeholder={held ? "£5m" : "not held"}
              className={FIELD}
            />
          </label>
          <label className="block">
            <span className={FIELD_LABEL}>Reference / issuer</span>
            <input
              name="reference"
              defaultValue={fact?.reference ?? ""}
              maxLength={160}
              placeholder="Policy or certificate number"
              className={FIELD}
            />
          </label>
          <label className="block">
            <span className={FIELD_LABEL}>Evidence file name</span>
            <input
              name="evidenceName"
              defaultValue={fact?.evidenceName ?? ""}
              maxLength={200}
              placeholder="e.g. PI-policy-2026.pdf"
              className={FIELD}
            />
          </label>
          <label className="block">
            <span className={FIELD_LABEL}>Issued</span>
            <input
              type="date"
              name="issuedAt"
              defaultValue={fact?.issuedAt ?? ""}
              className={`${FIELD} font-mono`}
            />
          </label>
          <label className="block">
            <span className={FIELD_LABEL}>Expires</span>
            <input
              type="date"
              name="expiresAt"
              value={noExpiry ? "" : expiresAt}
              disabled={noExpiry}
              onChange={(e) => setExpiresAt(e.target.value)}
              className={`${FIELD} font-mono disabled:cursor-not-allowed disabled:opacity-40`}
            />
            {noExpiry ? (
              <span className="mt-1 block font-mono text-[10px] uppercase tracking-[0.12em] text-soft">
                does not expire
              </span>
            ) : null}
          </label>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={busy || uploading}
              className="btn btn-primary btn-sm"
            >
              {busy ? "Saving…" : "Save"}
            </button>
          </div>
        </div>

        <div className="mt-3 rounded-[2px] border border-ink bg-paper p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className={FIELD_LABEL}>Evidence document</p>
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
              {EVIDENCE_LABEL} · up to {formatEvidenceSize(MAX_EVIDENCE_BYTES)}
            </p>
          </div>

          {fact?.evidenceKey ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="inline-block rounded-[2px] border border-ok-border bg-ok-bg px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-ok">
                evidence attached
              </span>
              <span
                className="max-w-[260px] truncate font-mono text-[11px] text-strong"
                title={fact.evidenceFileName ?? "document"}
              >
                {fact.evidenceFileName ?? "document"}
              </span>
              {fact.evidenceSize ? (
                <span className="font-mono text-[10px] text-muted">
                  {formatEvidenceSize(fact.evidenceSize)}
                </span>
              ) : null}
              <a
                href={`/api/fact-evidence/${definition.type}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary btn-xs"
                title="opens a fresh five-minute link to the uploaded document"
              >
                View ↗
              </a>
              <button
                type="button"
                onClick={onRemoveEvidence}
                disabled={uploading}
                className="btn btn-danger btn-xs"
              >
                Remove
              </button>
            </div>
          ) : pending ? (
            <p className="mt-2 font-mono text-[10.5px] text-warn">
              Uploaded {pending.fileName}: press Save to attach it to this fact.
            </p>
          ) : (
            <p className="mt-2 font-mono text-[10.5px] text-soft">
              No document uploaded: the typed file name above is shown instead.
            </p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              type="file"
              accept={EVIDENCE_ACCEPT}
              onChange={onFileChosen}
              disabled={uploading}
              aria-label={`Upload an evidence document for ${definition.label}`}
              className="max-w-full text-[11px] text-body file:mr-2 file:cursor-pointer file:rounded-[2px] file:border-0 file:bg-panel file:px-2.5 file:py-1 file:font-mono file:text-[10px] file:uppercase file:tracking-[0.12em] file:text-ink hover:file:bg-hairline disabled:cursor-not-allowed disabled:opacity-50"
            />
            {uploading ? (
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-soft">
                Uploading…
              </span>
            ) : null}
          </div>

          {evidenceError ? (
            <p role="alert" className="mt-2 font-mono text-[10.5px] text-brand">
              {evidenceError}
            </p>
          ) : null}
        </div>

        {expiryMissing ? (
          <p
            role="status"
            className="mt-2 rounded-[2px] border border-warn-border bg-warn-bg px-2.5 py-1.5 font-mono text-[10.5px] text-warn"
          >
            {NO_EXPIRY_WARNING}
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="mt-2 font-mono text-[10.5px] text-brand">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="mt-2 font-mono text-[10.5px] uppercase tracking-[0.12em] text-ok">
            {notice}
          </p>
        ) : null}
      </form>
    </li>
  );
}

function ProfilePage() {
  const navigate = useNavigate();
  const [facts, setFacts] = useState<ComplianceFact[] | null>(null);
  const [today, setToday] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const result = await getComplianceProfile();
      setFacts(result.facts);
      setToday(result.today);
      setError(null);
    } catch {
      setError("Your compliance profile could not be loaded. Sign in again.");
    }
  }, []);

  useEffect(() => {
    let alive = true;
    void getViewer().then(async (result) => {
      if (!alive) return;
      if (!result.user) {
        void navigate({ to: "/login" });
        return;
      }
      await refresh();
    });
    return () => {
      alive = false;
    };
  }, [navigate, refresh]);

  const byType = useMemo(() => {
    const map = new Map<string, ComplianceFact>();
    for (const fact of facts ?? []) map.set(fact.type, fact);
    return map;
  }, [facts]);

  const counts = useMemo(() => {
    const list = facts ?? [];
    const day = today || "1970-01-01";
    return {
      recorded: list.length,
      expiring: list.filter((fact) => isExpiringSoon(fact, day)).length,
      expired: list.filter((fact) => isExpired(fact, day)).length,
      notHeld: list.filter((fact) => !fact.held).length,
    };
  }, [facts, today]);

  const groups = useMemo(() => {
    const order: FactGroup[] = [];
    const map = new Map<FactGroup, FactDefinition[]>();
    for (const entry of FACT_CATALOGUE) {
      if (!map.has(entry.group)) {
        map.set(entry.group, []);
        order.push(entry.group);
      }
      map.get(entry.group)!.push(entry);
    }
    return order.map((group) => ({ group, entries: map.get(group)! }));
  }, []);

  function onSaved(fact: ComplianceFact, serverToday: string) {
    setFacts((current) => {
      const list = (current ?? []).filter((entry) => entry.type !== fact.type);
      return [...list, fact];
    });
    setToday(serverToday);
  }

  return (
    <PageShell
      actions={
        <>
          <Link
            to="/dashboard"
            className="btn btn-secondary btn-sm"
          >
            ← Dashboard
          </Link>
          <Link
            to="/evidence"
            className="btn btn-secondary btn-sm"
          >
            Evidence
          </Link>
        </>
      }
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
            Compliance profile
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            The facts every tender asks for
          </h1>
          <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-body">
            Enter each fact once: value, reference, dates and the document itself (or just its file
            name). The matrix then says whether a requirement is met, expiring, expired or still
            needs an answer, and whether the evidence is attached.
          </p>
        </div>
      </div>

      <section
        aria-label="Profile summary"
        className="mt-6 grid gap-3 sm:grid-cols-3"
      >
        <div className="rounded-[2px] border border-ink bg-paper p-4">
          <p className={FIELD_LABEL}>Recorded</p>
          <p className="mt-2 font-mono text-2xl tracking-tight text-ink">
            {facts === null ? "…" : `${counts.recorded} of ${FACT_CATALOGUE.length}`}
          </p>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
            facts{counts.notHeld > 0 ? ` · ${counts.notHeld} marked not held` : ""}
          </p>
        </div>
        <div className="rounded-[2px] border border-warn-border bg-warn-bg p-4">
          <p className={FIELD_LABEL}>Expiring in 60 days</p>
          <p className="mt-2 font-mono text-2xl tracking-tight text-warn">
            {facts === null ? "…" : counts.expiring}
          </p>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
            renew before you bid
          </p>
        </div>
        <div className="rounded-[2px] border border-tint-border bg-tint p-4">
          <p className={FIELD_LABEL}>Expired</p>
          <p className="mt-2 font-mono text-2xl tracking-tight text-brand">
            {facts === null ? "…" : counts.expired}
          </p>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
            requirements fall to expired
          </p>
        </div>
      </section>

      {error ? (
        <p role="alert" className="mt-6 font-mono text-[11px] text-brand">
          {error}
        </p>
      ) : null}

      <section className="mt-8 rounded-[2px] border border-ink bg-paper p-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-soft">
          How these facts are used
        </p>
        <p className="mt-2 max-w-3xl text-[13px] leading-relaxed text-body">
          {HONESTY_PARAGRAPH}
        </p>
      </section>

      {facts === null && !error ? (
        <p className="mt-8 font-mono text-[12px] text-soft">Loading your profile…</p>
      ) : (
        groups.map(({ group, entries }) => (
          <section key={group} className="mt-10" aria-label={group}>
            <div className="flex items-baseline justify-between gap-3 border-b border-hairline pb-2">
              <h2 className="font-mono text-[11px] uppercase tracking-[0.22em] text-brand">
                {group}
              </h2>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
                {entries.filter((entry) => byType.has(entry.type)).length} of {entries.length}{" "}
                recorded
              </span>
            </div>
            <ul className="mt-3 grid gap-3">
              {entries.map((entry) => (
                <FactRow
                  key={entry.type}
                  definition={entry}
                  fact={byType.get(entry.type)}
                  today={today}
                  onSaved={onSaved}
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </PageShell>
  );
}
