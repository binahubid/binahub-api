import React from "react";
import { Document } from "@react-pdf/renderer";
import type { AssessmentData } from "@/lib/validations";
import type { ProposalResult } from "@/lib/pdf-service";
import { publicSolutionProposal } from "@/lib/proposal-copy";
import { proposalDate, proposalDesign, TemplateCover, TemplateSection, type TemplateEntry } from "./proposal-template";

const copy = {
  id: {
    title: ["Proposal", "Solusi"], label: "Proposal Solusi",
    about: "Kebutuhan pengembangan", context: "Konteks dari klien",
    delivery: "Rencana pelaksanaan", scope: "Ruang lingkup program", outputs: "Hasil yang disiapkan",
    method: "Kegiatan dapat mencakup latihan, simulasi, dan penerapan di tempat kerja. Metode disesuaikan dengan program dan kebutuhan tim.",
    next: "Diskusi dengan BinaHub", programCta: "Diskusikan program ini", simulation: "Simulasi untuk peninjauan",
  },
  en: {
    title: ["Solution", "Proposal"], label: "Solution Proposal",
    about: "Development needs", context: "Client context",
    delivery: "Delivery plan", scope: "Program scope", outputs: "Program deliverables",
    method: "Activities may include practice, simulation, and application at work. The approach follows the program and team needs.",
    next: "Discuss with BinaHub", programCta: "Discuss this program", simulation: "Simulation for review",
  },
} as const;

export function SignatureProposalReport({ formData, proposal: storedProposal, locale = "id", issuedAt, identity }: {
  formData: AssessmentData; proposal: ProposalResult; locale?: "id" | "en"; issuedAt: string; identity?: string;
}) {
  const t = copy[locale];
  const proposal = publicSolutionProposal(storedProposal, locale);
  const company = formData.company || (locale === "en" ? "Your organization" : "Organisasi Anda");
  const design = proposalDesign("solution", identity || (formData.email + "|" + issuedAt));
  const introduction: TemplateEntry[] = [
    { text: proposal.opening },
    ...(formData.challenge ? [{ label: t.context, text: formData.challenge }] : []),
  ];
  const delivery: TemplateEntry[] = [
    { text: t.method },
    ...(proposal.scope?.length ? [{ label: t.scope, bullets: proposal.scope }] : []),
    ...(proposal.deliverables?.length ? [{ label: t.outputs, bullets: proposal.deliverables }] : []),
  ];

  return <Document title={t.label + " | " + company} author="PT Binahub Solusi Transformasi">
    <TemplateCover design={design} title={[...t.title]} client={company} date={proposalDate(issuedAt, locale)}
      subtitle={proposal.proposedProgram || t.label} status={proposal.isSimulation ? t.simulation : undefined}/>
    <TemplateSection design={design} kind="opening" eyebrow={t.label} title={t.about} entries={introduction}/>
    {proposal.selectedSolutions?.map((program, index) =>
      <TemplateSection key={program.code || index} design={design} kind="detail" eyebrow={program.code || t.label}
        title={locale === "en" ? program.nameEn || program.name : program.name}
        entries={[
          { text: locale === "en" ? program.focusEn || program.focus : program.focus, bullets: program.benefits },
          { link: { title: t.programCta, url: proposal.consultationUrl } },
        ]}/>
    )}
    <TemplateSection design={design} kind="opening" eyebrow={t.label} title={t.delivery} entries={delivery}/>
    <TemplateSection design={design} kind="detail" eyebrow={t.label} title={t.next}
      entries={[{ text: proposal.nextStep, link: { title: t.next, url: proposal.consultationUrl } }]}/>
  </Document>;
}
