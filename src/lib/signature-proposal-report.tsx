import React from "react";
import { Document, Link, Page, Path, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import type { AssessmentData } from "@/lib/validations";
import type { ProposalResult } from "@/lib/pdf-service";
import { publicSolutionProposal } from "@/lib/proposal-copy";
import { PDFBrand, PDFFooter, PDFListItem, pdfStyles } from "./pdf-brand";
import { EditorialCover, presentationPage, proposalFont } from "./proposal-cover";

const styles = StyleSheet.create({
  page: { ...pdfStyles.page, paddingTop: 82, paddingBottom: 62, fontFamily: proposalFont, color: "#163E3B", backgroundColor: "#EFF7F0" },
  header: { position: "absolute", top: 23, left: 42, right: 42, flexDirection: "row", justifyContent: "space-between", borderBottomWidth: .7, borderBottomColor: "#ACCDC0" },
  headerLabel: { fontSize: 9, color: "#305F56", fontWeight: 700, marginTop: 9 },
  artwork: { position: "absolute", top: 0, right: 0 },
  spread: { flexDirection: "row", gap: 36, alignItems: "flex-start" },
  left: { width: 347, flexShrink: 0, paddingRight: 16 },
  right: { flex: 1 },
  title: { fontSize: 38, fontWeight: 700, letterSpacing: -1.4, color: "#133D3B", marginBottom: 12 },
  lead: { fontSize: 14, fontWeight: 600, marginBottom: 13 },
  heading: { fontSize: 16, fontWeight: 700, marginBottom: 8 },
  sub: { fontSize: 12, fontWeight: 700, marginBottom: 6 },
  copy: { fontSize: 11.5, marginBottom: 9 },
  context: { padding: 17, backgroundColor: "#DDEEE3", marginBottom: 13 },
  contextLabel: { fontSize: 9, fontWeight: 700, color: "#3B625C", marginBottom: 7 },
  programs: { paddingBottom: 4 },
  card: { padding: 14, paddingBottom: 7, backgroundColor: "#F9FCF8", borderTopWidth: 1, borderTopColor: "#8CADA1", marginBottom: 9 },
  programCode: { fontSize: 9, fontWeight: 700, color: "#32655A", marginBottom: 4 },
  discuss: { color: "#1C6356", fontWeight: 700, marginBottom: 9 },
  next: { backgroundColor: "#153F3A", color: "#FFFFFF", padding: 18, marginBottom: 17 },
  nextLink: { color: "#DAF1E5", fontWeight: 700, marginTop: 11 },
  scope: { flex: 1, paddingTop: 13, borderTopWidth: 1, borderTopColor: "#7EA398", marginBottom: 14 },
  listSpread: { flexDirection: "row", gap: 22 },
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

function Ribbon({ reverse = false }: { reverse?: boolean }) {
  return <Svg width={295} height={118} viewBox="0 0 295 118" style={styles.artwork}>
    <Path d={reverse ? "M321 8 C216 -16 277 93 209 102 C144 110 181 23 126 20 C83 17 72 68 25 57" : "M314 11 C241 7 267 89 208 96 C143 103 177 26 127 25 C84 25 80 64 33 61"}
      fill="none" stroke={reverse ? "#ABC9BD" : "#CFE6D7"} strokeWidth={23} strokeLinecap="round" />
  </Svg>;
}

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
      <Ribbon />
      {header}
      <View style={styles.spread}>
        <View style={styles.left}>
          <Text style={styles.title} minPresenceAhead={33}>{t.about}</Text>
          <Text style={styles.lead}>{proposal.opening}</Text>
          {formData.challenge && <View style={styles.context}>
            <Text style={styles.contextLabel} minPresenceAhead={30}>{t.context}</Text>
            <Text style={styles.copy}>{formData.challenge}</Text>
          </View>}
        </View>
        <View style={styles.right}>
          <Text style={styles.heading} minPresenceAhead={34}>{t.solutions}</Text>
          <View style={styles.programs}>
            {proposal.selectedSolutions?.map((program, index) => <View key={program.code || index} style={styles.card}>
              {program.code && <Text style={styles.programCode} minPresenceAhead={25}>{program.code}</Text>}
              <Text style={styles.sub} minPresenceAhead={15}>{locale === "en" ? program.nameEn || program.name : program.name}</Text>
              <Text style={styles.copy}>{locale === "en" ? program.focusEn || program.focus : program.focus}</Text>
              {program.benefits?.map((benefit, benefitIndex) => <PDFListItem key={benefitIndex} color="#32655A">{benefit}</PDFListItem>)}
              <Link style={styles.discuss} src={proposal.consultationUrl}>{t.programCta}</Link>
            </View>)}
          </View>
        </View>
      </View>
      <PDFFooter label={t.confidential} />
    </Page>
    <Page size={presentationPage} style={styles.page}>
      <Ribbon reverse />
      {header}
      <View style={styles.spread}>
        <View style={styles.left}>
          <Text style={styles.title} minPresenceAhead={32}>{t.delivery}</Text>
          <Text style={styles.lead}>{t.method}</Text>
        </View>
        <View style={styles.right}>
          <View style={styles.next} wrap={false}>
            <Text style={styles.heading}>{t.next}</Text>
            <Text style={{ fontSize: 11.5 }}>{proposal.nextStep}</Text>
            <Link style={styles.nextLink} src={proposal.consultationUrl}>{t.next}</Link>
          </View>
          <View style={styles.listSpread}>
            {!!proposal.scope?.length && <View style={styles.scope}>
              <Text style={styles.sub} minPresenceAhead={22}>{t.scope}</Text>
              {proposal.scope.map((item, index) => <PDFListItem key={index} color="#32655A">{item}</PDFListItem>)}
            </View>}
            {!!proposal.deliverables?.length && <View style={styles.scope}>
              <Text style={styles.sub} minPresenceAhead={22}>{t.outputs}</Text>
              {proposal.deliverables.map((item, index) => <PDFListItem key={index} color="#32655A">{item}</PDFListItem>)}
            </View>}
          </View>
        </View>
      </View>
      <PDFFooter label={t.confidential} />
    </Page>
  </Document>;
}
