import { createServerFn } from "@tanstack/react-start";

import { hashPassword, verifyPassword } from "./password";
import { currentUser, endSession, startSession } from "./session";

export interface Viewer {
  id: string;
  email: string;
}

export type AuthResult = { ok: true; user: Viewer } | { ok: false; error: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function toViewer(user: { id: string; email: string }): Viewer {
  return { id: user.id, email: user.email };
}

function readCredentials(input: unknown): { email: string; password: string } {
  const raw = (typeof input === "object" && input !== null ? input : {}) as {
    email?: unknown;
    password?: unknown;
  };
  return {
    email: String(raw.email ?? "").trim().toLowerCase(),
    password: String(raw.password ?? ""),
  };
}

/** Who is asking? Server-verified from the signed session cookie. */
export const getViewer = createServerFn({ method: "GET" }).handler(async () => {
  const { storeDriver } = await import("~/lib/store");
  const user = await currentUser();
  return { user: user ? toViewer(user) : null, driver: storeDriver() };
});

export const signUp = createServerFn({ method: "POST" })
  .validator(readCredentials)
  .handler(async ({ data }): Promise<AuthResult> => {
    const { getStore } = await import("~/lib/store");
    if (!EMAIL_RE.test(data.email)) {
      return { ok: false, error: "Enter a valid email address." };
    }
    if (data.password.length < 8) {
      return { ok: false, error: "Use at least 8 characters for your password." };
    }

    const store = getStore();
    const existing = await store.users.findByEmail(data.email);
    if (existing) {
      return { ok: false, error: "An account with that email already exists." };
    }

    const passwordHash = await hashPassword(data.password);
    try {
      const user = await store.users.create({ email: data.email, passwordHash });
      await startSession(user.id);
      return { ok: true, user: toViewer(user) };
    } catch (error) {
      if (error instanceof Error && error.message === "EMAIL_TAKEN") {
        return { ok: false, error: "An account with that email already exists." };
      }
      throw error;
    }
  });

export const logIn = createServerFn({ method: "POST" })
  .validator(readCredentials)
  .handler(async ({ data }): Promise<AuthResult> => {
    const { getStore } = await import("~/lib/store");
    const store = getStore();
    const user = await store.users.findByEmail(data.email);
    const invalid = { ok: false as const, error: "Email or password is incorrect." };

    if (!user) {
      // Spend the same time hashing so a missing account is not distinguishable.
      await hashPassword(data.password || "x");
      return invalid;
    }
    if (!(await verifyPassword(data.password, user.passwordHash))) return invalid;

    await startSession(user.id);
    return { ok: true, user: toViewer(user) };
  });

export const logOut = createServerFn({ method: "POST" }).handler(async () => {
  await endSession();
  return { ok: true as const };
});
