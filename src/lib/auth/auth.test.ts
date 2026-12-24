/**
 * Auth: password hashing, sign-up validation, sign-in and sessions.
 *
 * The TanStack server-function wrapper and the cookie helpers are mocked, so the
 * real handlers in `actions.ts` / `session.ts` run unchanged against a real
 * (JSON) store in a temp directory. Nothing here touches the network, Postgres
 * or the site's own `.data` folder.
 */

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { createHmac } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const SECRET = "test-session-secret-0123456789";
const originalDataDir = process.env.BIDPILOT_DATA_DIR;
const originalDbUrl = process.env.DATABASE_URL;
const dataDir = await mkdtemp(path.join(tmpdir(), "tendershred-auth-"));
process.env.BIDPILOT_DATA_DIR = dataDir;
process.env.BIDPILOT_SESSION_SECRET = SECRET;
// Force the embedded store: the tests must never reach the real database.
delete process.env.DATABASE_URL;

/* ── mocks ──────────────────────────────────────────────────────────────── */

const jar = new Map<string, string>();
const cookieOptions: Record<string, unknown>[] = [];

mock.module("@tanstack/react-start/server", () => ({
  getCookie: (name: string) => jar.get(name),
  setCookie: (name: string, value: string, options?: Record<string, unknown>) => {
    jar.set(name, value);
    if (options) cookieOptions.push(options);
  },
  deleteCookie: (name: string) => {
    jar.delete(name);
  },
  getRequestHeader: () => undefined,
}));

interface FakeServerFn {
  _validator: (input: unknown) => unknown;
  _handler: (ctx: { data: unknown }) => Promise<unknown>;
  validator(fn: (input: unknown) => unknown): FakeServerFn;
  handler(fn: (ctx: { data: unknown }) => Promise<unknown>): FakeServerFn;
}

mock.module("@tanstack/react-start", () => ({
  createServerFn: (): FakeServerFn => {
    const api = {
      _validator: (input: unknown) => input,
      _handler: async () => undefined,
      validator(fn: (input: unknown) => unknown) {
        api._validator = fn;
        return api;
      },
      handler(fn: (ctx: { data: unknown }) => Promise<unknown>) {
        api._handler = fn;
        return api;
      },
    } as unknown as FakeServerFn;
    return api;
  },
}));

const { getStore, resetStore } = await import("~/lib/store");
const { hashPassword, verifyPassword } = await import("./password");
const { SESSION_COOKIE, currentUser, endSession, requireUser, startSession } = await import(
  "./session"
);
const { getViewer, logIn, logOut, signUp } = await import("./actions");

/** Run a server function the way the framework would: validate, then handle. */
async function call(fn: unknown, input: unknown): Promise<any> {
  const api = fn as FakeServerFn;
  return api._handler({ data: api._validator(input) });
}

function signedCookie(token: string): string {
  return `${token}.${createHmac("sha256", SECRET).update(token).digest("hex")}`;
}

beforeEach(() => {
  jar.clear();
  cookieOptions.length = 0;
  resetStore();
});

afterAll(async () => {
  resetStore();
  process.env.BIDPILOT_DATA_DIR = originalDataDir;
  if (originalDbUrl) process.env.DATABASE_URL = originalDbUrl;
  delete process.env.BIDPILOT_SESSION_SECRET;
  await rm(dataDir, { recursive: true, force: true });
});

/* ── password hashing ───────────────────────────────────────────────────── */

describe("password hashing", () => {
  test("the hash is salted, is not the password, and verifies", async () => {
    const password = "correct horse battery staple";
    const first = await hashPassword(password);
    const second = await hashPassword(password);

    expect(first).not.toBe(second); // random salt per hash
    expect(first).not.toContain(password);
    expect(first.startsWith("scrypt$16384$8$1$")).toBe(true);
    expect(first.split("$")).toHaveLength(6);

    expect(await verifyPassword(password, first)).toBe(true);
    expect(await verifyPassword(password, second)).toBe(true);
  });

  test("a wrong password fails, and case and whitespace are significant", async () => {
    const stored = await hashPassword("S3cret-passphrase");
    expect(await verifyPassword("s3cret-passphrase", stored)).toBe(false);
    expect(await verifyPassword("S3cret-passphrase ", stored)).toBe(false);
    expect(await verifyPassword("", stored)).toBe(false);
  });

  test("malformed and foreign hashes are refused rather than throwing", async () => {
    for (const stored of [
      "",
      "plaintext-password",
      "scrypt$16384$8$1$deadbeef", // too few parts
      "scrypt$notanumber$8$1$aa$bb",
      "scrypt$16384$8$1$$", // empty salt and hash
      "$2b$10$abcdefghijklmnopqrstuv", // a bcrypt hash from elsewhere
    ]) {
      expect(await verifyPassword("anything", stored)).toBe(false);
    }
  });
});

/* ── sign-up ────────────────────────────────────────────────────────────── */

describe("sign-up", () => {
  test("creates the account, signs it in, and stores only a hash", async () => {
    const result = await call(signUp, {
      email: "New.Bidder@Example.com",
      password: "longenough1",
    });

    expect(result.ok).toBe(true);
    // Email is normalised to lower case, and the hash never leaves the server.
    expect(result.user.email).toBe("new.bidder@example.com");
    expect(JSON.stringify(result)).not.toContain("longenough1");

    const user = await getStore().users.findByEmail("new.bidder@example.com");
    expect(user).not.toBeNull();
    expect(user?.passwordHash).not.toContain("longenough1");
    expect(await verifyPassword("longenough1", user?.passwordHash ?? "")).toBe(true);

    // Signing up starts a session: the cookie is set and resolves to this user.
    expect(jar.get(SESSION_COOKIE)).toBeTruthy();
    expect((await currentUser())?.id).toBe(user?.id);
  });

  test("the session cookie is httpOnly, lax and path-scoped", async () => {
    await call(signUp, { email: "cookie@example.com", password: "longenough1" });
    const options = cookieOptions.at(-1) ?? {};
    expect(options.httpOnly).toBe(true);
    expect(options.sameSite).toBe("lax");
    expect(options.path).toBe("/");
    // Not https in this environment, so not Secure, but it must be a boolean.
    expect(typeof options.secure).toBe("boolean");
  });

  test("a duplicate email is refused, whatever the case", async () => {
    const first = await call(signUp, { email: "dupe@example.com", password: "longenough1" });
    expect(first.ok).toBe(true);

    const again = await call(signUp, { email: "dupe@example.com", password: "anotherpass" });
    expect(again.ok).toBe(false);
    expect(again.error).toContain("already exists");

    const shouted = await call(signUp, { email: "  DUPE@Example.COM  ", password: "anotherpass" });
    expect(shouted.ok).toBe(false);
    expect(shouted.error).toContain("already exists");

    const users = await getStore().users.findByEmail("dupe@example.com");
    expect(users?.email).toBe("dupe@example.com");
  });

  test("short and empty passwords are refused before any account is made", async () => {
    for (const password of ["", "short", "1234567"]) {
      const result = await call(signUp, { email: `short${password.length}@example.com`, password });
      expect(result.ok).toBe(false);
      expect(result.error).toContain("8 characters");
    }
    expect(await getStore().users.findByEmail("short7@example.com")).toBeNull();
    // Exactly eight characters is accepted.
    expect((await call(signUp, { email: "eight@example.com", password: "12345678" })).ok).toBe(true);
  });

  test("a malformed email is refused", async () => {
    for (const email of ["", "not-an-email", "no@dot", "two words@example.com", "a@b@c.com"]) {
      const result = await call(signUp, { email, password: "longenough1" });
      expect(result.ok).toBe(false);
      expect(result.error).toContain("valid email");
    }
  });

  test("a password is not trimmed: spaces are part of it", async () => {
    const result = await call(signUp, { email: "spaces@example.com", password: "  spaces  " });
    expect(result.ok).toBe(true);
    await call(logOut, undefined);
    expect((await call(logIn, { email: "spaces@example.com", password: "  spaces  " })).ok).toBe(
      true,
    );
    expect((await call(logIn, { email: "spaces@example.com", password: "spaces" })).ok).toBe(false);
  });
});

/* ── sign-in ────────────────────────────────────────────────────────────── */

describe("sign-in", () => {
  test("the right password signs in, the wrong one does not", async () => {
    await call(signUp, { email: "login@example.com", password: "rightpassword" });
    await call(logOut, undefined);
    expect(await currentUser()).toBeNull();

    const wrong = await call(logIn, { email: "login@example.com", password: "wrongpassword" });
    expect(wrong.ok).toBe(false);
    expect(wrong.error).toBe("Email or password is incorrect.");
    expect(await currentUser()).toBeNull();

    const right = await call(logIn, { email: "LOGIN@example.com", password: "rightpassword" });
    expect(right.ok).toBe(true);
    expect(right.user.email).toBe("login@example.com");
    expect((await currentUser())?.email).toBe("login@example.com");
  });

  test("an unknown email gives the same message as a wrong password", async () => {
    const unknown = await call(logIn, { email: "ghost@example.com", password: "whatever1" });
    expect(unknown.ok).toBe(false);
    expect(unknown.error).toBe("Email or password is incorrect.");
    expect(await currentUser()).toBeNull();
  });
});

/* ── sessions ───────────────────────────────────────────────────────────── */

describe("sessions", () => {
  test("no cookie, a malformed cookie and a bad signature all mean signed out", async () => {
    const user = await getStore().users.create({ email: "s@example.com", passwordHash: "x" });
    const session = await getStore().sessions.create(user.id, 60_000);

    jar.clear();
    expect(await currentUser()).toBeNull();

    for (const value of [
      "garbage-without-a-dot",
      `${session.token}`,
      `${session.token}.`,
      `.${createHmac("sha256", SECRET).update(session.token).digest("hex")}`,
      `${session.token}.${"0".repeat(64)}`, // right shape, wrong signature
      `${session.token}.${createHmac("sha256", "another-secret-entirely").update(session.token).digest("hex")}`,
    ]) {
      jar.set(SESSION_COOKIE, value);
      expect(await currentUser()).toBeNull();
    }

    // The real signature works.
    jar.set(SESSION_COOKIE, signedCookie(session.token));
    expect((await currentUser())?.id).toBe(user.id);
  });

  test("an expired session is refused and deleted", async () => {
    const user = await getStore().users.create({ email: "e@example.com", passwordHash: "x" });
    const session = await getStore().sessions.create(user.id, -1000); // already lapsed
    jar.set(SESSION_COOKIE, signedCookie(session.token));

    expect(await currentUser()).toBeNull();
    expect(await getStore().sessions.find(session.token)).toBeNull();
  });

  test("a signed cookie for a token that was never issued resolves to nobody", async () => {
    jar.set(SESSION_COOKIE, signedCookie("a".repeat(64)));
    expect(await currentUser()).toBeNull();
  });

  test("signing out invalidates the session server-side, not just the cookie", async () => {
    await call(signUp, { email: "out@example.com", password: "longenough1" });
    const cookie = jar.get(SESSION_COOKIE) ?? "";
    const token = cookie.slice(0, cookie.lastIndexOf("."));
    expect(await getStore().sessions.find(token)).not.toBeNull();

    await call(logOut, undefined);
    expect(jar.has(SESSION_COOKIE)).toBe(false);
    expect(await getStore().sessions.find(token)).toBeNull();

    // Replaying the old cookie does not get back in.
    jar.set(SESSION_COOKIE, cookie);
    expect(await currentUser()).toBeNull();
  });

  test("requireUser throws UNAUTHENTICATED when signed out and returns the user when in", async () => {
    jar.clear();
    expect(requireUser()).rejects.toThrow("UNAUTHENTICATED");

    await call(signUp, { email: "req@example.com", password: "longenough1" });
    expect((await requireUser()).email).toBe("req@example.com");
  });

  test("getViewer reports the viewer and never the hash", async () => {
    jar.clear();
    expect((await call(getViewer, undefined)).user).toBeNull();

    await call(signUp, { email: "viewer@example.com", password: "longenough1" });
    const viewer = await call(getViewer, undefined);
    expect(viewer.user.email).toBe("viewer@example.com");
    expect(JSON.stringify(viewer)).not.toContain("scrypt");
  });

  test("startSession twice keeps both sessions valid", async () => {
    const user = await getStore().users.create({ email: "two@example.com", passwordHash: "x" });
    await startSession(user.id);
    const first = jar.get(SESSION_COOKIE) ?? "";
    await startSession(user.id);
    const second = jar.get(SESSION_COOKIE) ?? "";

    expect(first).not.toBe(second);
    jar.set(SESSION_COOKIE, first);
    expect((await currentUser())?.id).toBe(user.id);
    jar.set(SESSION_COOKIE, second);
    expect((await currentUser())?.id).toBe(user.id);

    await endSession();
    expect(await currentUser()).toBeNull();
  });
});
