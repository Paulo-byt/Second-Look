/**
 * Client-safe constants for Google Safe Browsing attribution. Kept apart from
 * safeBrowsing.ts so the UI can import them without pulling in server-only network code.
 */
export const SAFE_BROWSING_SOURCE = "Google Safe Browsing";
export const SAFE_BROWSING_ADVISORY_URL = "https://developers.google.com/safe-browsing/v4/advisory";
