import React from 'react';
import { Document, Image, Link, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { PDFBrand } from './pdf-brand';
import { getArt, slideDate } from './pdf-slide';
import { proposalFont } from './proposal-cover';

type Row = [string, string, string];
type ProgramDesign = { need: string; program: string; activities: string[]; outcomes: string[] };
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
  designNeed: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: '#E4EDF7',
    borderRadius: 5, paddingHorizontal: 12, paddingVertical: 5 },
  designNeedLabel: { width: 90, color: '#365F85', fontWeight: 700, fontSize: 11 },
  designContinuation: { position: 'absolute', top: 136, right: margin, color: '#365F85', fontSize: 12, fontWeight: 700, textAlign: 'right' },
  designReference: { color: '#526E8A', fontSize: 10.75, fontWeight: 600 },
  designNeedText: { flex: 1, color: navy, fontWeight: 600, fontSize: 12.25 },
  designRow: { borderBottomWidth: .65, borderBottomColor: line, paddingTop: 5, paddingBottom: 3 },
  designProgram: { color: navy, fontWeight: 700, fontSize: 15, marginLeft: 12, marginBottom: 2 },
  designColumns: { flexDirection: 'row' },
  designColumn: { flex: 1, paddingHorizontal: 12, paddingTop: 3, paddingBottom: 2 },
  designColumnLabel: { color: navy, fontWeight: 700, fontSize: 10.75, marginBottom: 2 },
  designPoint: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 1.5 },
  designMarker: { width: 10, flexShrink: 0, color: '#496681', fontSize: 12.25 },
  designPointText: { flex: 1, fontSize: 12.25 },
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

function Section({ data, title, table, program, sharedNeed, children }: {
  data: DeliveryData; title: string; table?: { labels: Row; widths: number[] }; program?: string;
  sharedNeed?: boolean; children: React.ReactNode;
}) {
  const headerName = data.company.length > 115 ? data.company.slice(0, 112) + '…' : data.company;
  return <Page size={[960, 540]} style={[s.page, table ? { paddingTop: 169 } : program ? { paddingTop: 164 } : {}]}>
    <View fixed style={s.header}><PDFBrand /><Text style={s.headerName}>{headerName}</Text></View>
    <Text fixed style={s.heading}>{title}</Text>
    {program && <Text fixed style={{ position: 'absolute', top: 134, left: margin, color: '#365F85',
      fontSize: 16, fontWeight: 600 }}>{program}</Text>}
    {sharedNeed && <Text fixed style={s.designContinuation} render={({ subPageNumber }) =>
      subPageNumber > 1 ? 'Lanjutan untuk kebutuhan klien yang sama' : ''} />}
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

function ProgramPoints({ label, items, result = false }: { label: string; items: string[]; result?: boolean }) {
  return <View style={result ? [s.designColumn, s.matrixOutcome] : s.designColumn}>
    <Text style={s.designColumnLabel} minPresenceAhead={16}>{label}</Text>
    {items.length ? items.map((item, index) => <View key={index} style={s.designPoint} wrap={false}>
      <Text style={s.designMarker}>•</Text>
      <Text style={s.designPointText}>{item}</Text>
    </View>) : <Text style={s.matrixText}>{pending}</Text>}
  </View>;
}

function groupProgramDesign(rows: ProgramDesign[]) {
  const groups = new Map<string, ProgramDesign[]>();
  for (const row of rows) {
    const need = row.need.trim().replace(/\s+/g, ' ');
    const related = groups.get(need) ?? [];
    related.push(row);
    groups.set(need, related);
  }
  return Array.from(groups);
}

function ProgramDesignRows({ groups }: { groups: ReturnType<typeof groupProgramDesign> }) {
  const showReferences = groups.length > 1 && groups.some(([, related]) => related.length > 1);
  return <>{groups.map(([need, related], groupIndex) => related.map((row, index) => {
    const reference = showReferences ? 'Kebutuhan ' + (groupIndex + 1) : null;
    const continuation = reference ? '  ·  Lanjutan ' + reference.toLowerCase() : '';
    const longestColumn = Math.max(...[row.activities, row.outcomes]
      .map(items => items.reduce((lines, item) => lines + Math.max(1, Math.ceil(item.length / 48)), 0)));
    return <View key={need + '-' + index} wrap={longestColumn > 13 || (index === 0 && need.length > 280)}>
      {index === 0 && <View style={s.designNeed} wrap={false} minPresenceAhead={45}>
        <Text style={s.designNeedLabel}>{reference ?? 'Kebutuhan klien'}</Text>
        <Text style={s.designNeedText}>{need}</Text>
      </View>}
      <View style={s.designRow}>
        <Text style={s.designProgram} minPresenceAhead={42}>
          {row.program}{index > 0 && continuation && <Text style={s.designReference}>{continuation}</Text>}
        </Text>
        <View style={s.designColumns}>
          <ProgramPoints label="Aktivitas program" items={row.activities} />
          <ProgramPoints label="Hasil yang dituju" items={row.outcomes} result />
        </View>
      </View>
    </View>;
  }))}</>;
}

const measurementTable = { labels: ['Indikator', 'Cara ukur', 'Waktu tinjau usulan'] as [string, string, string], widths: [224, 377, 229] };

export function buildDeliverySlides(data: DeliveryData) {
  const title = 'Penawaran Pelaksanaan';
  const program = data.programs.length === 1 ? data.programs[0] : `${data.programs.length} program pengembangan`;
  const designGroups = groupProgramDesign(data.design);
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

    <Section data={data} title="Desain Program" program={program} sharedNeed={designGroups.length === 1}>
      <ProgramDesignRows groups={designGroups} />
    </Section>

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
