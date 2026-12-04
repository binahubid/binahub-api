import React from "react";
import { createHash } from "node:crypto";
import { Document, renderToBuffer } from "@react-pdf/renderer";
import { proposalDate, proposalDesign, TemplateCover, TemplateSection, type TemplateEntry } from "@/lib/proposal-template";
import { spinSummaryPoints } from "@/lib/spin/summary-points";
import type { ProposalSnapshot } from "./proposal";

const month = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "Asia/Jakarta" });
const venueLabels: Record<string, string> = { indoor: "Indoor", outdoor: "Outdoor", hybrid: "Kombinasi", online: "Online" };

export const rupiah = (v: number | null) => v === null ? "—" : "Rp" + v.toLocaleString("id-ID");

export function consultantProposalCode(issuedAt: string, proposalId: string) {
  const parts = month.formatToParts(new Date(issuedAt));
  const date = ["year", "month"].map(part => parts.find(entry => entry.type === part)?.value).join("");
  const serial = createHash("sha256").update(proposalId).digest("hex").slice(0, 10).toUpperCase();
  return "BH/" + date + "/" + serial;
}

export const consultantProposalFilename = (issuedAt: string, proposalId: string) =>
  "Proposal-BinaHub-" + consultantProposalCode(issuedAt, proposalId).replaceAll("/", "-") + ".pdf";

export async function consultantProposalPDF(p: ProposalSnapshot, proposalId: string) {
  const code = consultantProposalCode(p.issuedAt, proposalId);
  const design = proposalDesign("delivery", proposalId);
  const client = p.company || p.name;
  const facts = [
    p.days.toLocaleString("id-ID") + " hari per program",
    p.participants.toLocaleString("id-ID") + " peserta",
    venueLabels[p.venue] || p.venue,
    p.location || "Lokasi dikonfirmasi bersama",
    p.intendedSchedule,
  ].filter(Boolean).join(" · ");
  const scope: TemplateEntry[] = [
    { label: "Rencana pelaksanaan", text: facts },
    { label: "Konteks konsultasi", bullets: spinSummaryPoints(p.summary.situation) },
    { label: "Tantangan dan dampak", bullets: [...spinSummaryPoints(p.summary.problem), ...spinSummaryPoints(p.summary.impact)] },
    { label: "Hasil yang diharapkan", bullets: spinSummaryPoints(p.summary.outcome) },
    ...(p.scopeNote ? [{ label: "Ruang lingkup yang diusulkan", text: p.scopeNote }] : []),
  ];
  const amount = (value: number | null) => value === null ? "Perlu konfirmasi" : rupiah(value);
  const charges: TemplateEntry[] = [
    ...p.programs.map(item => ({ label: item.name, amount: amount(item.total), text: item.priceBasis })),
    ...(p.additionalComponents ?? []).map(item => ({ label: item.name, amount: amount(item.amountIdr) })),
    { label: "Total investasi", amount: amount(p.total), text: p.priceNote },
  ];
  if (p.total === null && p.pricedSubtotal != null && p.pricedSubtotal > 0) {
    charges.push({ label: "Subtotal yang sudah terhitung", amount: rupiah(p.pricedSubtotal) });
  }

  return renderToBuffer(
    <Document title={"Proposal Pelaksanaan | " + client} author={p.consultant + " | BinaHub"} subject={code}
      creationDate={new Date(p.issuedAt)} modificationDate={new Date(p.issuedAt)}>
      <TemplateCover design={design} title={["Proposal", "Pelaksanaan"]} client={client} date={proposalDate(p.issuedAt)}
        subtitle="Rencana program pengembangan" sender={p.consultant} reference={code}/>
      <TemplateSection design={design} kind="opening" eyebrow={code} title={design === 4 ? "Rencana pelaksanaan" : "Kebutuhan dan rencana pelaksanaan"} entries={scope}/>
      {p.programs.map(program => <TemplateSection key={program.code} design={design} kind="detail" eyebrow={program.code} title={program.name}
        entries={[
          { label: "Sasaran pembelajaran", bullets: program.objectives },
          { label: "Komponen pelaksanaan", bullets: program.components ?? [] },
          { label: "Hasil yang dibawa peserta", bullets: program.outputs ?? [] },
          { label: "Investasi program", amount: amount(program.total), text: program.priceBasis || program.capacity },
        ]}/>)}
      <TemplateSection design={design} kind="opening" eyebrow={code} title="Investasi program" entries={charges}/>
      <TemplateSection design={design} kind="detail" eyebrow={code} title="Langkah berikutnya" entries={[
        { label: "Konfirmasi usulan", text: p.nextStep || "Konfirmasi ruang lingkup dan pilihan jadwal bersama konsultan BinaHub." },
        { label: "Rincian pelaksanaan", text: "BinaHub menyiapkan rincian jadwal, pembagian peserta, dan ketentuan investasi untuk disepakati." },
        { label: "Konsultan BinaHub", text: p.consultant },
      ]}/>
    </Document>,
  );
}
