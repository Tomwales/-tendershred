/**
 * Expiring read-only share links.
 *
 * The token is the only credential a reader holds, so the rules live here and
 * are enforced on the server for every request:
 *
 *   - 32 bytes from `crypto.randomBytes`, base64url, not sequential, not
 *     guessable, and a malformed token never reaches the store;
 *   - a lifetime of 7 (default), 14 or 30 days, no permanent links;
 *   - expiry is checked against the server clock on every resolve, and an
 *     expired row is deleted rather than kept around;
 *   - revoking deletes the row, so a revoked token and a token that never
 *     existed are indistinguishable to the reader.
 *
 * Pure apart from the store it is handed, so the same code runs in the app and
 * in the tests.
 */

import { randomBytes } from "node:crypto";

import type { Project, ShareLink, Store } from "~/lib/store/types";

export { SHARE_UNAVAILABLE } from "./messages";

export const SHARE_LIFETIMES = [7, 14, 30] as const;
export type ShareLifetimeDays = (typeof SHARE_LIFETIMES)[number];
export const DEFAULT_SHARE_LIFETIME_DAYS: ShareLifetimeDays = 7;

/** 32 bytes of entropy; base64url renders those as 43 characters. */
export const SHARE_TOKEN_BYTES = 32;
const SHARE_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

const DAY_MS = 24 * 60 * 60 * 1000;

export function newShareToken(): string {
  return randomBytes(SHARE_TOKEN_BYTES).toString("base64url");
}

/** Only the three offered lifetimes are accepted; anything else is refused. */
export function readShareLifetime(value: unknown): ShareLifetimeDays | null {
  const days = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof days !== "number" || !Number.isFinite(days)) return null;
  return (SHARE_LIFETIMES as readonly number[]).includes(days)
    ? (days as ShareLifetimeDays)
    : null;
}

export function shareExpiry(now: Date, days: ShareLifetimeDays): string {
  return new Date(now.getTime() + days * DAY_MS).toISOString();
}

/** Live means the expiry is still in the future, judged by the server clock. */
export function isShareLive(link: Pick<ShareLink, "expiresAt">, now: Date = new Date()): boolean {
  const expires = Date.parse(link.expiresAt);
  return Number.isFinite(expires) && expires > now.getTime();
}

/** Mint a link for a project the account owns. Null when it does not own it. */
export async function createShareLinkFor(
  store: Store,
  input: { projectId: string; accountId: string; days: ShareLifetimeDays; now?: Date },
): Promise<ShareLink | null> {
  const project = await store.projects.find(input.projectId, input.accountId);
  if (!project) return null;

  return store.shareLinks.create({
    projectId: project.id,
    accountId: input.accountId,
    token: newShareToken(),
    expiresAt: shareExpiry(input.now ?? new Date(), input.days),
  });
}

/**
 * Resolve a token to its link and project. Null for a malformed, unknown,
 * revoked or expired token, the caller shows one identical page for all four.
 */
export async function resolveShareToken(
  store: Store,
  token: string,
  now: Date = new Date(),
): Promise<{ link: ShareLink; project: Project } | null> {
  if (typeof token !== "string" || !SHARE_TOKEN_RE.test(token)) return null;

  const link = await store.shareLinks.findByToken(token);
  if (!link) return null;

  if (!isShareLive(link, now)) {
    // Expiry is server-side: drop the row the moment it is seen to have lapsed.
    await store.shareLinks.removeExpired(now);
    return null;
  }

  const project = await store.projects.find(link.projectId, link.accountId);
  if (!project) return null;

  return { link, project };
}

/** Revoke: the row is deleted. False when the link is not this account's. */
export async function revokeShareToken(
  store: Store,
  id: string,
  accountId: string,
): Promise<boolean> {
  if (typeof id !== "string" || id.length === 0) return false;
  return store.shareLinks.remove(id, accountId);
}

/** The project's live links, soonest expiry first, with lapsed rows cleared out. */
export async function listLiveShareLinks(
  store: Store,
  projectId: string,
  accountId: string,
  now: Date = new Date(),
): Promise<ShareLink[]> {
  await store.shareLinks.removeExpired(now);
  const links = await store.shareLinks.listByProject(projectId, accountId);
  return links
    .filter((link) => isShareLive(link, now))
    .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
}
