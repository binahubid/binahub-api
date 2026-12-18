export type OutboundMetricDelivery = {
  campaignId: string;
  campaignName: string;
  sender: "binahub" | "consultant";
  step: number;
  providerEmailId: string | null;
  linkId: string | null;
  status: string;
  occurredAt: string;
};

export const outboundMetricEvents = [
  "email.delivered", "email.opened", "email.clicked", "email.bounced",
  "email.complained", "email.delivery_delayed", "email.failed", "email.suppressed",
] as const;

const dayLength = 86_400_000;
const jakartaOffset = 7 * 3_600_000;
const dayKey = (time: number) => new Date(time).toISOString().slice(0, 10);

export async function readOutboundPages<T>(query: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const pageSize = 500;
  const rows: T[] = [];
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await query(start, start + pageSize - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) return rows;
  }
}

export function outboundMetricsPeriod(now: Date, days: number) {
  const jakartaToday = dayKey(now.getTime() + jakartaOffset);
  const firstMidnight = Date.parse(jakartaToday) - (days - 1) * dayLength;
  return {
    since: new Date(firstMidnight - jakartaOffset).toISOString(),
    until: new Date(firstMidnight + days * dayLength - jakartaOffset).toISOString(),
    asOf: now.toISOString(),
    dates: Array.from({ length: days }, (_, index) => dayKey(firstMidnight + index * dayLength)),
  };
}

function zeroMetrics() {
  return {
    accepted: 0, delivered: 0, opened: 0, clicked: 0, resendClicked: 0, websiteClicked: 0,
    bounced: 0, complained: 0, delayed: 0, failed: 0, suppressed: 0, blocked: 0, pending: 0, uncertain: 0, deliveryIssues: 0,
  };
}

export function summarizeOutboundEmail(
  dates: string[],
  deliveries: OutboundMetricDelivery[],
  providerEvents: ReadonlyMap<string, ReadonlySet<string>>,
  clickedLinks: ReadonlySet<string>,
) {
  const totals = zeroMetrics();
  const daily = dates.map((day) => ({ day, accepted: 0, delivered: 0, opened: 0, clicked: 0 }));
  const byDay = new Map(daily.map((point) => [point.day, point]));
  const byCampaign = new Map<string, Pick<OutboundMetricDelivery, "campaignId" | "campaignName" | "sender" | "step"> & ReturnType<typeof zeroMetrics>>();

  for (const delivery of deliveries) {
    const accepted = delivery.status === "sent";
    const day = dayKey(Date.parse(delivery.occurredAt) + jakartaOffset);
    const point = byDay.get(day);
    if (!point) continue;
    const { campaignId, campaignName, sender, step, providerEmailId, linkId } = delivery;
    const key = `${sender}:${campaignId}:${step}`;
    const campaign = byCampaign.get(key) ?? { campaignId, campaignName, sender, step, ...zeroMetrics() };
    byCampaign.set(key, campaign);
    const events = accepted && providerEmailId ? providerEvents.get(providerEmailId) : undefined;
    const resendClicked = Boolean(events?.has("email.clicked"));
    const websiteClicked = Boolean(accepted && linkId && clickedLinks.has(linkId));
    const delivered = Boolean(events?.has("email.delivered"));
    const opened = Boolean(events?.has("email.opened"));
    const clicked = resendClicked || websiteClicked;
    const failed = delivery.status === "failed" || Boolean(events?.has("email.failed"));
    const suppressed = Boolean(events?.has("email.suppressed"));
    const deliveryIssue = failed || suppressed || ["blocked", "uncertain"].includes(delivery.status);
    for (const counts of [totals, campaign]) {
      counts.accepted += Number(accepted);
      counts.delivered += Number(delivered);
      counts.opened += Number(opened);
      counts.clicked += Number(clicked);
      counts.resendClicked += Number(resendClicked);
      counts.websiteClicked += Number(websiteClicked);
      counts.bounced += Number(Boolean(events?.has("email.bounced")));
      counts.complained += Number(Boolean(events?.has("email.complained")));
      counts.delayed += Number(Boolean(events?.has("email.delivery_delayed")));
      counts.failed += Number(failed);
      counts.suppressed += Number(suppressed);
      counts.blocked += Number(delivery.status === "blocked");
      counts.pending += Number(["queued", "processing"].includes(delivery.status));
      counts.uncertain += Number(delivery.status === "uncertain");
      counts.deliveryIssues += Number(deliveryIssue);
    }
    point.accepted += Number(accepted);
    point.delivered += Number(delivered);
    point.opened += Number(opened);
    point.clicked += Number(clicked);
  }

  return { totals, daily, campaigns: [...byCampaign.values()] };
}
