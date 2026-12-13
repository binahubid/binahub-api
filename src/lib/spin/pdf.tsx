import React from 'react';
import { readFileSync } from 'node:fs';
import { Document, Image, Link, Page, StyleSheet, Text, View, renderToBuffer } from '@react-pdf/renderer';
import { PDFBrand, PDFFooter, PDFListItem, pdfStyles } from '../pdf-brand';
import { proposalFont } from '../proposal-cover';
import { diagnosticBookingUrl } from '../diagnostic-booking';
import { slideDate } from '../pdf-slide';
import { cleanSpinPunctuation, makeSpinExecutiveSummary, readSpinReport, spinReportNeeds, type SpinReport } from './report';

const navy = '#0B2C6B';
const label = 'BinaHub | Rekomendasi Program | binahub.id';
const artwork = (name: string) => ({ data: readFileSync('public/brand/slide-pdfs/' + name), format: 'jpg' as const });
const cover = artwork('r01-gradient-art.jpg');
const paper = artwork('product-knowledge-paper.jpg');
const closingPaper = artwork('product-knowledge-closing-paper.jpg');
const s = StyleSheet.create({
  page: { ...pdfStyles.page, fontFamily: proposalFont, fontSize: 10.5 },
  fullPage: { position: 'absolute', top: 0, left: 0, width: 595.28, height: 841.89, objectFit: 'cover' },
  coverField: { position: 'absolute', top: 98, bottom: 61, left: 0, right: 0, backgroundColor: '#EAF1FA' },
  coverImage: { width: '100%', height: 404, position: 'absolute', bottom: 0, objectFit: 'cover' },
  coverCopy: { marginTop: 74, maxWidth: 500 },
  title: { fontSize: 48, fontWeight: 700, color: navy, letterSpacing: -1.2, marginBottom: 18 },
  company: { fontWeight: 600, fontSize: 18, color: navy, marginBottom: 9 },
  heading: { fontWeight: 700, fontSize: 18, color: navy, marginBottom: 8 },
  subheading: { fontWeight: 700, fontSize: 11, color: navy, marginBottom: 8 },
  summary: { marginBottom: 18, padding: 14, backgroundColor: '#ECF3FD', borderRadius: 5 },
  tableCaption: { color: '#405779', fontSize: 9.5, marginBottom: 9 },
  tableHeader: { position: 'relative', backgroundColor: navy, color: '#fff', flexDirection: 'row', overflow: 'hidden' },
  headerImage: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: .24 },
  row: { flexDirection: 'row', borderBottomWidth: .55, borderLeftWidth: .55, borderRightWidth: .55, borderColor: '#C9D8EB' },
  label: { width: 115, flexShrink: 0, paddingVertical: 8, paddingHorizontal: 9, fontWeight: 700, borderRightWidth: .55, borderRightColor: '#C9D8EB' },
  cell: { flex: 1, paddingVertical: 8, paddingHorizontal: 10 },
  cellBody: { flex: 1, paddingTop: 8, paddingBottom: 4, paddingHorizontal: 10 },
  masthead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  runningTitle: { marginTop: 5, fontSize: 8.5, color: '#526982', textAlign: 'right' },
  programHeader: { flexDirection: 'row', alignItems: 'flex-start', borderBottomWidth: .7, borderBottomColor: '#456985', paddingBottom: 12, marginBottom: 15, gap: 18 },
  programName: { flex: 1 },
  programKicker: { color: '#85581A', fontSize: 9.3, fontWeight: 600, marginBottom: 9 },
  programTitle: { fontSize: 25, fontWeight: 700, color: '#092649', marginBottom: 5, letterSpacing: -.35 },
  programDescriptor: { color: '#245984', marginBottom: 7 },
  programFacts: { width: 141, borderLeftWidth: .6, borderLeftColor: '#CAD8E6', paddingLeft: 11 },
  programFact: { marginBottom: 5 },
  programFactLabel: { fontSize: 9, color: '#526982', fontWeight: 600, marginBottom: 2 },
  programColumns: { flexDirection: 'row' },
  programColumn: { width: '50%', paddingRight: 12 },
  programSide: { width: '50%', borderLeftWidth: .6, borderLeftColor: '#CAD8E6', paddingLeft: 12 },
  programGroup: { marginBottom: 6 },
  programGroupTitle: { color: '#092649', fontSize: 11, fontWeight: 700, marginBottom: 5 },
  meta: { color: '#395579', fontSize: 10, marginTop: 4 },
  section: { marginBottom: 15 },
  action: { color: '#fff', backgroundColor: navy, borderRadius: 5, padding: 9, fontWeight: 700, textDecoration: 'none' },
  contactPanel: { marginTop: 25, borderTopWidth: .6, borderTopColor: '#C3D5E8', paddingTop: 16 },
  contactEntity: { color: navy, fontSize: 13.5, fontWeight: 700, marginBottom: 12 },
  contactGrid: { flexDirection: 'row', marginBottom: 12 },
  contactColumn: { width: '50%', paddingRight: 12 },
  contactSocials: { width: '50%', paddingLeft: 15, borderLeftWidth: .55, borderLeftColor: '#AE7D39' },
  contactLine: { marginBottom: 6, fontSize: 9.5 },
  contactLabel: { color: '#85581A', fontWeight: 600 },
  contactLink: { color: navy, textDecoration: 'none' },
});

function ProgramList({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return <View style={s.programGroup}>
    <Text style={s.programGroupTitle} minPresenceAhead={25}>{title}</Text>
    {items.map((text, index) => <PDFListItem key={index} color="#85581A">{cleanSpinPunctuation(text)}</PDFListItem>)}
  </View>;
}

function BodyMasthead({ title }: { title: string }) {
  return <View fixed style={s.masthead}><PDFBrand /><Text style={s.runningTitle}>{title}</Text></View>;
}

const contactItems = [
  [['Website', 'binahub.id', 'https://binahub.id'], ['Email', 'info@binahub.id', 'mailto:info@binahub.id'], ['Telepon', '021-29601514', 'tel:+622129601514']],
  [['Instagram', '@binahub.id', 'https://instagram.com/binahub.id'], ['TikTok', '@binahub.id', 'https://tiktok.com/@binahub.id'], ['LinkedIn', 'BinaHub', 'https://www.linkedin.com/company/binahubid/'], ['YouTube', '@binahubid', 'https://www.youtube.com/@binahubid']],
] as const;

function ContactFooter() {
  return <View style={s.contactPanel} wrap={false}>
    <Text style={s.contactEntity}>PT Binahub Solusi Transformasi</Text>
    <View style={s.contactGrid}>
      {contactItems.map((column, index) => <View key={index} style={index === 0 ? s.contactColumn : s.contactSocials}>
        {column.map(([name, value, url]) => <Text key={name} style={s.contactLine}>
          <Text style={s.contactLabel}>{name}  </Text><Link src={url} style={s.contactLink}>{value}</Link>
        </Text>)}
      </View>)}
    </View>
    <Text style={s.contactLine}><Text style={s.contactLabel}>Kantor  </Text>Kencana Tower, Level Mezzanine, Jl. Raya Meruya Ilir No. 88, Business Park Kebon Jeruk, Jakarta Barat 11620</Text>
  </View>;
}

export function SpinPDF({ report, indicativeUrl }: { report: SpinReport; indicativeUrl?: string }) {
  const { advisory, company, summary, issuedAt } = report;
  const review = report.solutions.length === 0;
  const programs = [...report.solutions, ...(report.exploration ?? [])];
  const title = programs.length ? 'Rekomendasi Program' : 'Ringkasan Kebutuhan';
  const booking = diagnosticBookingUrl();
  const needs = spinReportNeeds(report);
  const executiveSummary = cleanSpinPunctuation(report.executiveSummary || makeSpinExecutiveSummary(summary));

  return <Document title={title} author="BinaHub" creationDate={new Date(issuedAt)} modificationDate={new Date(issuedAt)}>
    <Page size="A4" style={s.page}>
      <View style={s.coverField}><Image src={cover} style={s.coverImage} /></View>
      <PDFBrand />
      <View style={s.coverCopy}>
        <Text style={s.title}>{title.replace(' ', '\n')}</Text>
        <Text style={s.company}>{company}</Text>
        <Text style={s.meta}>{slideDate(issuedAt)}</Text>
      </View>
      <PDFFooter label="BinaHub | binahub.id" />
    </Page>
    <Page size="A4" style={s.page}>
      <Image fixed src={paper} style={s.fullPage} />
      <BodyMasthead title={title} />
      <View style={s.summary} wrap={false}>
        <Text style={s.heading}>Ringkasan Eksekutif</Text>
        <Text>{executiveSummary || 'Kebutuhan dan sasaran pengembangan akan dibahas bersama konsultan.'}</Text>
      </View>
      <Text style={s.heading} minPresenceAhead={70}>Detail Kebutuhan</Text>
      <Text style={s.tableCaption}>Berdasarkan jawaban formulir Rekomendasi Program.</Text>
      <View style={s.tableHeader} fixed>
        <Image src={cover} style={s.headerImage} />
        <Text style={s.label}>Aspek</Text>
        <Text style={[s.cell, { fontWeight: 700 }]}>Rincian Temuan & Kondisi Organisasi</Text>
      </View>
      {needs.map(({ label: aspect, items }, index) =>
        <View key={aspect} style={s.row}>
          <Text style={[s.label, { backgroundColor: '#ECF3FD', color: navy }]}>{aspect}</Text>
          <View style={[s.cellBody, { backgroundColor: index % 2 ? '#F5F8FC' : '#FFFFFF' }]}>
            {items.map((item, itemIndex) => <PDFListItem key={itemIndex}>
              <Text style={{ fontWeight: 700 }}>{item.label}: </Text>{item.text}
            </PDFListItem>)}
          </View>
        </View>)}
      <PDFFooter label={label} />
    </Page>
    {programs.map(program => {
      const context = program.consultationFocus ? [program.consultationFocus]
        : [...new Set(program.evidence.map(item => item.need))].map(need => {
          const text = cleanSpinPunctuation(need);
          return text.length > 200 ? text.slice(0, 200).replace(/\s+\S*$/, '') + '…' : text;
        });
      const objectives = program.objectives ?? [...new Set(program.evidence.map(item => item.objective))];
      return <Page key={program.code} size="A4" style={[s.page, { fontSize: 9.8 }]}>
        <Image fixed src={paper} style={s.fullPage} />
        <BodyMasthead title={title} />
        <View style={s.programHeader} wrap={false}>
          <View style={s.programName}>
            <Text style={s.programKicker}>Opsi Pengembangan</Text>
            <Text style={s.programTitle}>{program.name}</Text>
            {program.descriptor && <Text style={s.programDescriptor}>{program.descriptor}</Text>}
            {program.audience && <Text>Sasaran peserta · {program.audience}</Text>}
          </View>
          {(program.duration || program.capacity || program.format) && <View style={s.programFacts}>
            {([
              ['Durasi', program.duration], ['Kapasitas', program.capacity], ['Format', program.format],
            ] as const).map(([name, detail]) => detail && <View key={name} style={s.programFact}>
              <Text style={s.programFactLabel}>{name}</Text>
              <Text>{detail}</Text>
            </View>)}
          </View>}
        </View>
        <View style={s.programColumns}>
          <View style={s.programColumn}>
            <ProgramList title="Sasaran pembelajaran" items={objectives} />
            <ProgramList title="Hasil yang dibawa peserta" items={program.outputs} />
          </View>
          <View style={s.programSide}>
            <ProgramList title="Materi dan aktivitas" items={program.components} />
            <ProgramList title="Kompetensi inti" items={program.coreCompetencies ?? program.competencies} />
            <ProgramList title="Kompetensi pendukung" items={program.supportingCompetencies} />
            {program.deliveryNote && <ProgramList title="Catatan pelaksanaan" items={[program.deliveryNote]} />}
            <ProgramList title="Kaitan dengan Kebutuhan Anda" items={context} />
          </View>
        </View>
        <PDFFooter label={label} />
      </Page>;
    })}
    <Page size="A4" style={s.page}>
      <Image fixed src={closingPaper} style={s.fullPage} />
      <PDFBrand />
      <View style={{ marginTop: 50 }}>
        <Text style={s.heading} minPresenceAhead={28}>Konsultasikan dengan tim kami</Text>
        {review && <Text style={s.section}>{advisory?.description ?? 'Kecocokan program dapat dibahas berdasarkan kebutuhan Anda.'}</Text>}
        {!!report.confirmations.length && <View style={s.section}>
          <Text style={s.subheading} minPresenceAhead={25}>Hal yang Perlu Dibahas</Text>
          {[...new Set([...(advisory?.reasons ?? []), ...report.confirmations])].map(text => <PDFListItem key={text}>{text}</PDFListItem>)}
        </View>}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 6, marginBottom: 15 }} wrap={false}>
          {!!programs.length && indicativeUrl && <Link style={s.action} src={indicativeUrl}>Preliminary Proposal</Link>}
          <Link style={s.action} src={booking}>Janji Temu</Link>
        </View>
        <Text style={pdfStyles.note}>{report.disclaimer}</Text>
      </View>
      <ContactFooter />
      <PDFFooter label={label} />
    </Page>
  </Document>;
}

export async function renderSpinPDF(input: unknown, indicativeUrl?: string) {
  return renderToBuffer(<SpinPDF report={readSpinReport(input)} indicativeUrl={indicativeUrl} />);
}
