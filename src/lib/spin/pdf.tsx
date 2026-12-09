import React from 'react';
import { Document, Link, Text, View, renderToBuffer } from '@react-pdf/renderer';
import { Slide, SlideItems, slideBookingUrl, slideDate, slideStyles as s } from '../pdf-slide';
import { type SpinReport, SpinReportSchema } from './report';

const needsColors = [
  { backgroundColor: '#244a76', color: '#fff' },
  { backgroundColor: '#37648c', color: '#fff' },
  { backgroundColor: '#b5cfe8', color: '#0c2040' },
  { backgroundColor: '#dceaf9', color: '#0c2040' },
];

export function SpinPDF({ report }: { report: SpinReport }) {
  const { advisory, company, summary, issuedAt } = report;
  const review = report.solutions.length === 0;
  const programs = review ? report.exploration ?? [] : report.solutions;
  const booking = slideBookingUrl(report.bookingUrl);
  const needs = [
    ['Konteks', summary.situation], ['Tantangan', summary.problem],
    ['Dampak', summary.impact], ['Hasil', summary.outcome],
  ];

  return <Document title="Rekomendasi Program" author="BinaHub" creationDate={new Date(issuedAt)} modificationDate={new Date(issuedAt)}>
    <Slide background="recommendation" cover>
      <Text style={[s.coverTitle, { width: 475, marginTop: 57 }]}>{'Rekomendasi\nProgram'}</Text>
      <View style={{ width: 400, marginTop: 60, borderTopWidth: 1, borderTopColor: '#7894b7', paddingTop: 12 }}>
        <Text style={s.label}>{company}</Text>
        <Text>{slideDate(issuedAt)}</Text>
      </View>
    </Slide>
    <Slide title="Ringkasan kebutuhan">
      <Text style={[s.note, { marginTop: 0, marginBottom: 9 }]}>Berdasarkan jawaban formulir Rekomendasi Program.</Text><View style={[s.row, { gap: 0, alignItems: 'stretch' }]}>
        {needs.map(([label, value], index) => <View key={label} style={[s.card, s.column, needsColors[index], { borderRadius: 0, paddingVertical: 20 }]}>
          <Text style={[s.label, { color: needsColors[index].color }]}>{label}</Text>
          <Text>{value}</Text>
        </View>)}
      </View>
    </Slide>
    {programs.flatMap(program => [
      <Slide key={program.code} title={review ? 'Opsi program untuk konsultasi' : 'Program yang disarankan'}>
        <View style={s.row}>
          <View style={[s.card, { width: 290, backgroundColor: '#142f58', color: '#fff', padding: 21 }]}>
            <Text style={{ fontWeight: 700, fontSize: 27, marginBottom: 14 }}>{program.name}</Text>
            {!!program.competencies?.length && <>
              <Text style={{ fontWeight: 600, color: '#cbdcf3', marginBottom: 6 }}>Kompetensi inti</Text>
              <Text>{program.competencies.join(' · ')}</Text>
            </>}
          </View>
          <View style={s.column}>
            <View style={s.row} minPresenceAhead={25}>
              <Text style={[s.label, { width: '39%' }]}>Kebutuhan</Text>
              <Text style={[s.label, s.column]}>Fokus pembelajaran</Text>
            </View>
            {program.evidence.map(({ need, objective }, index) => <View key={index} style={[s.row, s.rule]}>
              <Text style={{ width: '39%', fontWeight: 600 }}>{need}</Text>
              <Text style={s.column}>{objective}</Text>
            </View>)}
          </View>
        </View>
      </Slide>,
      <Slide key={program.code + '-outputs'} title="Keluaran program">
        {programs.length > 1 && <Text style={s.label}>{program.name}</Text>}
        {program.outputs.length > 0
          ? program.outputs.map((output, index) => <Text key={index} style={s.card}>{output}</Text>)
          : <Text>Keluaran dibahas saat konsultasi.</Text>}
      </Slide>,
    ])}
    <Slide title={review ? 'Mari perjelas kebutuhan Anda' : 'Konsultasi bersama BinaHub'} background="recommendation" dark>
      <View style={{ width: 550 }}>
        {review && <Text style={s.paragraph}>{advisory?.description ?? 'Kecocokan program masih perlu dibahas berdasarkan kebutuhan Anda.'}</Text>}
        {advisory?.status === 'temporarily_unavailable' && <Text style={s.paragraph}>Pencocokan program belum dapat diselesaikan saat laporan dibuat.</Text>}
        {review && <SlideItems items={advisory?.reasons ?? []} />}
        {!!report.confirmations.length && <>
          <Text style={[s.label, { color: '#fff' }]} minPresenceAhead={25}>Hal yang perlu dikonfirmasi</Text>
          <SlideItems items={report.confirmations} />
        </>}
        <Link style={s.button} src={booking ?? 'mailto:admin@binahub.id'}>
          {booking ? 'Jadwalkan Konsultasi Online' : 'Hubungi BinaHub'}
        </Link>
        <Text style={[s.note, { color: '#e4edfa' }]}>{report.disclaimer}</Text>
      </View>
    </Slide>
  </Document>;
}

export async function renderSpinPDF(input: unknown) {
  return renderToBuffer(<SpinPDF report={SpinReportSchema.parse(input)}/>);
}
