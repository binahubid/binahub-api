import React from 'react';
import { readFileSync } from 'node:fs';
import { Circle, Document, Image, Link, Page, Path, Rect, StyleSheet, Svg, Text, View, renderToBuffer } from '@react-pdf/renderer';
import { PDFBrand, PDFFooter, PDFListItem, pdfStyles } from '../pdf-brand';
import { ProposalCoverPage, proposalFont } from '../proposal-cover';
import { diagnosticBookingUrl } from '../diagnostic-booking';
import { cleanSpinPunctuation, makeSpinExecutiveSummary, readSpinReport, spinReportNeeds, type SpinReport } from './report';

const navy = '#0B2C6B';
const label = 'BinaHub | Rekomendasi Program | binahub.id';
const artwork = (name: string) => ({ data: readFileSync('public/brand/slide-pdfs/' + name), format: 'jpg' as const });
const headerArt = artwork('r01-gradient-art.jpg');
const paper = artwork('product-knowledge-paper.jpg');
const closingPaper = artwork('product-knowledge-closing-paper.jpg');
const s = StyleSheet.create({
  page: { ...pdfStyles.page, fontFamily: proposalFont, fontSize: 10.5 },
  fullPage: { position: 'absolute', top: 0, left: 0, width: 595.28, height: 841.89, objectFit: 'cover' },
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
  section: { marginBottom: 15 },
  action: { color: '#fff', backgroundColor: navy, borderRadius: 5, padding: 9, fontWeight: 700, textDecoration: 'none' },
  contactPanel: { marginTop: 'auto', borderTopWidth: .6, borderTopColor: '#C3D5E8', paddingTop: 13 },
  contactEntity: { color: navy, fontSize: 13.5, fontWeight: 700, marginBottom: 12 },
  contactGrid: { flexDirection: 'row' },
  contactColumn: { width: '41%', paddingRight: 12 },
  contactSocials: { width: '59%', paddingLeft: 15, borderLeftWidth: .55, borderLeftColor: '#AE7D39' },
  contactRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  contactStack: { flex: 1 },
  contactLabel: { color: '#85581A', fontWeight: 600, fontSize: 8.5, marginBottom: 2 },
  contactLink: { color: navy, textDecoration: 'none', fontSize: 10 },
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

const socialPaths = {
  TikTok: 'M15.4 3.5c.3 2.2 1.6 3.8 3.8 4.2v3.1a7.2 7.2 0 0 1-3.7-1.2v5.9c0 3-2.2 5.1-5.2 5.1-2.8 0-5-2-5-4.8 0-3.2 2.8-5.3 6.1-4.7v3.2c-1.4-.4-2.8.3-2.8 1.6 0 1 .8 1.7 1.8 1.7 1.1 0 1.8-.7 1.8-2V3.5h3.2Z',
  LinkedIn: 'M5.1 8.8h3.3v10.6H5.1V8.8Zm1.7-5.2c1.1 0 1.9.8 1.9 1.8 0 1.1-.8 1.9-1.9 1.9S4.9 6.5 4.9 5.4c0-1 .8-1.8 1.9-1.8Zm3.7 5.2h3.1v1.4h.1c.4-.8 1.5-1.7 3.1-1.7 3.3 0 3.9 2.2 3.9 5v5.9h-3.3v-5.2c0-1.2 0-2.8-1.7-2.8s-2 1.3-2 2.7v5.3h-3.3V8.8Z',
  YouTube: 'M23.5 6.5a3 3 0 0 0-2.1-2.1C19.5 4 12 4 12 4s-7.5 0-9.4.4a3 3 0 0 0-2.1 2.1A31 31 0 0 0 0 12a31 31 0 0 0 .5 5.5 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.5zM9.75 15.02V8.48L15.5 12l-5.75 3.02z',
};

type ContactItem = typeof contactItems[number][number];

function ContactIcon({ name }: { name: ContactItem[0] }) {
  const gold = '#85581A';
  return <Svg width={14} height={14} viewBox="0 0 24 24">
    {name === 'Website' ? <>
      <Circle cx={12} cy={12} r={8.5} stroke={gold} strokeWidth={1.6} fill="none" />
      <Path d="M3.5 12h17M12 3.5c2.5 2.5 3.8 5.3 3.8 8.5s-1.3 6-3.8 8.5c-2.5-2.5-3.8-5.3-3.8-8.5s1.3-6 3.8-8.5Z" stroke={gold} strokeWidth={1.6} fill="none" />
    </> : name === 'Email' ? <>
      <Rect x={3.5} y={5.5} width={17} height={13} rx={2} stroke={gold} strokeWidth={1.6} fill="none" />
      <Path d="m4 7 8 5.5L20 7" stroke={gold} strokeWidth={1.6} strokeLinejoin="round" fill="none" />
    </> : name === 'Telepon' ?
      <Path d="M8 3.5H5.5a2 2 0 0 0-2 2c0 8.3 6.7 15 15 15a2 2 0 0 0 2-2V16l-4.6-1.7-1.6 2a11 11 0 0 1-6.6-6.6l2-1.6L8 3.5Z" stroke={gold} strokeWidth={1.6} strokeLinejoin="round" fill="none" />
      : name === 'Instagram' ? <>
      <Rect x={4} y={4} width={16} height={16} rx={4} stroke={gold} strokeWidth={1.8} fill="none" />
      <Circle cx={12} cy={12} r={3.4} stroke={gold} strokeWidth={1.8} fill="none" />
      <Circle cx={16.8} cy={7.2} r={.95} fill={gold} />
    </> : <Path d={socialPaths[name]} fill={gold} />}
  </Svg>;
}

function ContactFooter() {
  return <View style={s.contactPanel} wrap={false}>
    <Text style={s.contactEntity}>PT Binahub Solusi Transformasi</Text>
    <View style={s.contactGrid}>
      {contactItems.map((items, index) => <View key={index} style={index === 0 ? s.contactColumn : s.contactSocials}>
        {items.map(([name, value, url], row) => <View key={name} style={[s.contactRow, { marginBottom: row === items.length - 1 ? 0 : 7 }]}>
          <ContactIcon name={name} />
          <View style={s.contactStack}>
            <Text style={s.contactLabel}>{name}</Text>
            <Link src={url} style={s.contactLink}>{value}</Link>
          </View>
        </View>)}
      </View>)}
    </View>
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
    <ProposalCoverPage
      title={programs.length ? ['Rekomendasi', 'Pengembangan', 'Organisasi'] : ['Ringkasan', 'Kebutuhan']}
      client={company}
      issuedAt={issuedAt}
    />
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
        <Image src={headerArt} style={s.headerImage} />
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
      <View style={{ marginTop: 50, marginBottom: 22 }}>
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
