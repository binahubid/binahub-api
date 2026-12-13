import React from 'react';
import { Document, Image, Link, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { PDFBrand } from './pdf-brand';
import { getArt, slideDate } from './pdf-slide';
import { proposalFont } from './proposal-cover';

type Row = [string, string, string];
type DesignTopic = { need: string; activities: string[]; outcomes: string[] };
type ProgramDesign = { program: string; topics: DesignTopic[] };
type DeliveryData = {
  company: string;
  contact: string;
  consultant: string;
  issuedAt: string;
  reference: string;
  programs: string[];
  executive: string;
  outcome: string;
  design: ProgramDesign[];
  measurement: Row[];
  baseline: string;
  successTarget: string;
  duration: string;
  participants: string;
  format: string;
  location: string;
  schedule?: string;
  scope: string;
  scopeSummary?: string;
  components: string[];
  costs: { name: string; detail: string; amount: string }[];
  total?: string;
  nextStep: string;
};

const navy = '#122F53';
const body = '#2C4158';
const muted = '#506479';
const gold = '#8B6125';
const line = '#D2DEEB';
const paper = '#F7FAFD';
const wash = '#E8EFF7';
const margin = 65;
const pending = 'Belum disepakati';
const s = StyleSheet.create({
  page: { backgroundColor: paper, fontFamily: proposalFont, color: body, fontSize: 14, paddingHorizontal: margin, paddingTop: 148, paddingBottom: 44 },
  cover: { backgroundColor: '#F8F6F1', paddingTop: 33, height: 540 },
  header: { position: 'absolute', top: 32, left: margin, right: margin, height: 50, borderBottomWidth: .7, borderBottomColor: line, flexDirection: 'row', justifyContent: 'space-between' },
  headerName: { maxWidth: 410, marginTop: 4, color: muted, fontSize: 10, textAlign: 'right' },
  heading: { position: 'absolute', left: margin, right: margin, top: 87, fontSize: 37, fontWeight: 700, color: navy },
  footer: { position: 'absolute', bottom: 16, left: margin, right: margin, borderTopWidth: .7, borderTopColor: line, paddingTop: 8, flexDirection: 'row', justifyContent: 'space-between', fontSize: 9, color: muted },
  coverTitle: { color: navy, fontSize: 64, fontWeight: 700 },
  coverPrograms: { color: '#365F85', fontSize: 23, fontWeight: 600, marginTop: 9, maxWidth: 500 },
  coverDetails: { position: 'absolute', left: margin, top: 343, flexDirection: 'row', gap: 30, width: 485, borderTopWidth: .7, borderTopColor: line, paddingTop: 15 },
  coverName: { fontWeight: 700, color: navy, fontSize: 17, marginTop: 6, marginBottom: 3 },
  coverMeta: { fontSize: 10, color: muted, textAlign: 'right' },
  layout: { flexDirection: 'row', alignItems: 'flex-start', gap: 27 },
  main: { flex: 1 },
  side: { width: 302 },
  group: { marginBottom: 13 },
  rule: { borderBottomWidth: .7, borderBottomColor: line, paddingBottom: 13, marginBottom: 13 },
  label: { color: gold, fontSize: 11.5, fontWeight: 700, marginBottom: 6 },
  body: { fontSize: 15 },
  subhead: { color: navy, fontSize: 20, fontWeight: 700, marginBottom: 8 },
  artCard: { position: 'relative', overflow: 'hidden', backgroundColor: '#112844', borderRadius: 7, padding: 18, color: 'white' },
  art: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: .42 },
  artLabel: { color: '#F1CF93', fontSize: 11, fontWeight: 600, marginBottom: 6 },
  artRule: { borderBottomWidth: .6, borderBottomColor: '#6D829B', marginTop: 12, marginBottom: 10 },
  strip: { backgroundColor: wash, paddingVertical: 10, paddingHorizontal: 13, borderRadius: 5, marginTop: 14 },
  stripTitle: { color: navy, fontWeight: 700, marginBottom: 4, fontSize: 11.5 },
  stripText: { fontSize: 11.5 },
  statRow: { flexDirection: 'row', gap: 16 },
  stat: { flex: 1 },
  statValue: { color: 'white', fontSize: 29, fontWeight: 700 },
  small: { fontSize: 11.5 },
  matrixHeader: { flexDirection: 'row', backgroundColor: '#142E4D', color: 'white', borderRadius: 5, alignItems: 'center', height: 30, position: 'absolute', left: margin, right: margin, top: 138 },
  matrixRow: { flexDirection: 'row', borderBottomWidth: .65, borderBottomColor: line },
  matrixCell: { paddingHorizontal: 13, paddingVertical: 9, fontSize: 12.25 },
  matrixText: { fontSize: 12.25 },
  matrixStrong: { fontSize: 12.25, fontWeight: 700, color: navy },
  matrixOutcome: { backgroundColor: '#EDF3F9' },
  designPage: { minHeight: 540, maxHeight: 540, paddingTop: 92 },
  designTitle: { color: navy, fontWeight: 700, fontSize: 36, marginBottom: 12 },
  designSection: { color: '#365F85', fontWeight: 700, fontSize: 12, marginBottom: 3 },
  designNeed: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: '#E4EDF7',
    borderRadius: 5, paddingHorizontal: 12, paddingVertical: 6 },
  designNeedLabel: { width: 102, flexShrink: 0, color: '#365F85', fontWeight: 700, fontSize: 12 },
  designNeedText: { flex: 1, color: navy, fontWeight: 600 },
  designContinuation: { color: '#365F85', fontWeight: 700, fontSize: 12 },
  designTopic: { marginBottom: 5 },
  designColumns: { flexDirection: 'row', gap: 16 },
  designColumn: { paddingHorizontal: 12, paddingTop: 7, paddingBottom: 4 },
  designColumnLabel: { color: navy, fontWeight: 700, fontSize: 13, marginBottom: 5 },
  designPoint: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 2 },
  designMarker: { width: 13, flexShrink: 0, color: '#496681' },
  designPointText: { flex: 1 },
  measurementNote: { flex: 1, paddingVertical: 11, paddingHorizontal: 13, borderRadius: 5, borderWidth: .6 },
  baselineNote: { backgroundColor: '#F7EDDE', borderColor: '#E7D7BD' },
  baselineTitle: { color: '#714E20' },
  targetNote: { backgroundColor: '#E0EDF9', borderColor: '#C7DDF1' },
  targetTitle: { color: '#174777' },
  statusLabel: { color: navy, fontSize: 11, fontWeight: 700 },
  costHeader: { flexDirection: 'row', backgroundColor: wash, borderRadius: 5, padding: 9, justifyContent: 'space-between' },
  cost: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 9, paddingHorizontal: 9, borderBottomWidth: .7, borderBottomColor: line },
  costName: { fontWeight: 600, color: navy, fontSize: 13.5 },
  costDetail: { color: muted, fontSize: 10.5, marginTop: 3 },
  amount: { textAlign: 'right', color: navy, fontSize: 13.5, fontWeight: 600, width: 149, flexShrink: 0 },
});

function Footer() {
  return <View fixed style={s.footer}>
    <Link src="https://binahub.id/" style={{ color: muted, textDecoration: 'none' }}>binahub.id</Link>
    <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
  </View>;
}

function SlideHeader({ company }: { company: string }) {
  const headerName = company.length > 115 ? company.slice(0, 112) + '…' : company;
  return <View fixed style={s.header}><PDFBrand /><Text style={s.headerName}>{headerName}</Text></View>;
}

function Section({ data, title, table, children }: {
  data: DeliveryData; title: string; table?: { labels: Row; widths: number[] }; children: React.ReactNode;
}) {
  return <Page size={[960, 540]} style={[s.page, table ? { paddingTop: 169 } : {}]}>
    <SlideHeader company={data.company} />
    <Text fixed style={s.heading}>{title}</Text>
    {table && <View fixed style={[s.matrixHeader, { overflow: 'hidden' }]}>
      <Image {...{ alt: '' }} src={getArt('measurement')} style={s.art} />
      {table.labels.map((label,index) => <Text key={label} style={{ width: table.widths[index],
        paddingHorizontal: 12, fontSize: 12, fontWeight: 700 }}>{label}</Text>)}
    </View>}
    {children}
    <Footer />
  </Page>;
}

function Art({ art, children }: { art: 'summary' | 'schedule' | 'investment'; children: React.ReactNode }) {
  return <View style={s.artCard} wrap={false}><Image {...{ alt: '' }} src={getArt(art)} style={s.art} />{children}</View>;
}

function MeasurementNote({ title, value, target = false }: { title: string; value: string; target?: boolean }) {
  return <View style={[s.measurementNote, target ? s.targetNote : s.baselineNote]}>
    <Text style={[s.stripTitle, target ? s.targetTitle : s.baselineTitle]}>{title}</Text>
    <Text style={value ? s.stripText : [s.stripText, { color: gold }]}>{value.replace(/\s+/g, ' ').trim() || pending}</Text>
  </View>;
}

function Strip({ title, text }: { title: string; text: string }) {
  return <View style={s.strip}><Text style={s.stripTitle} minPresenceAhead={15}>{title}</Text><Text style={s.stripText}>{text}</Text></View>;
}

function MeasurementRows({ rows, widths }: { rows: Row[]; widths: number[] }) {
  return <>{rows.map((row, index) =>
    <View key={index} style={[s.matrixRow, { backgroundColor: index % 2 ? '#F0F5FA' : '#fff' }]}
      wrap={row.some(text => text.length > 650 || text.split('\n').length > 11)}>
      {row.map((text, column) => <View key={column} style={[
        s.matrixCell, { width: widths[column], borderLeftWidth: column ? .55 : 0, borderLeftColor: line },
        column === 2 ? s.matrixOutcome : {},
      ]}>
        <Text style={column === 0 ? s.matrixStrong : s.matrixText}>{text}</Text>
      </View>)}
    </View>
  )}</>;
}

function ProgramPoints({ label, items, width, result = false }: { label?: string; items: string[]; width: number; result?: boolean }) {
  return <View style={[s.designColumn, { width }, result ? s.matrixOutcome : {}]}>
    {label && <Text style={s.designColumnLabel}>{label}</Text>}
    {items.length ? items.map((item, index) => <View key={index} style={s.designPoint} wrap={false}>
      <Text style={s.designMarker}>•</Text>
      <Text style={s.designPointText}>{item}</Text>
    </View>) : <Text>{pending}</Text>}
  </View>;
}

function referenceDesignNeeds(design: ProgramDesign[]) {
  const needKey = (need: string) => need.trim().replace(/\s+/g, ' ');
  const needs = design.flatMap(program => program.topics.map(topic => needKey(topic.need)));
  const distinct = new Set(needs);
  const useNumbers = distinct.size > 1 && distinct.size < needs.length;
  const seen = new Map<string, number>();
  return design.map(program => ({
    ...program,
    topics: program.topics.map(topic => {
      const key = needKey(topic.need);
      const previous = seen.get(key);
      if (previous) return { ...topic, need: '', label: useNumbers
        ? 'Lanjutan kebutuhan ' + previous : 'Lanjutan untuk kebutuhan klien yang sama' };
      const number = seen.size + 1;
      seen.set(key, number);
      return { ...topic, label: useNumbers ? 'Kebutuhan ' + number : 'Kebutuhan klien' };
    }),
  }));
}

type ReferencedProgram = ReturnType<typeof referenceDesignNeeds>[number];

function estimatedLines(text: string, width: number, size: number) {
  // Reserve extra width for wide glyphs and keep word boundaries in the sizing estimate.
  const capacity = Math.floor(width / (size * .52));
  let lines = 1;
  let used = 0;
  for (const word of text.trim().split(/\s+/)) {
    const length = [...word].length;
    if (used && used + length + 1 > capacity) {
      lines++;
      used = 0;
    }
    lines += Math.max(0, Math.ceil(length / capacity) - 1);
    used = used ? used + length + 1 : length % capacity || Math.min(length, capacity);
  }
  return lines;
}

function programLayout(program: ReferencedProgram) {
  const titleSize = program.program.length > 43 ? 29 : 36;
  const width = 960 - 2 * margin;
  const titleHeight = estimatedLines(program.program, width, titleSize) * titleSize * 1.27;
  const columns = width - 16;
  const options = [407, 465, 349, 500, 314, 530, 284];
  const heights = (size: number, leftWidth: number) => program.topics.reduce((height, topic, index) => {
    const needHeight = Math.max(16, topic.need ? estimatedLines(topic.need, width - 138, size) * size * 1.27 : 16);
    const listHeight = (list: string[], width: number) => list.length
      ? list.reduce((sum, item) => sum + estimatedLines(item, width - 37, size) * size * 1.27 + 2, 0)
      : size * 1.27;
    return height + needHeight + 28 + (index === 0 ? 22 : 0)
      + Math.max(listHeight(topic.activities, leftWidth), listHeight(topic.outcomes, columns - leftWidth));
  }, 122 + titleHeight);

  for (const fontSize of [18, 17, 16, 15, 14, 13, 12]) {
    const leftWidth = options.find(width => heights(fontSize, width) <= 493);
    if (leftWidth) return { fontSize, titleSize, leftWidth, rightWidth: columns - leftWidth };
  }
  // Older snapshots can contain more text than current catalog descriptions.
  const leftWidth = options.reduce((best, next) => heights(12, next) < heights(12, best) ? next : best);
  let fontSize = 12;
  while (heights(fontSize, leftWidth) > 493 && fontSize > 2) fontSize *= .9;
  return { fontSize, titleSize, leftWidth, rightWidth: columns - leftWidth };
}

function ProgramDesignPage({ company, program }: { company: string; program: ReferencedProgram }) {
  const { fontSize, titleSize, leftWidth, rightWidth } = programLayout(program);
  return <Page size={[960, 540]} wrap={false} style={[s.page, s.designPage, { fontSize }]}>
    <SlideHeader company={company} />
    <Text style={s.designSection}>Desain Program</Text>
    <Text style={[s.designTitle, { fontSize: titleSize }]}>{program.program}</Text>
    {program.topics.map((topic, index) => <View key={index} style={s.designTopic}>
      <View style={s.designNeed}>
        {topic.need ? <>
          <Text style={s.designNeedLabel}>{topic.label}</Text>
          <Text style={s.designNeedText}>{topic.need}</Text>
        </> : <Text style={s.designContinuation}>{topic.label}</Text>}
      </View>
      <View style={s.designColumns}>
        <ProgramPoints label={index === 0 ? 'Aktivitas program' : undefined} items={topic.activities} width={leftWidth} />
        <ProgramPoints label={index === 0 ? 'Hasil yang dituju' : undefined} items={topic.outcomes} width={rightWidth} result />
      </View>
    </View>)}
    <Footer />
  </Page>;
}

const measurementTable = { labels: ['Indikator', 'Cara ukur', 'Waktu tinjau usulan'] as [string, string, string], widths: [224, 377, 229] };

export function buildDeliverySlides(data: DeliveryData) {
  const title = 'Penawaran Pelaksanaan';
  const program = data.programs.length === 1 ? data.programs[0] : `${data.programs.length} program pengembangan`;
  const designPages = referenceDesignNeeds(data.design);
  const range = /^(\d{1,2})\s*[-–]\s*(\d{1,2})\s+\p{L}+(?:\s+\d{4})?$/u.exec(data.schedule?.trim() || '');
  const start = Number(range?.[1]), end = Number(range?.[2]);
  const dates = start >= 1 && end <= 31 && end > start && end - start < 8
    ? Array.from({ length: end - start + 1 }, (_, index) => start + index) : [];
  const costs = Array.from({ length: Math.max(1, Math.ceil(data.costs.length / 4)) },
    (_, i) => data.costs.slice(i * 4, i * 4 + 4));
  return <Document title={`${title} - ${data.company}`} author="BinaHub" subject={data.reference}
    creationDate={new Date(data.issuedAt)} modificationDate={new Date(data.issuedAt)}>
    <Page size={[960, 540]} style={[s.page, s.cover]}>
      <Image {...{ alt: '' }} fixed src={getArt('deliveryCover')} style={{ position: 'absolute', width: 960, height: 540, top: 0, left: 0 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <PDFBrand /><View><Text style={s.coverMeta}>{data.reference}</Text>
          <Text style={[s.coverMeta, { marginTop: 5 }]}>{slideDate(data.issuedAt)}</Text></View>
      </View>
      <View style={{ marginTop: 48 }}>
        <Text style={s.coverTitle}>Penawaran</Text>
        <Text style={[s.coverTitle, { marginTop: -8 }]}>Pelaksanaan</Text>
        {program && <Text style={s.coverPrograms}>{program}</Text>}
      </View>
      <View fixed wrap={false} style={s.coverDetails}>
        <View style={{ width: 255 }}><Text style={s.label}>Disiapkan untuk</Text>
          <Text style={[s.coverName, data.company.length > 70 ? { fontSize: 13.5 } : {}]}>{data.company}</Text>
          {data.contact !== data.company && <Text style={s.small}>{data.contact}</Text>}</View>
        {data.consultant && <View style={{ flex: 1 }}><Text style={s.label}>Disiapkan oleh</Text>
          <Text style={[s.coverName, data.consultant.length > 65 ? { fontSize: 13.5 } : {}]}>{data.consultant}</Text><Text style={s.small}>Konsultan BinaHub</Text></View>}
      </View>
      <Footer />
    </Page>

    <Section data={data} title="Ringkasan Eksekutif">
      <View style={s.layout}>
        <View style={s.main}>
          <View style={s.rule}><Text style={s.subhead} minPresenceAhead={23}>Kebutuhan pengembangan</Text><Text style={s.body}>{data.executive}</Text></View>
          <Text style={s.label} minPresenceAhead={19}>Hasil yang dituju</Text><Text style={s.body}>{data.outcome}</Text>
        </View>
        <View style={s.side}><Art art="summary">
          <Text style={s.artLabel}>Usulan BinaHub</Text>
          <Text style={{ fontSize: 23, fontWeight: 700 }}>{program}</Text>
          <View style={s.artRule} />
          <View style={s.statRow}>
            <View style={s.stat}><Text style={s.statValue}>{data.participants}</Text><Text style={s.small}>peserta</Text></View>
            <View style={s.stat}><Text style={s.statValue}>{data.duration}</Text>
              {data.programs.length > 1 && <Text style={s.small}>per program</Text>}</View>
          </View>
          <View style={s.artRule} />
          <View style={s.statRow}><View style={s.stat}><Text style={s.artLabel}>Lokasi</Text>
            <Text style={s.small}>{data.location.length > 70 ? 'Lihat ruang lingkup' : data.location || pending}</Text></View>
            <View style={s.stat}><Text style={s.artLabel}>Format</Text><Text style={s.small}>{data.format || pending}</Text></View></View>
        </Art></View>
      </View>
    </Section>

    {designPages.map((item, index) => <ProgramDesignPage key={index} company={data.company} program={item} />)}

    <Section data={data} title="Ruang Lingkup dan Jadwal">
      <View style={s.layout}>
        <View style={s.main}>
          <Text style={s.label} minPresenceAhead={21}>Cakupan pelaksanaan</Text>
          <Text style={s.subhead}>{program}</Text>
          {data.scopeSummary && <Text style={[s.body, { marginBottom: 12 }]}>{data.scopeSummary}</Text>}
          <View style={{ ...s.statRow, ...s.rule, marginTop: 4 }} wrap={false}>
            {([['Peserta', data.participants + ' peserta'], ['Lokasi', data.location], ['Format', data.format]] as const).map(([label,value]) =>
              <View key={label} style={s.stat}><Text style={s.label}>{label}</Text><Text style={s.small}>{value || pending}</Text></View>
            )}
          </View>
          {!!data.components.length && <View style={s.group}>
            <Text style={s.label} minPresenceAhead={17}>Komponen dalam penawaran</Text>
            {data.components.map((component,index) => <Text key={index} style={[s.small, { marginBottom: 3 }]}>• {component}</Text>)}
          </View>}
        </View>
        <View style={s.side}><Art art="schedule">
          <Text style={s.artLabel}>Durasi program</Text>
          <Text style={s.statValue}>{data.duration}</Text>
          {data.programs.length > 1 && <Text style={s.small}>per program</Text>}
          <View style={s.artRule} />
          <Text style={s.artLabel}>Rentang tanggal usulan</Text>
          <Text style={{ fontSize: 19, fontWeight: 700 }}>{data.schedule || pending}</Text>
          {!!dates.length && <View style={{ flexDirection: 'row', gap: 5, marginTop: 10 }}>
            {dates.map(day => <Text key={day} style={{ flex: 1, textAlign: 'center', paddingVertical: 4, fontSize: 10,
              backgroundColor: '#274563', borderRadius: 4 }}>{day}</Text>)}
          </View>}
          {data.schedule && <Text style={[s.small, { marginTop: 8 }]}>{dates.length
            ? 'Hari pelaksanaan akan dipilih dalam rentang tanggal ini.' : 'Tanggal pelaksanaan dipastikan bersama klien.'}</Text>}
        </Art></View>
      </View>
      <View style={[s.strip, { marginTop: 10, paddingVertical: 7 }]}>
        {data.scope && <>
          <Text style={s.stripTitle} minPresenceAhead={16}>Rincian ruang lingkup</Text>
          <Text style={[s.stripText, { marginBottom: 5 }]}>{data.scope}</Text>
        </>}
        <Text style={s.stripText}><Text style={{ fontWeight: 700, color: navy }}>Perlu disepakati. </Text>
          Tanggal pasti, tempat kegiatan, dan rincian format pelaksanaan.</Text>
      </View>
    </Section>

    <Section data={data} title="Pengukuran Keberhasilan" table={measurementTable}>
      <MeasurementRows rows={data.measurement} widths={measurementTable.widths} />
      <View style={{ ...s.statRow, marginTop: 13 }} wrap={false}>
        <MeasurementNote title="Kondisi awal" value={data.baseline} />
        <MeasurementNote title="Target keberhasilan" value={data.successTarget} target />
      </View>
    </Section>

    {costs.map((batch, page) => <Section key={page} data={data}
      title={page ? 'Rincian Investasi (lanjutan)' : 'Investasi dan Langkah Berikutnya'}>
      <View style={s.layout}>
        <View style={s.main}>
          <View style={s.costHeader} wrap={false}><Text style={s.statusLabel}>Komponen penawaran</Text><Text style={s.statusLabel}>Nilai</Text></View>
          {batch.map((cost,index) => <View key={index} style={s.cost} wrap={false}>
            <View style={{ width: '66%', flexShrink: 1 }}><Text style={s.costName}>{cost.name}</Text>
              {cost.detail && <Text style={s.costDetail}>{cost.detail}</Text>}</View><Text style={s.amount}>{cost.amount}</Text>
          </View>)}
        </View>
        {(page === 0 || page === costs.length - 1) && <View style={s.side}>
          {page === 0 && <Art art="investment"><Text style={s.artLabel}>Total investasi</Text>
            <Text style={{ fontSize: data.total && data.total.length > 16 ? 28 : 35, fontWeight: 700, paddingVertical: 10 }}>{data.total || pending}</Text>
          </Art>}
          {page === costs.length - 1 && <Strip title="Langkah berikutnya" text={data.nextStep} />}
        </View>}
      </View>
    </Section>)}
  </Document>;
}
