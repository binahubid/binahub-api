import { detectReferral } from "./inbound-referral";

export type InboundAttribution = {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  gclid?: string;
  fbclid?: string;
  msclkid?: string;
  landingPage?: string;
  referrer?: string;
};

export type ClassifiedChannel = "direct" | "organic" | "paid_search" | "paid_social" | "social" | "referral" | "email" | "other";

const SOCIAL_SOURCES = new Set(["facebook", "fb", "instagram", "ig", "linkedin", "tiktok", "x", "twitter", "youtube"]);
const SEARCH_SOURCES = new Set(["google", "bing", "yahoo", "duckduckgo"]);

function lower(value?: string) {
  return value?.trim().toLocaleLowerCase("en-US") || "";
}

function referrerHost(value?: string) {
  if (!value) return "";
  try { return new URL(value).hostname.toLocaleLowerCase("en-US").replace(/^www\./, ""); }
  catch { return ""; }
}

/**
 * Normalizes channels deterministically. We intentionally do not infer an
 * advertising channel from an opaque referrer alone; unknown values remain
 * referral/other instead of being falsely reported as paid traffic.
 */
export function classifyInboundAttribution(input: InboundAttribution): ClassifiedChannel {
  const source = lower(input.utmSource);
  const medium = lower(input.utmMedium);
  const referrer = referrerHost(input.referrer);
  const hasPaidClickId = Boolean(input.gclid || input.msclkid);

  if (!source && !medium && !referrer && !hasPaidClickId && !input.fbclid) return "direct";
  if (medium === "email" || medium === "newsletter") return "email";
  if (hasPaidClickId || medium === "cpc" || medium === "ppc" || medium === "paid_social" || medium === "paid-social") {
    return SOCIAL_SOURCES.has(source) || Boolean(input.fbclid) || medium.includes("social") ? "paid_social" : "paid_search";
  }
  if (medium === "ai_referral") return "referral";
  if (medium === "social" || input.fbclid || SOCIAL_SOURCES.has(source) || /(^|\.)(facebook|instagram|linkedin|tiktok|twitter|x|youtube)\./.test(referrer)) return "social";
  if (medium === "organic" || SEARCH_SOURCES.has(source) || /(^|\.)(google|bing|yahoo|duckduckgo)\./.test(referrer)) return "organic";
  if (source || medium || referrer) return "referral";
  return "other";
}

export function compactInboundAttribution(input: InboundAttribution) {
  const clean: InboundAttribution = {};
  for (const key of ["utmSource", "utmMedium", "utmCampaign", "utmContent", "utmTerm", "gclid", "fbclid", "msclkid"] as const) {
    const value = input[key]?.trim();
    if (value && !/@|[\r\n]|https?:\/\/|(?:access_token|api_key|secret)=/i.test(value)) clean[key] = value;
  }
  for (const key of ["landingPage", "referrer"] as const) {
    try {
      const url = new URL(input[key] || "");
      if (!["https:", "http:"].includes(url.protocol)) continue;
      if (key === "landingPage") {
        if (url.hostname === "binahub.id" || url.hostname.endsWith(".binahub.id")) clean.landingPage = url.origin + url.pathname;
      } else {
        if (url.hostname !== "binahub.id" && !url.hostname.endsWith(".binahub.id")) clean.referrer = url.origin;
      }
    } catch { /* No URL was provided. */ }
  }
  const inferred = detectReferral(clean.utmSource, clean.referrer || "");
  if (inferred) {
    clean.utmSource = inferred.source;
    clean.utmMedium ||= inferred.medium;
  }
  return clean;
}
