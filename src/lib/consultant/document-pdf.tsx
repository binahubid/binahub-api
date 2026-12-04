import React from "react";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Document, Font, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { PDFBrand, pdfColors, pdfStyles } from "@/lib/pdf-brand";
import { defaultInvoiceWording, documentBankWording, documentDate, documentWording, invoiceNote, invoiceTerbilang, legacyBapIntroduction, skpSigner } from "./document-template";
import type { ConsultantDocument } from "./documents";
import { proposalMoney } from "./pricing";

const organization = "PT BinaHub Solusi Transformasi";
const fontFamily = "BinaHubDocumentArial";
const installedArial = join(process.cwd(), "private", "pdf-fonts");
const fontDirectory = process.platform === "win32" && !existsSync(join(installedArial, "arial.ttf"))
  ? join(process.env.WINDIR ?? "C:/Windows", "Fonts")
  : installedArial;

Font.register({ family: fontFamily, fonts: [
  { src: join(fontDirectory, "arial.ttf"), fontWeight: 400 },
  { src: join(fontDirectory, "arialbd.ttf"), fontWeight: 700 },
] });

const styles = StyleSheet.create({
  page: { ...pdfStyles.page, paddingTop: 36, fontFamily, fontSize: 11 },
  masthead: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start",
    paddingBottom: 4, marginBottom: 16, borderBottomWidth: 1, borderBottomColor: pdfColors.navy,
  },
  references: { width: "53%", alignItems: "flex-end" },
  draft: { fontWeight: 700, color: "#85540f", marginBottom: 4 },
  reference: { color: pdfColors.muted, marginBottom: 4, textAlign: "right" },
  number: { color: pdfColors.navy, fontWeight: 700, marginBottom: 4, textAlign: "right" },
  title: { fontSize: 12, fontWeight: 700, color: pdfColors.navy, marginBottom: 16 },
  subject: { fontSize: 12, fontWeight: 700, color: pdfColors.navy, marginTop: 4, marginBottom: 12 },
  recipient: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 20, marginBottom: 16 },
  recipientDetails: { flex: 1 },
  dueDate: { width: "31%", alignItems: "flex-end" },
  dueDateValue: { color: pdfColors.navy, fontSize: 12, fontWeight: 700, textAlign: "right" },
  parties: { marginVertical: 8 },
  party: { marginBottom: 12 },
  detailRow: { flexDirection: "row", marginBottom: 4 },
  detailLabel: { width: 112, flexShrink: 0, color: pdfColors.muted },
  detailValue: { flex: 1 },
  partyDesignation: { marginTop: 4 },
  designation: { fontWeight: 700, color: pdfColors.navy },
  partyHeading: { fontWeight: 700, color: pdfColors.muted, marginBottom: 4 },
  person: { color: pdfColors.navy, fontWeight: 700, marginBottom: 4 },
  secondary: { color: pdfColors.muted, marginTop: 4 },
  text: { marginBottom: 8 },
  clause: { fontSize: 12, fontWeight: 700, color: pdfColors.navy, marginTop: 4, marginBottom: 8 },
  bullet: { flexDirection: "row", marginBottom: 4 },
  bulletMarker: { width: 12, color: pdfColors.navy, flexShrink: 0 },
  bulletBody: { flex: 1 },
  table: { marginBottom: 16 },
  row: { flexDirection: "row", borderBottomWidth: 0.65, borderBottomColor: pdfColors.rule, paddingVertical: 8, paddingHorizontal: 8 },
  tableHead: { backgroundColor: pdfColors.ice, color: pdfColors.navy, fontWeight: 700 },
  index: { width: "7%" },
  description: { width: "43%", paddingRight: 8 },
  qty: { width: "10%", textAlign: "right" },
  price: { width: "19%", textAlign: "right" },
  lineTotal: { width: "21%", textAlign: "right" },
  totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 20, paddingTop: 12 },
  words: { flex: 1, maxWidth: "53%" },
  total: { alignItems: "flex-end", width: "42%" },
  totalValue: { textAlign: "right", fontWeight: 700, fontSize: 12, color: pdfColors.navy },
  signatureRow: { flexDirection: "row", gap: 24, marginTop: 20 },
  signature: { flex: 1 },
  signatureName: { paddingTop: 4, fontWeight: 700, color: pdfColors.navy, borderTopWidth: 0.65, borderTopColor: pdfColors.rule, marginTop: 36 },
  approvedName: { marginTop: 16, marginBottom: 4, fontSize: 12, fontWeight: 700, color: pdfColors.navy },
  approvedAt: { marginTop: 4, color: pdfColors.muted },
  invoiceAccount: { marginBottom: 8, fontWeight: 700 },
  footerLabel: { ...pdfStyles.footerLabel, fontSize: 11 },
  footerPage: { ...pdfStyles.footerPage, fontSize: 11, height: 16 },
});

function DocumentText({ value }: { value: string }) {
  return <View>{value.split("\n").map((line, index) => {
    if (!line.trim()) return null;
    if (line.startsWith("## ")) return <Text key={index} style={styles.clause} minPresenceAhead={24}>{line.slice(3)}</Text>;
    if (line.startsWith("- ")) return <View key={index} style={styles.bullet}>
      <Text style={styles.bulletMarker}>•</Text><Text style={styles.bulletBody} orphans={2} widows={2}>{line.slice(2)}</Text>
    </View>;
    return <Text key={index} style={styles.text} orphans={2} widows={2}>{line}</Text>;
  })}</View>;
}

function Party({ caption, name, role, company, domicile }: {
  caption: string; name: string; role: string; company: string; domicile?: string;
}) {
  return <View style={styles.party} wrap={false}>
    <View style={styles.detailRow}><Text style={styles.detailLabel}>Nama</Text><Text style={styles.detailValue}>{name}</Text></View>
    <View style={styles.detailRow}><Text style={styles.detailLabel}>Jabatan</Text><Text style={styles.detailValue}>{role || "—"}</Text></View>
    <View style={styles.detailRow}><Text style={styles.detailLabel}>Perusahaan</Text><Text style={styles.detailValue}>{company}</Text></View>
    <View style={styles.detailRow}><Text style={styles.detailLabel}>Berkedudukan</Text><Text style={styles.detailValue}>{domicile || "—"}</Text></View>
    <Text style={styles.partyDesignation}>Selanjutnya disebut <Text style={styles.designation}>{caption}</Text></Text>
  </View>;
}

const bapWeekday = new Intl.DateTimeFormat("id-ID", { weekday: "long", timeZone: "UTC" });

export function renderConsultantDocument(doc: ConsultantDocument, options: { issued?: boolean; approvedAt?: string } = {}) {
  const { kind, number, payload } = doc;
  const { fields, term, skpNumber, amountIdr, content } = payload;
  const { issued = false, approvedAt } = options;
  const invoice = kind === "invoice";
  const bap = kind === "bap";
  const invoiceAccount = invoice ? documentBankWording("invoice", fields) : "";
  let body = kind === "skp" ? documentWording(kind, fields, amountIdr) : content;
  if (bap && body.startsWith(legacyBapIntroduction)) body = body.slice(legacyBapIntroduction.length).trimStart();
  if (invoice) body = invoiceAccount ? invoiceNote(body) : body || defaultInvoiceWording;
  return renderToBuffer(<Document title={fields.title} author="BinaHub" subject={number}
    creationDate={new Date(doc.updated_at)} modificationDate={new Date(approvedAt ?? doc.updated_at)}>
    <Page size="A4" style={styles.page}>
      <View style={styles.masthead} wrap={false}>
        <PDFBrand />
        <View style={styles.references}>
          {!issued && <Text style={styles.draft}>Draf</Text>}
          <Text style={styles.number}>{number}</Text>
          <Text style={styles.reference}>{fields.issuedPlace ? `${fields.issuedPlace}, ` : ""}{documentDate(fields.issuedOn)}</Text>
          {fields.purchaseOrder && <Text style={styles.reference}>PO {fields.purchaseOrder}</Text>}
          {skpNumber && <Text style={styles.reference}>Rujukan SKP {skpNumber} · {term?.name}</Text>}
        </View>
      </View>
      {kind !== "skp" && <Text style={styles.title} minPresenceAhead={28}>{fields.title}</Text>}
      {!bap && <View style={styles.recipient} wrap={false}>
        <View style={styles.recipientDetails}>
          <Text style={styles.partyHeading}>Kepada Yth.</Text>
          <Text style={styles.person}>{fields.clientName}</Text>
          <Text>{fields.clientCompany}{fields.clientRole ? ` · ${fields.clientRole}` : ""}</Text>
          {fields.clientAddress && <Text style={styles.secondary}>{fields.clientAddress}</Text>}
        </View>
        {invoice && term && <View style={styles.dueDate}>
          <Text style={styles.partyHeading}>Jatuh tempo</Text>
          <Text style={styles.dueDateValue}>{documentDate(term.dueOn)}</Text>
        </View>}
      </View>}
      {kind === "skp" && <View wrap={false} minPresenceAhead={28}>
        <Text style={styles.partyHeading}>Perihal</Text>
        <Text style={styles.subject}>{fields.title}</Text>
      </View>}
      {bap && <View style={styles.parties}>
        <Text style={styles.text} minPresenceAhead={82}>
          Pada hari ini, {bapWeekday.format(new Date(fields.issuedOn + "T00:00:00Z"))} tanggal {documentDate(fields.issuedOn)}, kami yang bertanda tangan di bawah ini.
        </Text>
        <Party caption={fields.senderCaption} name={fields.senderName}
          role={fields.senderRole} company={organization} domicile={fields.senderDomicile} />
        <Party caption={fields.clientCaption} name={fields.clientName}
          role={fields.clientRole} company={fields.clientCompany} domicile={fields.clientAddress} />
      </View>}
      {invoice && <View style={styles.table}>
        <View style={[styles.row, styles.tableHead]} wrap={false} minPresenceAhead={32}>
          <Text style={styles.index}>No.</Text><Text style={styles.description}>Uraian</Text>
          <Text style={styles.qty}>Jml.</Text><Text style={styles.price}>Harga satuan</Text><Text style={styles.lineTotal}>Jumlah</Text>
        </View>
        {fields.items.map((item, index) => <View style={styles.row} key={index} wrap={false}>
          <Text style={styles.index}>{index + 1}</Text><Text style={styles.description}>{item.description}</Text>
          <Text style={styles.qty}>{item.quantity}</Text><Text style={styles.price}>{proposalMoney(item.unitPriceIdr)}</Text>
          <Text style={styles.lineTotal}>{proposalMoney(item.quantity * item.unitPriceIdr)}</Text>
        </View>)}
        <View style={styles.totalRow} wrap={false}>
          <View style={styles.words}><Text style={styles.partyHeading}>Terbilang</Text>
            <Text>{invoiceTerbilang(amountIdr)}</Text></View>
          <View style={styles.total}><Text style={styles.partyHeading}>Total tagihan</Text>
            <Text style={styles.totalValue}>{proposalMoney(amountIdr)}</Text></View>
        </View>
      </View>}
      <DocumentText value={body} />
      {kind !== "bap" && fields.paymentInstructions && <DocumentText value={fields.paymentInstructions} />}
      {invoiceAccount && <View wrap={false}>
        <Text style={styles.text}>Pembayaran mohon dapat ditransfer ke:</Text>
        <Text style={styles.invoiceAccount}>{invoiceAccount}</Text>
        <Text style={styles.text}>Terima kasih.</Text>
      </View>}
      <View style={styles.signatureRow} wrap={false}>
        <View style={styles.signature}>
          <Text>{fields.senderCaption}</Text><Text>{organization}</Text>
          {kind === "skp" && issued ? <>
            <Text style={approvedAt ? styles.approvedName : styles.signatureName}>{skpSigner.name}</Text>
            <Text>{skpSigner.role}</Text>
            {approvedAt && <Text style={styles.approvedAt}>Disetujui melalui Portal BinaHub pada {new Intl.DateTimeFormat("id-ID", {
              dateStyle: "long", timeStyle: "short", timeZone: "Asia/Jakarta",
            }).format(new Date(approvedAt))} WIB.</Text>}
          </> : <>
            <Text style={styles.signatureName}>{fields.senderName}</Text>
            {fields.senderRole && <Text>{fields.senderRole}</Text>}
          </>}
        </View>
        {!invoice && <View style={styles.signature}>
          <Text>{fields.clientCaption}</Text><Text>{fields.clientCompany}</Text>
          <Text style={styles.signatureName}>{fields.clientName}</Text>
          {fields.clientRole && <Text>{fields.clientRole}</Text>}
        </View>}
      </View>
      <View fixed style={pdfStyles.footer}>
        <Text style={styles.footerLabel}>{issued ? "BinaHub | Dokumen proyek" : "BinaHub | Draf dokumen proyek"}</Text>
        <Text style={styles.footerPage} render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
      </View>
    </Page>
  </Document>);
}
