/**
 * Session handling.
 *
 * A session is a random opaque token held server-side (in whichever store
 * driver is live). The cookie carries `token.hmac`, so a tampered or invented
 * token is rejected before the store is ever consulted. The cookie is httpOnly
 * and the session is looked up on the server for every authenticated read and
 * write, the browser is never trusted to say who it is.
 */

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  deleteCookie,
  getCookie,
  getRequestHeader,
  setCookie,
} from "@tanstack/react-start/server";

import { getStore } from "~/lib/store";
import { dataDir } from "~/lib/store/paths";
import type { User } from "~/lib/store/types";

export const SESSION_COOKIE = "bidpilot_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

let secretPromise: Promise<string> | null = null;

/**
 * Signing key. Prefer the owner's secret; otherwise generate one once and keep
 * it beside the embedded store so cookies survive a restart.
 */
async function signingSecret(): Promise<string> {
  const fromEnv = process.env.BIDPILOT_SESSION_SECRET;
  if (fromEnv && fromEnv.length >= 16) return fromEnv;

  secretPromise ??= (async () => {
    const dir = dataDir();
    const file = path.join(dir, "session-secret");
    try {
      const existing = (await readFile(file, "utf8")).trim();
      if (existing.length >= 16) return existing;
    } catch {
      // first run, fall through and create one
    }
    await mkdir(dir, { recursive: true });
    const created = randomBytes(32).toString("hex");
    await writeFile(file, created, { encoding: "utf8", mode: 0o600 });
    return created;
  })();
  return secretPromise;
}

async function sign(token: string): Promise<string> {
  const secret = await signingSecret();
  return createHmac("sha256", secret).update(token).digest("hex");
}

function signatureMatches(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(actual, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

function isHttps(): boolean {
  const proto = getRequestHeader("x-forwarded-proto") ?? "";
  return proto.split(",")[0]?.trim() === "https";
}

/** Start a session for a user and put the signed token in an httpOnly cookie. */
export async function startSession(userId: string): Promise<void> {
  const store = getStore();
  const session = await store.sessions.create(userId, SESSION_TTL_MS);
  const value = `${session.token}.${await sign(session.token)}`;
  setCookie(SESSION_COOKIE, value, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isHttps(),
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

/** The signed-in user for this request, or null. Never trusts the cookie alone. */
export async function currentUser(): Promise<User | null> {
  const raw = getCookie(SESSION_COOKIE);
  if (!raw) return null;

  const dot = raw.lastIndexOf(".");
  if (dot <= 0) return null;
  const token = raw.slice(0, dot);
  const signature = raw.slice(dot + 1);
  if (!signatureMatches(await sign(token), signature)) return null;

  const store = getStore();
  const session = await store.sessions.find(token);
  if (!session) return null;
  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    await store.sessions.remove(token);
    return null;
  }

  return store.users.findById(session.userId);
}

/** Throws unless a valid server-side session exists. */
export async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) throw new Error("UNAUTHENTICATED");
  return user;
}

/** Drop the session server-side and clear the cookie. */
export async function endSession(): Promise<void> {
  const raw = getCookie(SESSION_COOKIE);
  if (raw) {
    const dot = raw.lastIndexOf(".");
    if (dot > 0) {
      const token = raw.slice(0, dot);
      if (signatureMatches(await sign(token), raw.slice(dot + 1))) {
        await getStore().sessions.remove(token);
      }
    }
  }
  deleteCookie(SESSION_COOKIE, { path: "/" });
}
