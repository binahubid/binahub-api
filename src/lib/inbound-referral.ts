export type ReferralSignal = { source: string; medium: string };

const aiHosts = new Map([
  ["chatgpt.com", "chatgpt.com"], ["chat.openai.com", "chatgpt.com"],
  ["perplexity.ai", "perplexity.ai"], ["claude.ai", "claude.ai"],
  ["gemini.google.com", "gemini.google.com"], ["copilot.microsoft.com", "copilot.microsoft.com"],
]);

export function detectReferral(source: string | undefined, referrer: string): ReferralSignal | undefined {
  let host = "";
  try {
    const url = new URL(referrer);
    if (url.protocol === "https:" || url.protocol === "http:") host = url.hostname.toLowerCase().replace(/^www\./, "");
  } catch { /* Some apps omit the referrer. */ }
  if (source) {
    const ai = aiHosts.get(source.toLowerCase());
    return ai ? { source: ai, medium: "ai_referral" } : undefined;
  }
  if (aiHosts.has(host)) return { source: aiHosts.get(host)!, medium: "ai_referral" };
  if (!host || host === "binahub.id" || host.endsWith(".binahub.id") || host === "localhost") return undefined;
  if (/(^|\.)(instagram\.com|facebook\.com|linkedin\.com|tiktok\.com|youtube\.com|x\.com|twitter\.com)$/.test(host)) return { source: host, medium: "social" };
  if (/(^|\.)(google\.(?:com|co\.id|com\.sg|co\.uk)|bing\.com|search\.yahoo\.com|duckduckgo\.com)$/.test(host)) return { source: host, medium: "organic" };
  return { source: host, medium: "referral" };
}
