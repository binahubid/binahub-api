import React from "react";
import { Document, Link, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { AssessmentData } from "@/lib/validations";
import type { ProposalResult } from "@/lib/pdf-service";
import { publicSolutionProposal } from "@/lib/proposal-copy";
import { PDFBrand, PDFFooter, PDFListItem, pdfStyles } from "./pdf-brand";
import { EditorialCover, presentationPage, proposalFont } from "./proposal-cover";

const styles = StyleSheet.create({
  page: { ...pdfStyles.page, paddingTop: 96, fontFamily: proposalFont, color: "#183D38" },
  header: { position: "absolute", top: 28, left: 42, right: 42, flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: "#C6DDD4" },
  headerLabel: { fontSize: 9, color: "#305F56", fontWeight: 700, marginTop: 9 },
  wrap: { flexDirection: "row", gap: 24 },
  intro: { flex: 2, padding: 19, backgroundColor: "#E7F2EB", borderRadius: 6 },
  panel: { flex: 3 },
  heading: { fontSize: 18, fontWeight: 700, color: "#13504C", marginBottom: 11 },
  sub: { fontSize: 12, fontWeight: 700, marginBottom: 6, color: "#13504C" },
  copy: { fontSize: 11, marginBottom: 10 },
  card: { paddingTop: 9, paddingBottom: 10, borderTopWidth: 1, borderTopColor: "#C6DDD4" },
  programCode: { fontSize: 9, fontWeight: 700, color: "#835C27", marginBottom: 4 },
  discuss: { color: "#13504C", fontWeight: 700, marginTop: 8 },
  next: { flex: 2, backgroundColor: "#124542", color: "#FFFFFF", padding: 21, borderRadius: 6 },
  nextTitle: { fontSize: 20, fontWeight: 700, marginBottom: 12 },
  nextLink: { color: "#E0F1E9", fontWeight: 700, marginTop: 12 },
});

const copy = {
  id: {
    title: ["Proposal", "Solusi"] as const, label: "Proposal Solusi",
    about: "Kebutuhan pengembangan", context: "Konteks dari klien",
    solutions: "Program yang diusulkan", delivery: "Rencana pelaksanaan",
    method: "Kegiatan dapat mencakup latihan, simulasi, dan penerapan di tempat kerja. Metode disesuaikan dengan program dan kebutuhan tim.",
    scope: "Ruang lingkup program", outputs: "Hasil yang disiapkan",
    next: "Diskusi dengan BinaHub", programCta: "Diskusikan program ini",
    confidential: "BinaHub | Disiapkan khusus untuk penerima",
    simulation: "Simulasi untuk peninjauan",
  },
  en: {
    title: ["Solution", "Proposal"] as const, label: "Solution Proposal",
    about: "Development needs", context: "Client context",
    solutions: "Recommended programs", delivery: "Delivery plan",
    method: "Activities may include practice, simulation, and application at work. The approach follows the program and team needs.",
    scope: "Program scope", outputs: "Program deliverables",
    next: "Discuss with BinaHub", programCta: "Discuss this program",
    confidential: "BinaHub | Prepared for the recipient",
    simulation: "Simulation for review",
  },
} as const;

export function SignatureProposalReport({
  formData, proposal: storedProposal, locale = "id", issuedAt,
}: { formData: AssessmentData; proposal: ProposalResult; locale?: "id" | "en"; issuedAt: string }) {
  const t = copy[locale];
  const proposal = publicSolutionProposal(storedProposal, locale);
  const company = formData.company || (locale === "en" ? "Your organization" : "Organisasi Anda");
  const header = <View style={styles.header} fixed><PDFBrand /><Text style={styles.headerLabel}>{t.label}</Text></View>;
  return <Document title={t.label + " | " + company} author="PT Binahub Solusi Transformasi">
    <EditorialCover variant="solution" title={t.title} client={company} contact={formData.name}
      description={proposal.proposedProgram} locale={locale} issuedAt={issuedAt}
      status={proposal.isSimulation ? t.simulation : undefined} />
    <Page size={presentationPage} style={styles.page}>
      {header}
      <View style={styles.wrap}>
        <View style={styles.intro}>
          <Text style={styles.heading}>{t.about}</Text>
          <Text style={styles.copy}>{proposal.opening}</Text>
          {formData.challenge && <><Text style={styles.sub}>{t.context}</Text><Text style={styles.copy}>{formData.challenge}</Text></>}
        </View>
        <View style={styles.panel}>
          <Text style={styles.heading} minPresenceAhead={26}>{t.solutions}</Text>
          {proposal.selectedSolutions?.map((program, i) => <View key={program.code || i} style={styles.card}>
            {program.code && <Text style={styles.programCode}>{program.code}</Text>}
            <Text style={styles.sub} minPresenceAhead={12}>{locale === "en" ? program.nameEn || program.name : program.name}</Text>
            <Text style={styles.copy}>{locale === "en" ? program.focusEn || program.focus : program.focus}</Text>
            {program.benefits?.map((benefit, index) => <PDFListItem key={index}>{benefit}</PDFListItem>)}
            <Link style={styles.discuss} src={proposal.consultationUrl}>{t.programCta}</Link>
          </View>)}
        </View>
      </View>
      <PDFFooter label={t.confidential} />
    </Page>
    <Page size={presentationPage} style={styles.page}>
      {header}
      <View style={styles.wrap}>
        <View style={styles.panel}>
          <Text style={styles.heading}>{t.delivery}</Text>
          <Text style={styles.copy}>{t.method}</Text>
          {!!proposal.scope?.length && <><Text style={styles.sub} minPresenceAhead={15}>{t.scope}</Text>
            {proposal.scope.map((item, index) => <PDFListItem key={index}>{item}</PDFListItem>)}</>}
          {!!proposal.deliverables?.length && <><Text style={[styles.sub, { marginTop: 12 }]} minPresenceAhead={15}>{t.outputs}</Text>
            {proposal.deliverables.map((item, index) => <PDFListItem key={index}>{item}</PDFListItem>)}</>}
        </View>
        <View style={styles.next} wrap={false}>
          <Text style={styles.nextTitle}>{t.next}</Text>
          <Text style={{ fontSize: 11 }}>{proposal.nextStep}</Text>
          <Link style={styles.nextLink} src={proposal.consultationUrl}>{t.next}</Link>
        </View>
      </View>
      <PDFFooter label={t.confidential} />
    </Page>
  </Document>;
}
