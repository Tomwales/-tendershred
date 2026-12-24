/**
 * One message for every failure: expired, revoked and never-existed alike, so
 * the page gives no hint about whether a token ever worked.
 *
 * Kept apart from `links.ts` because that module holds the token crypto and
 * must never be bundled for the browser.
 */
export const SHARE_UNAVAILABLE = "This link has expired or was withdrawn.";
