import React from 'react';
import { readFileSync } from 'node:fs';
import { Document, Image, Link, Page, StyleSheet, Text, View, renderToBuffer } from '@react-pdf/renderer';
import { PDFBrand, PDFFooter, PDFListItem, pdfStyles } from '../pdf-brand';
import { proposalFont } from '../proposal-cover';
import { diagnosticBookingUrl } from '../diagnostic-booking';
import { slideDate } from '../pdf-slide';
import { makeSpinExecutiveSummary, readSpinReport, type SpinReport } from './report';

const navy = '#0B2C6B';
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
  programHeader: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#8CA8CD', paddingBottom: 18, marginBottom: 18, gap: 20 },
  programName: { flex: 1 },
  programFacts: { width: 126, borderLeftWidth: .5, borderLeftColor: '#C9D8EB', paddingLeft: 13 },
  programColumns: { flexDirection: 'row', marginBottom: 18 },
  programColumn: { flex: 1, paddingRight: 16 },
  programSide: { flex: 1, borderLeftWidth: .5, borderLeftColor: '#C9D8EB', paddingLeft: 16 },
  meta: { color: '#395579', fontSize: 10, marginTop: 5 },
  section: { marginBottom: 17 },
  action: { color: '#fff', backgroundColor: navy, borderRadius: 5, padding: 9, fontWeight: 700, textDecoration: 'none' },
});

function points(text: string) {
  return text.split(/\s*;\s*|(?<=[.!?])\s+(?=[\p{Lu}])/u).map(value => value.trim()).filter(Boolean);
}

export function SpinPDF({ report }: { report: SpinReport }) {
  const { advisory, company, summary, issuedAt } = report;
  const review = report.solutions.length === 0;
  const programs = [...report.solutions, ...(report.exploration ?? [])];
  const reviewCodes = new Set((report.exploration ?? []).map(item => item.code));
  const booking = diagnosticBookingUrl();
  const indicative = 'https://app.binahub.id/discovery/result?id=' + encodeURIComponent(report.reference) + '&view=indicative';
  const needs = [
    ['Konteks', summary.situation], ['Tantangan & Upaya', summary.problem],
    ['Dampak', summary.impact], ['Hasil yang Diharapkan', summary.outcome],
  ];
  const executiveSummary = report.executiveSummary || makeSpinExecutiveSummary(summary);

  return <Document title="Rekomendasi Program" author="BinaHub" creationDate={new Date(issuedAt)} modificationDate={new Date(issuedAt)}>
    <Page size="A4" style={s.page}>
      <PDFBrand />
      <Text style={s.title}>{'Rekomendasi\nProgram'}</Text>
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
    {programs.map(program => <Page key={program.code} size="A4" style={s.page}>
      <View fixed><PDFBrand /></View>
      <Text style={[s.meta, { marginBottom: 10 }]}>{reviewCodes.has(program.code) ? 'Opsi Program untuk Konsultasi' : 'Program yang Direkomendasikan'}</Text>
      <View style={s.programHeader} wrap={false}>
        <View style={s.programName}>
          <Text style={[s.meta, { marginBottom: 7 }]}>{[program.serviceBrand, program.code].filter(Boolean).join(' / ')}</Text>
          <Text style={[s.heading, { fontSize: 26 }]}>{program.name}</Text>
          {program.descriptor && <Text>{program.descriptor}</Text>}
          {program.audience && <Text style={s.meta}>{program.audience}</Text>}
        </View>
        <View style={s.programFacts}>
          {program.duration && <><Text style={s.subheading}>Durasi</Text><Text style={{ marginBottom: 10 }}>{program.duration}</Text></>}
          {program.capacity && <><Text style={s.subheading}>Kapasitas</Text><Text>{program.capacity}</Text></>}
        </View>
      </View>
      <View style={s.programColumns}>
        <View style={s.programColumn}>
          <Text style={s.subheading} minPresenceAhead={25}>Sasaran/Tujuan yang Diharapkan</Text>
          {(program.objectives ?? [...new Set(program.evidence.map(e => e.objective))]).map(text => <PDFListItem key={text}>{text}</PDFListItem>)}
        </View>
        <View style={s.programSide}>
          {!!program.components.length && <View style={s.section}>
            <Text style={s.subheading} minPresenceAhead={25}>Materi dan Aktivitas</Text>
            {program.components.map(text => <PDFListItem key={text}>{text}</PDFListItem>)}
          </View>}
          {([
            ['Kompetensi Inti', program.coreCompetencies ?? program.competencies],
            ['Kompetensi Pendukung', program.supportingCompetencies],
          ] as const).map(([title, items]) => !!items?.length && <View key={title} style={s.section}>
            <Text style={s.subheading} minPresenceAhead={25}>{title}</Text>
            {items.map(text => <PDFListItem key={text}>{text}</PDFListItem>)}
          </View>)}
        </View>
      </View>
      {program.consultationFocus && <View style={s.section} wrap={false}>
        <Text style={s.subheading}>Tantangan yang Anda Pilih</Text>
        <Text>{program.consultationFocus}</Text>
      </View>}
      {!!program.evidence.length && <View style={s.section}>
        <Text style={s.subheading} minPresenceAhead={25}>Kebutuhan yang Terkait</Text>
        {[...new Set(program.evidence.map(item => item.need))].map(text => <PDFListItem key={text}>{text}</PDFListItem>)}
      </View>}
      <PDFFooter label="BinaHub | Rekomendasi Program | binahub.id" />
    </Page>)}
    <Page size="A4" style={s.page}>
      <PDFBrand />
      <Text style={s.heading}>Konsultasikan dengan tim kami</Text>
      {review && <Text style={s.section}>{advisory?.description ?? 'Kecocokan program dapat dibahas berdasarkan kebutuhan Anda.'}</Text>}
      {!!report.developmentOptions?.length && <View style={s.section} wrap={false}>
        <Text style={s.subheading}>Opsi Pengembangan</Text>
        {report.developmentOptions.map(option => <View key={option.title} style={{ marginBottom: 9 }}>
          <Text style={{ fontWeight: 700, marginBottom: 3 }}>{option.title}</Text>
          <Text>{option.description}</Text>
        </View>)}
      </View>}
      {!!report.confirmations.length && <View style={s.section}>
        <Text style={s.subheading} minPresenceAhead={25}>Hal yang Perlu Dibahas</Text>
        {[...new Set([...(advisory?.reasons ?? []), ...report.confirmations])].map(text => <PDFListItem key={text}>{text}</PDFListItem>)}
      </View>}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 8, marginBottom: 18 }} wrap={false}>
        <Link style={s.action} src={indicative}>Preliminary Proposal</Link>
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
