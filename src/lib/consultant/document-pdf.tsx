import React from "react";
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { PDFBrand, PDFFooter, pdfColors, pdfStyles } from "@/lib/pdf-brand";
import { proposalFont } from "@/lib/proposal-cover";
import { documentDate, invoiceTerbilang } from "./document-template";
import type { ConsultantDocument } from "./documents";
import { proposalMoney } from "./pricing";

const organization = "PT BinaHub Solusi Transformasi";
const styles = StyleSheet.create({
  page: { ...pdfStyles.page, paddingTop: 36, fontFamily: proposalFont },
  masthead: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start",
    paddingBottom: 4, marginBottom: 16, borderBottomWidth: 1, borderBottomColor: pdfColors.navy,
  },
  references: { width: "53%", alignItems: "flex-end" },
  draft: { fontSize: 9, fontWeight: 600, color: pdfColors.gold, marginBottom: 4 },
  reference: { color: pdfColors.muted, fontSize: 9.5, marginBottom: 4, textAlign: "right" },
  number: { color: pdfColors.navy, fontSize: 10.5, fontWeight: 600, marginBottom: 4, textAlign: "right" },
  title: { ...pdfStyles.title, fontSize: 24, marginBottom: 16 },
  subject: { ...pdfStyles.title, fontSize: 20, marginTop: 4, marginBottom: 12 },
  recipient: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 20, marginBottom: 16 },
  recipientDetails: { flex: 1 },
  dueDate: { width: "31%", alignItems: "flex-end" },
  dueDateValue: { color: pdfColors.navy, fontSize: 13, fontWeight: 600, textAlign: "right" },
  parties: { flexDirection: "row", gap: 24, marginBottom: 16 },
  party: { flex: 1, borderTopWidth: 0.75, borderTopColor: pdfColors.rule, paddingTop: 8 },
  partyHeading: { fontSize: 9.5, fontWeight: 600, color: pdfColors.muted, marginBottom: 4 },
  person: { color: pdfColors.navy, fontWeight: 600, marginBottom: 4 },
  secondary: { color: pdfColors.muted, marginTop: 4 },
  text: { marginBottom: 8 },
  clause: { ...pdfStyles.sub, marginTop: 4, marginBottom: 8 },
  bullet: { flexDirection: "row", marginBottom: 4 },
  bulletMarker: { width: 12, color: pdfColors.navy, flexShrink: 0 },
  bulletBody: { flex: 1 },
  table: { marginBottom: 16 },
  row: { flexDirection: "row", borderBottomWidth: 0.65, borderBottomColor: pdfColors.rule, paddingVertical: 8, paddingHorizontal: 8 },
  tableHead: { backgroundColor: pdfColors.ice, color: pdfColors.navy, fontWeight: 600, fontSize: 9.5 },
  index: { width: "7%" },
  description: { width: "43%", paddingRight: 8 },
  qty: { width: "10%", textAlign: "right" },
  price: { width: "19%", textAlign: "right" },
  lineTotal: { width: "21%", textAlign: "right" },
  totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 20, paddingTop: 12 },
  words: { flex: 1, maxWidth: "53%" },
  total: { alignItems: "flex-end", width: "42%" },
  totalValue: { textAlign: "right", fontWeight: 600, fontSize: 20, color: pdfColors.navy },
  signatureRow: { flexDirection: "row", gap: 24, marginTop: 20 },
  signature: { flex: 1 },
  signatureName: { paddingTop: 4, fontWeight: 600, color: pdfColors.navy, borderTopWidth: 0.65, borderTopColor: pdfColors.rule, marginTop: 36 },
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

function Party({ caption, name, role, company, address }: { caption: string; name: string; role: string; company: string; address?: string }) {
  return <View style={styles.party}>
    <Text style={styles.partyHeading}>{caption}</Text>
    <Text style={styles.person}>{name}</Text>
    <Text>{company}</Text>
    {role && <Text style={styles.secondary}>{role}</Text>}
    {address && <Text style={styles.secondary}>{address}</Text>}
  </View>;
}

export function renderConsultantDocument(doc: ConsultantDocument) {
  const { kind, number, payload } = doc;
  const { fields, term, skpNumber, amountIdr, content } = payload;
  const invoice = kind === "invoice";
  const bap = kind === "bap";
  return renderToBuffer(<Document title={fields.title} author="BinaHub" subject={number}>
    <Page size="A4" style={styles.page}>
      <View style={styles.masthead} wrap={false}>
        <PDFBrand />
        <View style={styles.references}>
          <Text style={styles.draft}>Draf</Text>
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
      {bap && <View style={styles.parties} wrap={false}>
        <Party caption={fields.senderCaption} name={fields.senderName}
          role={fields.senderRole} company={organization} />
        <Party caption={fields.clientCaption} name={fields.clientName}
          role={fields.clientRole} company={fields.clientCompany} address={fields.clientAddress} />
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
      <DocumentText value={content} />
      {kind !== "bap" && fields.paymentInstructions && <View>
        <Text style={styles.clause} minPresenceAhead={22}>Instruksi Pembayaran</Text>
        <DocumentText value={fields.paymentInstructions} />
      </View>}
      <View style={styles.signatureRow} wrap={false}>
        <View style={styles.signature}>
          <Text>{fields.senderCaption}</Text><Text>{organization}</Text>
          <Text style={styles.signatureName}>{fields.senderName}</Text>
          {fields.senderRole && <Text>{fields.senderRole}</Text>}
        </View>
        {!invoice && <View style={styles.signature}>
          <Text>{fields.clientCaption}</Text><Text>{fields.clientCompany}</Text>
          <Text style={styles.signatureName}>{fields.clientName}</Text>
          {fields.clientRole && <Text>{fields.clientRole}</Text>}
        </View>}
      </View>
      <PDFFooter label="BinaHub | Draf dokumen proyek" />
    </Page>
  </Document>);
}
