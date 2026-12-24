/**
 * Share read-only link, create, copy, list and revoke.
 *
 * The link itself is the whole permission: 7, 14 or 30 days, read-only, and it
 * dies the moment it is revoked or lapses. The server decides both, so the
 * buttons here only ask.
 */

import { useCallback, useEffect, useState } from "react";

import {
  createShareLink,
  listShareLinks,
  revokeShareLink,
} from "~/lib/share/server";
import type { ShareLinkSummary } from "~/lib/share/server";

const LIFETIMES = [7, 14, 30] as const;
type Lifetime = (typeof LIFETIMES)[number];

function day(iso: string): string {
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? iso : parsed.toISOString().slice(0, 10);
}

/** The public address of a token, built from the page the owner is already on. */
function shareUrl(token: string): string {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return `${origin}/share/${token}`;
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

export function SharePanel({ projectId, disabled }: { projectId: string; disabled?: boolean }) {
  const [days, setDays] = useState<Lifetime>(7);
  const [links, setLinks] = useState<ShareLinkSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The most recent link, shown in full so it can still be copied by hand when
  // the browser refuses the clipboard.
  const [latest, setLatest] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const result = await listShareLinks({ data: { projectId } });
      setLinks(result.links);
    } catch {
      setError("Could not load this project's share links.");
    }
  }, [projectId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function onCreate() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await createShareLink({ data: { projectId, days } });
      if (!result.ok || !result.link) {
        setError(result.error ?? "Could not create the link.");
        return;
      }
      const url = shareUrl(result.link.token);
      setLatest(url);
      const copied = await copyText(url);
      setNotice(
        copied
          ? `Link copied · expires ${day(result.link.expiresAt)}`
          : `Link created · expires ${day(result.link.expiresAt)} · copy it below`,
      );
      await refresh();
    } catch {
      setError("Could not create the link.");
    } finally {
      setBusy(false);
    }
  }

  async function onRevoke(id: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await revokeShareLink({ data: { id } });
      if (!result.ok) {
        setError(result.error ?? "Could not revoke that link.");
        return;
      }
      setNotice("Link revoked. It no longer opens anything.");
      setLatest(null);
      await refresh();
    } catch {
      setError("Could not revoke that link.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Share read-only link"
      className="mt-6 rounded-[2px] border border-ink bg-paper p-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-tight text-ink">
            Share read-only link
          </h2>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-soft">
            One expiring link · read-only · no account needed
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="font-mono text-[10px] uppercase tracking-[0.14em] text-soft">
            <span className="sr-only">Link lifetime</span>
            <select
              value={days}
              onChange={(e) => setDays(Number(e.target.value) as Lifetime)}
              disabled={busy || disabled}
              className="rounded-[2px] border border-rule bg-paper px-2 py-1.5 font-mono text-[11px] text-strong outline-none focus:border-brand"
            >
              {LIFETIMES.map((lifetime) => (
                <option key={lifetime} value={lifetime}>
                  {lifetime} days{lifetime === 7 ? " (default)" : ""}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => void onCreate()}
            disabled={busy || disabled}
            className="btn btn-primary btn-sm"
          >
            {busy ? "Working…" : "Share read-only link"}
          </button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-3 font-mono text-[11px] text-brand">
          {error}
        </p>
      ) : null}
      {notice ? <p className="mt-3 font-mono text-[11px] text-ok">{notice}</p> : null}

      {latest ? (
        <input
          readOnly
          value={latest}
          aria-label="New share link"
          onFocus={(e) => e.currentTarget.select()}
          className="mt-3 w-full rounded-[2px] border border-rule bg-paper px-2.5 py-2 font-mono text-[11px] text-strong outline-none focus:border-brand"
        />
      ) : null}

      <div className="mt-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-soft">
          live links · {links.length}
        </p>
        {links.length === 0 ? (
          <p className="mt-2 font-mono text-[11px] text-muted">
            No live links. Anyone holding a link sees this matrix read-only until it expires.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-hairline">
            {links.map((link) => (
              <li
                key={link.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span className="font-mono text-[11px] text-body">
                  created {day(link.createdAt)} ·{" "}
                  <span className="text-strong">expires {day(link.expiresAt)}</span>
                </span>
                <button
                  type="button"
                  onClick={() => void onRevoke(link.id)}
                  disabled={busy}
                  className="btn btn-chip btn-xs"
                >
                  Revoke
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
