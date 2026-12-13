import { buildDeliverySlides } from "../delivery-slides";
import { createHash } from "node:crypto";
import { renderToBuffer } from "@react-pdf/renderer";
import type { ProposalSnapshot } from "./proposal";
import { deliveryProposalContent } from "./proposal-content";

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

export function consultantProposalDocument(proposal: ProposalSnapshot, proposalId: string) {
  const { company, name, consultant, issuedAt, days, participants, venue, location, scopeNote, programs, total } = proposal;
  const amount = (value: number | null) => value == null ? "Perlu konfirmasi" : rupiah(value);
  const duration = days.toLocaleString("id-ID") + " hari";
  const participantCount = participants.toLocaleString("id-ID");
  const additional = proposal.additionalComponents ?? [];
  const costs = [
    ...programs.map(item => ({
      name: item.name,
      detail: [duration + " · " + participantCount + " peserta", item.priceBasis].filter(Boolean).join(" · "),
      amount: amount(item.total),
    })),
    ...additional.map(item => ({ name: item.name, detail: "", amount: amount(item.amountIdr) })),
  ];
  if (total == null && proposal.pricedSubtotal != null && proposal.pricedSubtotal > 0) {
    costs.push({ name: "Subtotal yang sudah terhitung", detail: "", amount: amount(proposal.pricedSubtotal) });
  }
  const defaultStep = "Mohon konfirmasi ruang lingkup, jadwal, dan nilai investasi agar kami dapat melanjutkan persiapan program.";
  const storedDefault = "Mohon konfirmasi ruang lingkup dan pilihan jadwal agar kami dapat menyiapkan kesepakatan pelaksanaan.";
  const nextStep = proposal.nextStep?.trim();
  return buildDeliverySlides({
    company: company || name, consultant, contact: name, issuedAt,
    reference: consultantProposalCode(issuedAt, proposalId),
    ...deliveryProposalContent(proposal),
    baseline: proposal.baseline ?? proposal.clientNeeds?.example ?? "",
    successTarget: proposal.successTarget ?? proposal.clientNeeds?.goal ?? "",
    programs: programs.map(program => program.name),
    participants: participantCount,
    duration,
    format: venueLabels[venue] || venue,
    location,
    schedule: proposal.intendedSchedule,
    scope: scopeNote,
    components: additional.map(item => item.name),
    nextStep: !nextStep || nextStep === storedDefault ? defaultStep : nextStep,
    costs,
    total: total == null ? undefined : amount(total),
  });
}

export async function consultantProposalPDF(proposal: ProposalSnapshot, proposalId: string) {
  return renderToBuffer(consultantProposalDocument(proposal, proposalId));
}