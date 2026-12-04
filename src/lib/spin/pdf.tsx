import React from "react";
import { Document, renderToBuffer } from "@react-pdf/renderer";
import { type SpinReport, SpinReportSchema } from "./report";
import { spinSummaryParagraph } from "./summary-points";
import { proposalDate, proposalDesign, TemplateCover, TemplateSection } from "../proposal-template";

export function SpinPDF({ report }: { report: SpinReport }) {
  const design = proposalDesign("recommendation", report.reference || report.company + "|" + report.issuedAt);
  const title = "Rekomendasi Pengembangan Organisasi";
  const candidates = [...report.solutions, ...(report.exploration || [])];
  const exploration = new Set((report.exploration || []).map(program => program.code));
  const discussion = report.bookingUrl || "mailto:admin@binahub.id?subject=Diskusi%20program%20BinaHub";
  const stages = [
    { label: "Konteks", text: spinSummaryParagraph(report.summary.situation) },
    { label: "Tantangan", text: spinSummaryParagraph(report.summary.problem) },
    { label: "Dampak", text: spinSummaryParagraph(report.summary.impact) },
    { label: "Hasil yang diharapkan", text: spinSummaryParagraph(report.summary.outcome) },
  ];
  const guidance = report.advisory || {
    title: candidates.length ? "Arah pengembangan yang direkomendasikan" : "Mari perjelas arah pengembangan Anda",
    description: candidates.length ? "Program berikut menghubungkan kebutuhan kerja dengan fokus pengembangan."
      : "Gunakan ringkasan ini untuk memperjelas sasaran dan pendekatan bersama BinaHub.",
    reasons: [],
  };
  return <Document title={title} author="BinaHub" creationDate={new Date(report.issuedAt)} modificationDate={new Date(report.issuedAt)}>
    <TemplateCover design={design} title={["Rekomendasi", "Program"]} client={report.company}
      date={proposalDate(report.issuedAt)} subtitle="Pengembangan organisasi"/>
    <TemplateSection design={design} kind={design === 6 ? "detail" : "opening"} eyebrow="Rekomendasi pengembangan organisasi" title="Ringkasan arah pengembangan"
      badges={["Ringkasan SPIN", "Konteks", "Tantangan", "Dampak"]} entries={stages}/>
    <TemplateSection design={design} kind="detail" eyebrow="Rekomendasi Program" title={report.solutions.length ? "Program yang relevan" : "Opsi untuk konsultasi"}
      badges={["Kebutuhan", "Fokus pengembangan", "Diskusi bersama"]} entries={[
        { label: guidance.title, text: guidance.description, bullets: guidance.reasons },
        ...candidates.map(program => ({ label: program.code + " | " + program.name, text: program.competencies?.slice(0, 3).join(" / ") })),
      ]}/>
    {candidates.map(program => <TemplateSection key={program.code} design={design} kind="detail" eyebrow={program.code} title={program.name}
      badges={[exploration.has(program.code) ? "Opsi untuk konsultasi" : "Kenapa program ini relevan?", "Kompetensi program", "Hasil dan materi"]}
      entries={[
        ...program.evidence.map(evidence => ({ label: evidence.need, text: "Fokus pembelajaran: " + evidence.objective })),
        ...(program.competencies?.length ? [{ label: "Kompetensi yang dikembangkan", text: program.competencies.join(" / ") + ". Fokus program, bukan hasil pengukuran kompetensi." }] : []),
        ...(program.outputs.length ? [{ label: "Hasil yang dibawa pulang", bullets: program.outputs }] : []),
        ...(program.components.length ? [{ label: "Materi dan komponen program", bullets: program.components }] : []),
        { link: { title: "Diskusikan program ini", url: discussion } },
      ]}/>)}
    <TemplateSection design={design} kind="opening" eyebrow="Persiapan pelaksanaan" title="Rencana tindak lanjut"
      badges={design === 6 ? ["Persiapan", "Diskusi"] : ["Sebelum pelaksanaan", "Sasaran", "Peserta", "Jadwal"]} entries={[
        { label: "Sebelum pelaksanaan", bullets: report.confirmations },
        { label: "Langkah berikutnya", text: report.nextStep, link: { title: "Jadwalkan diskusi", url: discussion } },
        { text: report.disclaimer },
      ]}/>
  </Document>;
}

export async function renderSpinPDF(input: unknown) {
  return renderToBuffer(<SpinPDF report={SpinReportSchema.parse(input)}/>);
}
