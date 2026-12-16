/**
 * Display helpers. Anything shown in the UI drops tracking and referral parameters,
 * which can identify the person who received the message.
 */
const TRACKING_PARAM =
  /^(utm_[a-z0-9_]+|fbclid|gclid|gbraid|wbraid|dclid|msclkid|yclid|twclid|ttclid|igshid|igsh|mc_cid|mc_eid|_ga|_gl|_hsenc|_hsmi|mkt_tok|ref|ref_src|ref_url|referrer|referral|referral_code|refcode|ref_id|refid|aff|aff_id|affid|affiliate|affiliate_id|partner_id|clickid|click_id|si|spm|scid|s_cid|trk|trkid|tracking_id|campaign_id|ad_id|adgroupid|cmpid|zanpid|irclickid|sscid|ranmid|raneaid|ransiteid|oly_enc_id|oly_anon_id|vero_id|wickedid|__s)$/i;

export function isTrackingParam(name: string): boolean {
  return TRACKING_PARAM.test(name);
}

/** The URL without tracking/referral parameters. Unparseable input is returned unchanged. */
export function displayUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw;
  }
  for (const name of [...url.searchParams.keys()]) if (isTrackingParam(name)) url.searchParams.delete(name);
  let out = url.href;
  if (out.endsWith("?")) out = out.slice(0, -1);
  // Show a bare origin without the trailing slash the URL parser adds.
  if (url.pathname === "/" && !url.search && !url.hash && !raw.endsWith("/")) out = out.replace(/\/$/, "");
  return out;
}

/** Strips tracking parameters from a link as written (keeps obfuscation such as hxxp or [.]). */
export function displayRawLink(raw: string): string {
  const q = raw.indexOf("?");
  if (q < 0) return raw;
  const hashAt = raw.indexOf("#", q);
  const query = raw.slice(q + 1, hashAt < 0 ? undefined : hashAt);
  const kept = query.split("&").filter((p) => p && !isTrackingParam(decodeURIComponent(p.split("=")[0] ?? "")));
  return raw.slice(0, q) + (kept.length ? `?${kept.join("&")}` : "") + (hashAt < 0 ? "" : raw.slice(hashAt));
}
