import React from 'react';
import { readFileSync } from 'node:fs';
import { Document, Image, Link, Page, StyleSheet, Text, View, renderToBuffer } from '@react-pdf/renderer';
import { PDFBrand, PDFFooter, PDFListItem, pdfStyles } from '../pdf-brand';
import { proposalFont } from '../proposal-cover';
import { diagnosticBookingUrl } from '../diagnostic-booking';
import { slideDate } from '../pdf-slide';
import { makeSpinExecutiveSummary, readSpinReport, type SpinReport } from './report';

const navy = '#0B2C6B';
const catalogPaper = { data: readFileSync('public/brand/slide-pdfs/product-knowledge-paper.jpg'), format: 'jpg' as const };
const art = { data: readFileSync('public/brand/slide-pdfs/r01-gradient-art.jpg'), format: 'jpg' as const };
const s = StyleSheet.create({
  page: { ...pdfStyles.page, fontFamily: proposalFont, fontSize: 10.5 },
  coverImage: { width: '100%', height: 330, objectFit: 'cover', borderRadius: 6 },
  title: { fontSize: 43, fontWeight: 700, color: navy, marginTop: 42, marginBottom: 15 },
  heading: { fontWeight: 700, fontSize: 19, color: navy, marginBottom: 10 },
  subheading: { fontWeight: 700, fontSize: 11, color: navy, marginBottom: 8 },
  summary: { marginBottom: 24, padding: 15, backgroundColor: '#ECF3FD', borderRadius: 5 },
  tableHeader: { position: 'relative', backgroundColor: navy, color: '#fff', flexDirection: 'row', borderRadius: 4, overflow: 'hidden' },
  headerImage: { position: 'absolute', left: 0, right: 0, top: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: .24 },
  row: { flexDirection: 'row', borderBottomWidth: .5, borderLeftWidth: .5, borderRightWidth: .5, borderColor: '#C9D8EB' },
  label: { width: 116, flexShrink: 0, padding: 10, fontWeight: 700 },
  cell: { flex: 1, padding: 10 },
  programPaper: { position: 'absolute', top: 0, left: 0, width: 595.28, height: 841.89, objectFit: 'cover' },
  programMasthead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  programRunningTitle: { marginTop: 5, fontSize: 8.5, color: '#526982', textAlign: 'right' },
  programHeader: { flexDirection: 'row', alignItems: 'flex-start', borderBottomWidth: .7, borderBottomColor: '#456985', paddingBottom: 14, marginBottom: 17, gap: 18 },
  programName: { flex: 1 },
  programCode: { color: '#85581A', fontSize: 9.3, marginBottom: 12 },
  programTitle: { fontSize: 25, fontWeight: 700, color: '#092649', marginBottom: 6, letterSpacing: -.35 },
  programDescriptor: { color: '#245984', marginBottom: 8 },
  programFacts: { width: 141, borderLeftWidth: .6, borderLeftColor: '#CAD8E6', paddingLeft: 11 },
  programFact: { marginBottom: 6 },
  programFactLabel: { fontSize: 9, color: '#526982', fontWeight: 600, marginBottom: 3 },
  programColumns: { flexDirection: 'row' },
  programColumn: { width: '50%', paddingRight: 12 },
  programSide: { width: '50%', borderLeftWidth: .6, borderLeftColor: '#CAD8E6', paddingLeft: 12 },
  programGroup: { marginBottom: 8 },
  programGroupTitle: { color: '#092649', fontSize: 11.1, fontWeight: 700, marginBottom: 6 },
  programMatch: { marginTop: 12, borderTopWidth: .6, borderTopColor: '#CAD8E6', paddingTop: 10 },
  meta: { color: '#395579', fontSize: 10, marginTop: 5 },
  section: { marginBottom: 17 },
  action: { color: '#fff', backgroundColor: navy, borderRadius: 5, padding: 9, fontWeight: 700, textDecoration: 'none' },
});

function ProgramList({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return <View style={s.programGroup}>
    <Text style={s.programGroupTitle} minPresenceAhead={24}>{title}</Text>
    {items.map(text => <PDFListItem key={text} color="#85581A">{text}</PDFListItem>)}
  </View>;
}

function points(text: string) {
  return text.split(/\s*;\s*|(?<=[.!?])\s+(?=[\p{Lu}])/u).map(value => value.trim()).filter(Boolean);
}

export function SpinPDF({ report }: { report: SpinReport }) {
  const { advisory, company, summary, issuedAt } = report;
  const review = report.solutions.length === 0;
  const programs = [...report.solutions, ...(report.exploration ?? [])];
  const title = programs.length ? 'Rekomendasi Program' : 'Ringkasan Kebutuhan';
  const reviewCodes = new Set((report.exploration ?? []).map(item => item.code));
  const booking = diagnosticBookingUrl();
  const indicative = 'https://app.binahub.id/discovery/result?id=' + encodeURIComponent(report.reference) + '&view=indicative';
  const needs = [
    ['Konteks', summary.situation], ['Tantangan & Upaya', summary.problem],
    ['Dampak', summary.impact], ['Hasil yang Diharapkan', summary.outcome],
  ];
  const executiveSummary = report.executiveSummary || makeSpinExecutiveSummary(summary);

  return <Document title={title} author="BinaHub" creationDate={new Date(issuedAt)} modificationDate={new Date(issuedAt)}>
    <Page size="A4" style={s.page}>
      <PDFBrand />
      <Text style={s.title}>{title.replace(' ', '\n')}</Text>
      <Text style={{ fontSize: 18, color: navy, marginBottom: 9 }}>{company}</Text>
      <Text style={[s.meta, { marginBottom: 30 }]}>{slideDate(issuedAt)}</Text>
      <Image {...{ alt: '' }} src={art} style={s.coverImage} />
      <PDFFooter label="BinaHub | binahub.id" />
    </Page>
    <Page size="A4" style={s.page}>
      <View fixed><PDFBrand /></View>
      <View style={s.summary} wrap={false}>
        <Text style={s.heading}>Ringkasan Eksekutif</Text>
        <Text>{executiveSummary || 'Kebutuhan dan sasaran pengembangan akan dibahas bersama konsultan.'}</Text>
      </View>
      <Text style={s.heading} minPresenceAhead={65}>Detail Kebutuhan</Text>
      <View style={s.tableHeader} wrap={false} minPresenceAhead={28}>
        <Image {...{ alt: '' }} src={art} style={s.headerImage} />
        <Text style={s.label}>Aspek</Text>
        <Text style={[s.cell, { fontWeight: 700 }]}>Rincian Temuan & Kondisi Organisasi</Text>
      </View>
      {needs.map(([label, text]) => {
        const entries = points(text);
        return <React.Fragment key={label}>{(entries.length ? entries : ['Belum disampaikan.']).map((entry, index) =>
          <View key={index} style={s.row} wrap={false}>
            <Text style={[s.label, { backgroundColor: '#ECF3FD' }]}>{index === 0 ? label : ''}</Text>
            <View style={s.cell}><PDFListItem>{entry}</PDFListItem></View>
          </View>)}</React.Fragment>;
      })}
      <PDFFooter label="BinaHub | Rekomendasi Program | binahub.id" />
    </Page>
    {programs.map(program => {
      const context = program.consultationFocus ? [program.consultationFocus]
        : [...new Set(program.evidence.map(item => item.need))];
      const objectives = program.objectives ?? [...new Set(program.evidence.map(item => item.objective))];
      return <Page key={program.code} size="A4" style={[s.page, { fontSize: 9.8 }]}>
        <Image fixed src={catalogPaper} style={s.programPaper} />
        <View fixed style={s.programMasthead}>
          <PDFBrand />
          <Text style={s.programRunningTitle}>Opsi Pengembangan · Rekomendasi Program</Text>
        </View>
        <View style={s.programHeader} wrap={false}>
          <View style={s.programName}>
            <Text style={s.programCode}>{[program.serviceBrand, program.code, program.specialProgram ? 'Special Program' : null, reviewCodes.has(program.code) ? 'Untuk konsultasi' : null].filter(Boolean).join(' / ')}</Text>
            <Text style={s.programTitle}>{program.name}</Text>
            {program.descriptor && <Text style={s.programDescriptor}>{program.descriptor}</Text>}
            {program.audience && <Text>Sasaran peserta · {program.audience}</Text>}
          </View>
          {(program.duration || program.capacity || program.format) && <View style={s.programFacts}>
            {([
              ['Durasi', program.duration], ['Kapasitas', program.capacity], ['Format', program.format],
            ] as const).map(([label, detail]) => detail && <View key={label} style={s.programFact}>
              <Text style={s.programFactLabel}>{label}</Text>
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
          </View>
        </View>
        {!!context.length && <View style={s.programMatch}>
          <ProgramList title="Kaitan dengan Kebutuhan Anda" items={context} />
        </View>}
        <PDFFooter label="BinaHub | Rekomendasi Program | binahub.id" />
      </Page>;
    })}
    <Page size="A4" style={s.page}>
      <PDFBrand />
      <Text style={s.heading}>Konsultasikan dengan tim kami</Text>
      {review && <Text style={s.section}>{advisory?.description ?? 'Kecocokan program dapat dibahas berdasarkan kebutuhan Anda.'}</Text>}
      {!!report.confirmations.length && <View style={s.section}>
        <Text style={s.subheading} minPresenceAhead={25}>Hal yang Perlu Dibahas</Text>
        {[...new Set([...(advisory?.reasons ?? []), ...report.confirmations])].map(text => <PDFListItem key={text}>{text}</PDFListItem>)}
      </View>}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 8, marginBottom: 18 }} wrap={false}>
        {!!programs.length && <Link style={s.action} src={indicative}>Preliminary Proposal</Link>}
        <Link style={s.action} src={booking}>Janji Temu</Link>
      </View>
      <Text style={pdfStyles.note}>{report.disclaimer}</Text>
      <Image {...{ alt: '' }} src={art} style={[s.coverImage, { height: 215, marginTop: 32 }]} />
      <PDFFooter label="BinaHub | Rekomendasi Program | binahub.id" />
    </Page>
  </Document>;
}

export async function renderSpinPDF(input: unknown) {
  return renderToBuffer(<SpinPDF report={readSpinReport(input)} />);
}
