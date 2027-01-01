/**
 * First-party analytics: the event allowlist and its validation.
 *
 * Every event name and every prop key is fixed here. A payload that names an
 * event or a prop outside this table is rejected, and a prop value must be a
 * short string from a fixed enum (or, for UTM values, a short token). Nothing
 * in this module touches the store, so both the browser helper and the server
 * route can import it.
 *
 * What is never accepted: document text, quotes, filenames, evidence, hashes,
 * conversations, emails, card data, IP addresses. Those keys are not in the
 * schema, so a payload that carries them is refused outright.
 */

/** Largest request body the analytics route will read, in bytes. */
export const MAX_BODY_BYTES = 1024;

/** Longest free-form value any prop may carry. */
export const MAX_PROP_LENGTH = 64;

/** Longest anonymous browser id kept. */
export const MAX_ANON_ID_LENGTH = 64;

type PropSpec =
  | { kind: "enum"; values: readonly string[] }
  | { kind: "token"; maxLength: number };

function enumProp<const T extends readonly string[]>(values: T): PropSpec {
  return { kind: "enum", values };
}

/** UTM values come from a URL query, so they are tokens, never free text. */
function tokenProp(): PropSpec {
  return { kind: "token", maxLength: MAX_PROP_LENGTH };
}

const UTM_PROPS = {
  source: tokenProp(),
  medium: tokenProp(),
  campaign: tokenProp(),
} as const;

export const EVENT_SCHEMA = {
  demo_shred: { input: enumProp(["text", "pdf", "docx", "txt"]) },
  source_open: {},
  review_action: {
    action: enumProp([
      "accept",
      "reject",
      "reclassify",
      "edit",
      "risk",
      "split",
      "merge",
      "undo",
      "add",
    ]),
  },
  export: { format: enumProp(["xlsx", "docx", "md"]) },
  signup: { plan: enumProp(["free", "single", "solo", "bid_pro"]) },
  checkout_started: { plan: enumProp(["single", "solo", "bid_pro"]) },
  payment_completed: { kind: enumProp(["credit", "subscription"]) },
  second_tender: {},
  plan_changed: { to: enumProp(["solo", "bid_pro"]) },
  subscription_canceled: {},
  utm: UTM_PROPS,
} as const;

export type EventName = keyof typeof EVENT_SCHEMA;

export const EVENT_NAMES = Object.keys(EVENT_SCHEMA) as EventName[];

/** Every prop key the schema allows anywhere; used by the forbidden-field test. */
export const ALLOWED_PROP_KEYS: string[] = Array.from(
  new Set(EVENT_NAMES.flatMap((name) => Object.keys(EVENT_SCHEMA[name]))),
);

export type EventProps = Record<string, string | number>;

export interface ValidatedEvent {
  name: EventName;
  props: EventProps;
}

export type ValidationResult =
  | { ok: true; event: ValidatedEvent }
  | { ok: false; error: string };

const TOKEN_RE = /^[A-Za-z0-9._~-]+$/;
const ANON_ID_RE = /^[A-Za-z0-9_-]+$/;

const ALLOWED_TOP_LEVEL = new Set(["name", "anonId", "props"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEventName(value: unknown): value is EventName {
  return typeof value === "string" && (EVENT_NAMES as string[]).includes(value);
}

function checkValue(key: string, value: unknown, spec: PropSpec): string | null {
  if (spec.kind === "enum") {
    if (typeof value !== "string" || !spec.values.includes(value)) {
      return `prop "${key}" must be one of: ${spec.values.join(", ")}`;
    }
    return null;
  }
  if (typeof value !== "string") return `prop "${key}" must be a short string`;
  if (value.length === 0 || value.length > spec.maxLength) {
    return `prop "${key}" must be 1 to ${spec.maxLength} characters`;
  }
  if (!TOKEN_RE.test(value)) {
    return `prop "${key}" may only contain letters, digits, dot, underscore, tilde and hyphen`;
  }
  return null;
}

/**
 * Validate an untrusted `{ name, anonId?, props? }` body against the allowlist.
 * Any unknown event name, unknown prop key, unknown top-level key or malformed
 * value fails with a plain message.
 */
export function validateAnalyticsPayload(raw: unknown): ValidationResult {
  if (!isPlainObject(raw)) return { ok: false, error: "body must be a JSON object" };

  for (const key of Object.keys(raw)) {
    if (!ALLOWED_TOP_LEVEL.has(key)) {
      return { ok: false, error: `unexpected field "${key}"` };
    }
  }

  if (!isEventName(raw.name)) {
    return { ok: false, error: "unknown event name" };
  }
  const name: EventName = raw.name;
  const schema: Record<string, PropSpec> = EVENT_SCHEMA[name];

  const rawProps = raw.props === undefined || raw.props === null ? {} : raw.props;
  if (!isPlainObject(rawProps)) return { ok: false, error: "props must be a JSON object" };

  const props: EventProps = {};
  for (const [key, value] of Object.entries(rawProps)) {
    if (!Object.prototype.hasOwnProperty.call(schema, key)) {
      return { ok: false, error: `prop "${key}" is not allowed for ${name}` };
    }
    const problem = checkValue(key, value, schema[key] as PropSpec);
    if (problem) return { ok: false, error: problem };
    props[key] = value as string | number;
  }

  const schemaKeys = Object.keys(schema);
  const givenKeys = Object.keys(props);
  if (schemaKeys.length === 0) {
    if (givenKeys.length > 0) return { ok: false, error: `${name} takes no props` };
  } else if (name === "utm") {
    // UTM is whatever the landing URL carried: at least one of the three.
    if (givenKeys.length === 0) {
      return { ok: false, error: "utm needs at least one of source, medium, campaign" };
    }
  } else if (givenKeys.length !== schemaKeys.length) {
    return { ok: false, error: `${name} needs: ${schemaKeys.join(", ")}` };
  }

  return { ok: true, event: { name, props } };
}

/** Read the anonymous browser id, dropping anything malformed. */
export function readAnonId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_ANON_ID_LENGTH) return null;
  return ANON_ID_RE.test(trimmed) ? trimmed : null;
}
