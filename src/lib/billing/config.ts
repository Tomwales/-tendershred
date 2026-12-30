/**
 * Paddle billing configuration, read from the environment at call time.
 *
 * Nothing here is baked in at build time, and nothing is defaulted in code:
 * every value comes from a secret the owner sets (Settings → Secrets).
 *
 * Documentation defaults for the live account (do NOT hardcode these, they are
 * only a record of what the owner provisioned):
 *   product pro_01m91fb6tz9hpgwwgk6k0f4ywt
 *   price   pri_01m91fb6zmm5gr6s26tkj208t8  ($499 / month USD)
 *   PADDLE_ENV=live
 *
 * When any required value is missing the whole feature is off: no checkout
 * button, and the webhook answers 503 rather than trusting an unsigned event.
 */

export type PaddleEnvironment = "sandbox" | "live";

/** Paddle.js spells the live environment "production". */
export type PaddleJsEnvironment = "sandbox" | "production";

export interface PaddleConfig {
  clientToken: string;
  priceId: string;
  webhookSecret: string;
  env: PaddleEnvironment;
}

export interface PaddleConfigResult {
  /** Null when billing must stay switched off. */
  config: PaddleConfig | null;
  /** Names (never values) of the variables that are missing. */
  missing: string[];
}

type EnvSource = Record<string, string | undefined>;

function readValue(source: EnvSource, name: string): string {
  return (source[name] ?? "").trim();
}

/**
 * `sandbox` and `live` are the two documented values. When PADDLE_ENV is unset
 * or unrecognised, a `live_` client token only works against live, so infer it
 * from the token rather than silently pointing a live token at sandbox.
 */
export function resolvePaddleEnvironment(raw: string, clientToken: string): PaddleEnvironment {
  const value = raw.trim().toLowerCase();
  if (value === "live" || value === "production") return "live";
  if (value === "sandbox" || value === "test") return "sandbox";
  return clientToken.startsWith("live_") ? "live" : "sandbox";
}

export function paddleJsEnvironment(env: PaddleEnvironment): PaddleJsEnvironment {
  return env === "live" ? "production" : "sandbox";
}

/**
 * The one-time Single Tender Pack price. Optional: until the owner creates the
 * $49 price in Paddle and sets the secret, the credit checkout stays closed.
 */
export function readCreditPriceId(source: EnvSource = process.env): string | null {
  const value = readValue(source, "PADDLE_CREDIT_PRICE_ID");
  return value.length > 0 ? value : null;
}

/**
 * The Solo monthly price. Optional: until the owner creates the $199 price in
 * Paddle and sets the secret, the Solo checkout stays closed.
 */
export function readSoloPriceId(source: EnvSource = process.env): string | null {
  const value = readValue(source, "PADDLE_SOLO_PRICE_ID");
  return value.length > 0 ? value : null;
}

/**
 * Paddle API key (pdl_live_... or pdl_sdbx_...). Optional: until the owner
 * saves it, the dashboard plan card shows the current plan with "Change plan"
 * disabled and makes no network call.
 */
export function readPaddleApiKey(source: EnvSource = process.env): string | null {
  const value = readValue(source, "PADDLE_API_KEY");
  return value.length > 0 ? value : null;
}

/** Paddle's REST API base for a key: live keys talk to api.paddle.com. */
export function paddleApiBase(apiKey: string): string {
  return apiKey.startsWith("pdl_live_") ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";
}

export function readPaddleConfig(source: EnvSource = process.env): PaddleConfigResult {
  const clientToken = readValue(source, "PADDLE_CLIENT_TOKEN");
  const priceId = readValue(source, "PADDLE_PRICE_ID");
  const webhookSecret = readValue(source, "PADDLE_WEBHOOK_SECRET");

  const missing: string[] = [];
  if (!clientToken) missing.push("PADDLE_CLIENT_TOKEN");
  if (!priceId) missing.push("PADDLE_PRICE_ID");
  if (!webhookSecret) missing.push("PADDLE_WEBHOOK_SECRET");
  if (missing.length > 0) return { config: null, missing };

  return {
    config: {
      clientToken,
      priceId,
      webhookSecret,
      env: resolvePaddleEnvironment(readValue(source, "PADDLE_ENV"), clientToken),
    },
    missing: [],
  };
}
