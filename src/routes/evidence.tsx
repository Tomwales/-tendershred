import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";

import { PageShell } from "~/components/page-shell";
import { getViewer } from "~/lib/auth/actions";
import { createEvidence, deleteEvidence, listEvidence, updateEvidence } from "~/lib/evidence";
import { EVIDENCE_TYPES } from "~/lib/store/types";
import { seoHead } from "~/lib/seo";
import type { Evidence, EvidenceType } from "~/lib/store/types";

export const Route = createFileRoute("/evidence")({
  head: () =>
    seoHead({
      path: "/evidence",
      title: "Evidence library | TenderShred",
      description: "Reusable proof points matched against tender requirements.",
      noindex: true,
    }),
  component: EvidencePage,
});

const TYPE_STYLE: Record<EvidenceType, string> = {
  "case-study": "text-info border-info-border bg-info-bg",
  certification: "text-ok border-ok-border bg-ok-bg",
  policy: "text-legal border-legal-border bg-legal-bg",
  other: "text-body border-rule bg-panel",
};

const TYPE_LABEL: Record<EvidenceType, string> = {
  "case-study": "Case study",
  certification: "Certification",
  policy: "Policy",
  other: "Other",
};

interface Draft {
  title: string;
  type: EvidenceType;
  tags: string;
  body: string;
}

const EMPTY_DRAFT: Draft = { title: "", type: "case-study", tags: "", body: "" };

function EvidencePage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<Evidence[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const result = await listEvidence();
      setItems(result.items);
      setError(null);
    } catch {
      setError("Your evidence library could not be loaded. Sign in again.");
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

  function startEdit(item: Evidence) {
    setEditingId(item.id);
    setDraft({
      title: item.title,
      type: item.type,
      tags: item.tags.join(", "),
      body: item.body,
    });
    setError(null);
    setNotice(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        title: draft.title,
        type: draft.type,
        tags: draft.tags,
        body: draft.body,
      };
      const result = editingId
        ? await updateEvidence({ data: { id: editingId, ...payload } })
        : await createEvidence({ data: payload });
      if (!result.ok) {
        setError(result.error ?? "Could not save this evidence item.");
        return;
      }
      setNotice(editingId ? "Evidence item updated." : "Evidence item added.");
      cancelEdit();
      await refresh();
    } catch {
      setError("Could not save this evidence item.");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(item: Evidence) {
    if (!window.confirm(`Delete “${item.title}”? Requirements it covered will drop to 0%.`)) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await deleteEvidence({ data: { id: item.id } });
      if (!result.ok) {
        setError(result.error ?? "Could not delete this evidence item.");
        return;
      }
      if (editingId === item.id) cancelEdit();
      setNotice("Evidence item deleted.");
      await refresh();
    } catch {
      setError("Could not delete this evidence item.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageShell
      actions={
        <Link
          to="/dashboard"
          className="btn btn-secondary btn-sm"
        >
          ← Dashboard
        </Link>
      }
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-brand">
            Evidence library
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Reusable proof points
          </h1>
          <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.16em] text-soft">
            {items === null
              ? "loading…"
              : `${items.length} ${items.length === 1 ? "item" : "items"} · matched by keyword, not by model`}
          </p>
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-6 font-mono text-[11px] text-brand">
          {error}
        </p>
      ) : null}
      {notice ? <p className="mt-6 font-mono text-[11px] text-ok">{notice}</p> : null}

      <section className="mt-8 rounded-[2px] border border-ink bg-paper p-4">
        <div className="mb-3 font-mono text-[11px] uppercase tracking-[0.18em] text-soft">
          {editingId ? "edit evidence item" : "new evidence item"}
        </div>
        <form onSubmit={onSubmit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
            <label className="block">
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-soft">
                Title
              </span>
              <input
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                placeholder="e.g. ISO 27001 certification (2024–2027)"
                maxLength={160}
                className="mt-1.5 w-full rounded-[2px] border border-ink bg-paper px-3 py-2 text-[13px] text-ink outline-none placeholder:text-muted focus:border-brand focus:ring-1 focus:ring-brand/20"
              />
            </label>
            <label className="block">
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-soft">
                Type
              </span>
              <select
                value={draft.type}
                onChange={(e) => setDraft({ ...draft, type: e.target.value as EvidenceType })}
                className="mt-1.5 w-full rounded-[2px] border border-ink bg-paper px-3 py-2 text-[13px] text-ink outline-none focus:border-brand focus:ring-1 focus:ring-brand/20"
              >
                {EVIDENCE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {TYPE_LABEL[type]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block">
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-soft">
              Tags · comma separated
            </span>
            <input
              value={draft.tags}
              onChange={(e) => setDraft({ ...draft, tags: e.target.value })}
              placeholder="security, ISO 27001, audit"
              className="mt-1.5 w-full rounded-[2px] border border-ink bg-paper px-3 py-2 text-[13px] text-ink outline-none placeholder:text-muted focus:border-brand focus:ring-1 focus:ring-brand/20"
            />
          </label>

          <label className="block">
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-soft">
              Body
            </span>
            <textarea
              value={draft.body}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
              spellCheck={false}
              rows={5}
              placeholder="What this proves, in the words you would put in a bid: scope, numbers, dates, standards…"
              className="mt-1.5 w-full resize-y rounded-[2px] border border-ink bg-paper px-3 py-2 text-[13px] leading-relaxed text-strong outline-none placeholder:text-muted focus:border-brand focus:ring-1 focus:ring-brand/20"
            />
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={busy || draft.title.trim().length === 0}
              className="btn btn-primary btn-md"
            >
              {busy ? "Saving…" : editingId ? "Save changes" : "Add to library"}
            </button>
            {editingId ? (
              <button
                type="button"
                onClick={cancelEdit}
                className="link-quiet font-mono text-[10px] uppercase tracking-[0.14em] text-soft hover:text-ink"
              >
                Cancel
              </button>
            ) : (
              <span className="font-mono text-[11px] text-muted">
                Keywords in the title, tags and body drive the coverage score
              </span>
            )}
          </div>
        </form>
      </section>

      <section className="mt-8" aria-label="Saved evidence">
        {items === null ? (
          <p className="font-mono text-[12px] text-soft">Loading evidence…</p>
        ) : items.length === 0 ? (
          <div className="rounded-[2px] border border-dashed border-rule bg-paper p-10 text-center">
            <p className="text-[15px] text-strong">Nothing saved yet.</p>
            <p className="mt-2 text-[13px] text-soft">
              Add a case study, certificate or policy above. Every requirement row on a project is
              then scored against it.
            </p>
          </div>
        ) : (
          <ul className="grid gap-3">
            {items.map((item) => (
              <li
                key={item.id}
                className={`rounded-[2px] border bg-paper p-4 transition ${
                  editingId === item.id
                    ? "border-brand"
                    : "border-ink hover:border-ink"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-block rounded-[2px] border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] ${TYPE_STYLE[item.type]}`}
                      >
                        {TYPE_LABEL[item.type]}
                      </span>
                      <h2 className="truncate text-[15px] font-medium text-ink">
                        {item.title}
                      </h2>
                    </div>
                    {item.tags.length > 0 ? (
                      <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.12em] text-soft">
                        {item.tags.join(" · ")}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      className="btn btn-secondary btn-sm"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDelete(item)}
                      disabled={busy}
                      className="btn btn-danger btn-sm"
                    >
                      Delete
                    </button>
                  </div>
                </div>
                {item.body ? (
                  <p className="mt-3 max-w-3xl whitespace-pre-line text-[13px] leading-relaxed text-body">
                    {item.body}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </PageShell>
  );
}
