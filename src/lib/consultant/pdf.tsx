import React from "react";
import { PDFListItem } from "../pdf-brand";
import { createHash } from "node:crypto";
import {
  Document, Line, Page, Path, StyleSheet, Svg,
  Text, View, renderToBuffer,
} from "@react-pdf/renderer";
import { PDFBrand, PDFFooter, pdfStyles as base } from "@/lib/pdf-brand";
import { EditorialCover, presentationPage, proposalFont } from "@/lib/proposal-cover";
import { spinSummaryPoints } from "@/lib/spin/summary-points";
import type { ProposalSnapshot } from "./proposal";

const navy = "#0b2c6b";
const blue = "#164d9c";
const gold = "#d9a441";
const lightGold = "#ffd98b";
const muted = "#375578";
const sky = "#e8f3ff";
const month = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "Asia/Jakarta" });

export const rupiah = (v: number | null) => v === null ? "—" : "Rp" + v.toLocaleString("id-ID");

export function consultantProposalCode(issuedAt: string, proposalId: string) {
  const parts = month.formatToParts(new Date(issuedAt));
  const date = ["year", "month"].map(part => parts.find(entry => entry.type === part)?.value).join("");
  const serial = createHash("sha256").update(proposalId).digest("hex").slice(0, 10).toUpperCase();
  return `BH/${date}/${serial}`;
}

export const consultantProposalFilename = (issuedAt: string, proposalId: string) =>
  "Proposal-BinaHub-" + consultantProposalCode(issuedAt, proposalId).replaceAll("/", "-") + ".pdf";

const venueLabels: Record<string, string> = { indoor: "Indoor", outdoor: "Outdoor", hybrid: "Kombinasi", online: "Online" };

const s = StyleSheet.create({
  page: { ...base.page, paddingTop: 24, paddingBottom: 58, fontFamily: proposalFont, color: "#18304f", backgroundColor: "#FAFBFD" },
  subhead: { marginTop: 14, marginBottom: 7, fontSize: 12, fontWeight: 700, color: navy },
  sectionTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  headRef: { fontSize: 8, color: muted, marginTop: 7, fontWeight: 700 },
  banner: {
    position: "relative", paddingTop: 7, paddingBottom: 11,
    marginBottom: 13, borderBottomWidth: 1, borderBottomColor: "#C4D6E8",
  },
  sectionArt: { position: "absolute", right: 0, top: 0 },
  bannerLabel: { color: "#795016", fontSize: 8.5, fontWeight: 700, letterSpacing: 1, marginBottom: 6 },
  bannerTitle: { color: "#10294F", fontSize: 31, fontWeight: 700, maxWidth: 660, letterSpacing: -.82 },
  bannerMeta: { color: muted, fontSize: 9, marginTop: 5 },
  metrics: { flexDirection: "row", marginBottom: 12, backgroundColor: "#10294F" },
  metric: { flex: 1, minHeight: 50, paddingVertical: 9, paddingHorizontal: 14 },
  metricLabel: { fontSize: 9, color: "#D8E5F6", marginBottom: 5 },
  metricValue: { fontSize: 16, fontWeight: 700, color: "#FFFFFF" },
  deliveryDetails: { marginBottom: 10 },
  schedule: { marginTop: 4 },
  flowPanel: { flex: 1, padding: 10, borderTopWidth: 2 },
  flowTitle: { fontSize: 11, fontWeight: 700, marginBottom: 5, color: navy },
  scopePanel: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: "#D9C395" },
  priceBox: { backgroundColor: "#F2E7CB", padding: 14, marginBottom: 14 },
  priceTitle: { marginBottom: 5, fontSize: 20, fontWeight: 700, color: navy },
  tableHead: { paddingVertical: 9, paddingHorizontal: 11, flexDirection: "row", backgroundColor: "#10294F" },
  tableRow: { paddingVertical: 8, paddingHorizontal: 11, flexDirection: "row", borderBottomWidth: .65, borderBottomColor: "#d8e7fa" },
  tableEven: { backgroundColor: "#f4f8ff" },
  tableText: { width: "68%", paddingRight: 12 },
  tableAmount: { width: "32%", textAlign: "right", color: navy, fontWeight: 700, fontSize: 10 },
  tableLabel: { color: "#FFFFFF", fontSize: 9, fontWeight: 700 },
  total: { padding: 13, marginTop: 13, marginBottom: 8, backgroundColor: "#10294F", borderBottomWidth: 4, borderBottomColor: gold },
  totalLabel: { fontSize: 9.5, fontWeight: 700, color: lightGold, marginBottom: 4 },
  totalValue: { fontSize: 22, fontWeight: 700, color: "#fff" },
  totalHint: { fontSize: 9, color: "#d9ecff", marginTop: 5 },
  mix: { marginTop: 10, padding: 10, backgroundColor: sky },
  mixTitle: { fontSize: 10, fontWeight: 700, color: navy, marginBottom: 6 },
  mixBar: { height: 8, flexDirection: "row", borderRadius: 4, overflow: "hidden", marginBottom: 7 },
  mixLegend: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4 },
  mixKey: { flexDirection: "row", alignItems: "center", gap: 5 },
  mixSwatch: { width: 7, height: 7, borderRadius: 2 },
  nextSteps: { gap: 7, marginBottom: 10 },
  nextStep: { padding: 10, borderTopWidth: 1, borderTopColor: "#A8BDD4" },
});

const diagramTones = {
  first: { fill: "#E9F0FA", marker: blue },
  middle: { fill: "#F0F4F8", marker: "#365B7E" },
  last: { fill: "#FBF4E3", marker: "#976016" },
};
type DiagramStage = {
  label: string;
  items: string[];
  tone: keyof typeof diagramTones;
  weight?: number;
  scopeNote?: string;
};

function SectionArt() {
  return (
    <Svg width={157} height={61} viewBox="0 0 157 61" style={s.sectionArt}>
      <Path d="M71 0H157L129 61H44Z" fill="#E7EEF8" />
      <Path d="M118 0H127L101 61H92Z" fill={gold} />
      <Path d="M146 0H157L130 61H119Z" fill="#112A4E" />
      <Line x1={65} x2={39} y1={0} y2={61} stroke="#C5D5EB" strokeWidth={1} />
    </Svg>
  );
}

function SectionHeader({ code, label, title, meta }: { code: string; label: string; title: string; meta?: string }) {
  return (
    <View fixed>
      <View style={s.sectionTop}><PDFBrand /><Text style={s.headRef}>{code}</Text></View>
      <View style={s.banner}>
        <SectionArt />
        <Text style={s.bannerLabel}>{label}</Text>
        <Text style={s.bannerTitle}>{title}</Text>
        {meta && <Text style={s.bannerMeta}>{meta}</Text>}
      </View>
    </View>
  );
}

function FlowDiagram({ stages }: { stages: DiagramStage[] }) {
  return <View style={{ flexDirection: 'row', gap: 12, marginBottom: 8 }}>
    {stages.filter(stage => stage.items.length || stage.scopeNote).map(({ label, items, tone, weight, scopeNote }) => {
      const palette = diagramTones[tone];
      return <View key={label} style={[s.flowPanel, { flex: weight ?? 1, backgroundColor: palette.fill, borderTopColor: palette.marker }]}>
        {items.length > 0 && <Text style={s.flowTitle} minPresenceAhead={20}>{label}</Text>}
        {items.map((item, itemIndex) => (
          <PDFListItem key={itemIndex} color={palette.marker}>{item}</PDFListItem>
        ))}
        {scopeNote && <View style={s.scopePanel}>
          <Text style={s.flowTitle} minPresenceAhead={16}>Ruang lingkup yang diusulkan</Text>
          <Text orphans={2} widows={2}>{scopeNote}</Text>
        </View>}
      </View>;
    })}
  </View>;
}

function InvestmentBreakdown({ program, additional, isEstimate }: { program: number; additional: number; isEstimate: boolean }) {
  const series = [
    { label: "Program", value: program, color: blue },
    { label: "Komponen tambahan", value: additional, color: gold },
  ];
  const total = program + additional;
  return (
    <View style={s.mix} wrap={false}>
      <Text style={s.mixTitle}>{isEstimate ? "Komposisi estimasi investasi" : "Komposisi subtotal yang sudah terhitung"}</Text>
      <View style={s.mixBar}>
        {series.map(item => <View key={item.label} style={{ width: `${item.value / total * 100}%`, backgroundColor: item.color }} />)}
      </View>
      <View style={s.mixLegend}>
        {series.map(item => <View key={item.label} style={s.mixKey}>
          <View style={[s.mixSwatch, { backgroundColor: item.color }]} />
          <Text style={base.note}>{item.label} · {rupiah(item.value)}</Text>
        </View>)}
      </View>
    </View>
  );
}

export async function consultantProposalPDF(p: ProposalSnapshot, proposalId: string) {
  const code = consultantProposalCode(p.issuedAt, proposalId);
  const client = p.company || p.name;
  const components = p.additionalComponents ?? [];
  const programTotal = p.programs.reduce((value, program) => value + (program.total ?? 0), 0);
  const additionalTotal = components.reduce((value, item) => value + (item.amountIdr ?? 0), 0);
  const chargeRows = [
    ...p.programs.map(program => ({ name: program.name, amount: program.total, note: program.priceBasis })),
    ...components.map(item => ({ name: item.name, amount: item.amountIdr, note: undefined })),
  ];
  const facts = [
    { label: "Durasi per program", value: `${p.days.toLocaleString("id-ID")} hari` },
    { label: "Jumlah peserta", value: p.participants.toLocaleString("id-ID") },
    { label: "Format", value: venueLabels[p.venue] || p.venue },
  ] as const;
  const summary: DiagramStage[] = [
    { label: "Konteks konsultasi", tone: "first", items: spinSummaryPoints(p.summary.situation) },
    { label: "Tantangan dan dampak", tone: "middle", weight: 1.5, items: [...spinSummaryPoints(p.summary.problem), ...spinSummaryPoints(p.summary.impact)] },
    { label: "Hasil yang diharapkan", tone: "last", items: spinSummaryPoints(p.summary.outcome), scopeNote: p.scopeNote || undefined },
  ];

  return renderToBuffer(
    <Document title={`Proposal Program Pengembangan | ${p.company}`}
      author={`${p.consultant} | BinaHub`} subject={code}
      creationDate={new Date(p.issuedAt)} modificationDate={new Date(p.issuedAt)}>
      <EditorialCover variant="delivery" title={["Proposal", "Pelaksanaan"]}
        client={client} contact={p.company ? p.name : undefined} sender={p.consultant}
        senderRole="Konsultan BinaHub" issuedAt={p.issuedAt} reference={code} />
      <Page size={presentationPage} style={s.page}>
        <SectionHeader code={code} label="RINGKASAN USULAN" title="Kebutuhan dan rencana pelaksanaan" />
        <View style={s.metrics} wrap={false}>
          {facts.map(({ label, value }, index) => (
              <View key={label} style={index ? [s.metric, { borderLeftWidth: 1, borderLeftColor: "#42628A" }] : s.metric}>
                <Text style={s.metricLabel}>{label}</Text>
                <Text style={s.metricValue}>{value}</Text>
              </View>
          ))}
        </View>
        <View style={s.deliveryDetails} wrap={false}>
          <Text>Lokasi: {p.location || "Dikonfirmasi bersama"}</Text>
          {p.intendedSchedule && <Text style={s.schedule}>Preferensi jadwal: {p.intendedSchedule}</Text>}
        </View>
        <FlowDiagram stages={summary} />
        <PDFFooter label="BinaHub | Proposal program pengembangan" />
      </Page>
      {p.programs.map(program => (
        <Page key={program.code} size={presentationPage} style={s.page}>
          <SectionHeader code={code} label="RANCANGAN PROGRAM" title={program.name} meta={program.code} />
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 18 }}>
            <View style={{ flex: 3 }}>
              <FlowDiagram stages={[
                { label: "Sasaran pembelajaran", items: program.objectives, tone: "first" },
                { label: "Komponen pelaksanaan", items: program.components ?? [], tone: "middle" },
                { label: "Hasil yang dibawa peserta", items: program.outputs ?? [], tone: "last" },
              ]} />
            </View>
            <View style={[s.priceBox, { flex: 1 }]} wrap={false}>
              <Text style={[s.metricLabel, { color: "#74521E" }]}>Investasi program</Text>
              <Text style={s.priceTitle}>{program.total === null ? "Perlu konfirmasi" : rupiah(program.total)}</Text>
              <Text style={base.note}>{program.priceBasis || program.capacity}</Text>
            </View>
          </View>
          <PDFFooter label="BinaHub | Proposal program pengembangan" />
        </Page>
      ))}
      <Page size={presentationPage} style={s.page}>
        <SectionHeader code={code} label="INVESTASI" title="Investasi dan langkah berikutnya" />
        <View style={{ flexDirection: "row", gap: 18 }}><View style={{ flex: 3 }}>
        <View style={s.tableHead} minPresenceAhead={44}>
          <Text style={[s.tableLabel, s.tableText]}>Program dan komponen tambahan</Text>
          <Text style={[s.tableAmount, s.tableLabel]}>Jumlah (IDR)</Text>
        </View>
        {chargeRows.map(({ name, amount, note }, index) => (
          <View key={index} style={index % 2 === 0 ? [s.tableRow, s.tableEven] : s.tableRow} wrap={false}>
            <View style={s.tableText}><Text>{name}</Text>{note && <Text style={[base.note, { marginTop: 4 }]}>{note}</Text>}</View>
            <Text style={s.tableAmount}>{amount === null ? "Perlu konfirmasi" : rupiah(amount)}</Text>
          </View>
        ))}
        <View style={s.total} wrap={false}>
          <Text style={s.totalLabel}>Total investasi</Text>
          <Text style={s.totalValue}>{p.total === null ? "Perlu konfirmasi" : rupiah(p.total)}</Text>
          {p.total === null && p.pricedSubtotal != null && p.pricedSubtotal > 0 &&
            <Text style={s.totalHint}>Subtotal yang sudah terhitung: {rupiah(p.pricedSubtotal)}</Text>}
        </View>
        <Text style={base.note}>{p.priceNote}</Text>
        </View><View style={{ flex: 2 }}>
          <Text style={s.subhead}>Langkah berikutnya</Text>
          <View style={s.nextSteps}>
            <View style={[s.nextStep, { backgroundColor: diagramTones.first.fill }]}>
              <Text style={s.flowTitle}>Konfirmasi usulan</Text>
              <Text>{p.nextStep || "Konfirmasi ruang lingkup dan pilihan jadwal bersama konsultan BinaHub."}</Text>
            </View>
            <View style={[s.nextStep, { backgroundColor: diagramTones.last.fill }]}>
              <Text style={s.flowTitle}>Rincian pelaksanaan</Text>
              <Text>BinaHub menyiapkan rincian jadwal, pembagian peserta, dan ketentuan investasi untuk disepakati.</Text>
            </View>
          </View>
          <Text style={base.note}>Penanggung jawab konsultasi: {p.consultant}</Text>
          {programTotal > 0 && additionalTotal > 0 && (
            <InvestmentBreakdown program={programTotal} additional={additionalTotal} isEstimate={p.total !== null} />
          )}
        </View></View>
        <PDFFooter label="BinaHub | Proposal program pengembangan" />
      </Page>
    </Document>,
  );
}
