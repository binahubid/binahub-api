export type OutboundMetricDelivery = {
  id: string;
  campaign_id: string;
  provider_email_id: string | null;
  link_id: string | null;
  status: string;
  created_at: string;
  updated_at: string;
};

export const outboundMetricEvents = [
  "email.delivered", "email.opened", "email.clicked", "email.bounced",
  "email.complained", "email.delivery_delayed", "email.failed", "email.suppressed",
] as const;

const dayLength = 86_400_000;
const jakartaOffset = 7 * 3_600_000;
const dayKey = (time: number) => new Date(time).toISOString().slice(0, 10);

export function outboundMetricsPeriod(now: Date, days: number) {
  const jakartaToday = dayKey(now.getTime() + jakartaOffset);
  const firstMidnight = Date.parse(jakartaToday) - (days - 1) * dayLength;
  return {
    since: new Date(firstMidnight - jakartaOffset).toISOString(),
    asOf: now.toISOString(),
    dates: Array.from({ length: days }, (_, index) => dayKey(firstMidnight + index * dayLength)),
  };
}

function zeroMetrics() {
  return {
    accepted: 0, delivered: 0, opened: 0, clicked: 0, resendClicked: 0, websiteClicked: 0,
    bounced: 0, complained: 0, delayed: 0, failed: 0, suppressed: 0, blocked: 0, pending: 0, uncertain: 0,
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
  const byCampaign = new Map<string, ReturnType<typeof zeroMetrics>>();

  for (const delivery of deliveries) {
    const accepted = delivery.status === "sent";
    const day = dayKey(Date.parse(accepted ? delivery.updated_at : delivery.created_at) + jakartaOffset);
    const point = byDay.get(day);
    if (!point) continue;
    const campaign = byCampaign.get(delivery.campaign_id) ?? zeroMetrics();
    byCampaign.set(delivery.campaign_id, campaign);
    const events = accepted && delivery.provider_email_id ? providerEvents.get(delivery.provider_email_id) : undefined;
    const resendClicked = Boolean(events?.has("email.clicked"));
    const websiteClicked = Boolean(accepted && delivery.link_id && clickedLinks.has(delivery.link_id));
    const delivered = Boolean(events?.has("email.delivered"));
    const opened = Boolean(events?.has("email.opened"));
    const clicked = resendClicked || websiteClicked;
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
      counts.failed += Number(Boolean(events?.has("email.failed")));
      counts.suppressed += Number(Boolean(events?.has("email.suppressed")));
      counts.blocked += Number(delivery.status === "blocked");
      counts.pending += Number(["queued", "processing"].includes(delivery.status));
      counts.uncertain += Number(delivery.status === "uncertain");
    }
    point.accepted += Number(accepted);
    point.delivered += Number(delivered);
    point.opened += Number(opened);
    point.clicked += Number(clicked);
  }

  const campaigns = Array.from(byCampaign, ([campaignId, counts]) => ({ campaignId, ...counts }));
  return { totals, daily, campaigns };
}
