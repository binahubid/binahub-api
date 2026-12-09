import { buildDeliverySlides } from "../delivery-slides";
import { createHash } from "node:crypto";
import { renderToBuffer } from "@react-pdf/renderer";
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

export async function consultantProposalPDF(proposal: ProposalSnapshot, proposalId: string) {
  const { company, name, consultant, issuedAt, summary, days, participants, venue, location, scopeNote, programs, total, priceNote } = proposal;
  const amount = (value: number | null) => value === null ? "Perlu konfirmasi" : rupiah(value);
  const costs = [
    ...programs.map(item => ({ name: item.name, detail: item.priceBasis || "", amount: amount(item.total) })),
    ...(proposal.additionalComponents ?? []).map(item => ({ name: item.name, detail: "", amount: amount(item.amountIdr) })),
  ];
  if (total === null && proposal.pricedSubtotal != null && proposal.pricedSubtotal > 0) {
    costs.push({ name: "Subtotal yang sudah terhitung", detail: "", amount: amount(proposal.pricedSubtotal) });
  }
  return renderToBuffer(buildDeliverySlides({
    company: company || name, consultant, contact: name, issuedAt,
    reference: consultantProposalCode(issuedAt, proposalId),
    context: summary.problem,
    summary: [summary.situation, summary.impact, summary.outcome].filter(Boolean).join("\n\n"),
    program: programs.map(program => program.name).join(" · "),
    solutions: programs.map(program => ({ ...program, focus: program.objectives })),
    objectives: programs.flatMap(program => program.objectives),
    outputs: programs.flatMap(program => program.outputs ?? []),
    logistics: [
      `${days.toLocaleString("id-ID")} hari per program · ${participants.toLocaleString("id-ID")} peserta`,
      venueLabels[venue] || venue,
      location || "Lokasi dikonfirmasi bersama",
      ...(proposal.intendedSchedule ? [proposal.intendedSchedule] : []),
    ],
    scope: scopeNote ? [scopeNote] : [],
    nextStep: proposal.nextStep || "Konfirmasi ruang lingkup dan pilihan jadwal bersama konsultan BinaHub.",
    costs,
    total: total === null ? undefined : amount(total),
    terms: [priceNote, "Pajak dan termin pembayaran dikonfirmasi bersama."],
  }));
}