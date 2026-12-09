import React from 'react';
import { Document, Text, View } from '@react-pdf/renderer';
import { Slide, SlideArtCard, SlideItems, slideDate, slideStyles as s } from './pdf-slide';

type DeliveryData = {
  company: string;
  contact: string;
  consultant?: string;
  issuedAt: string;
  reference: string;
  status?: string;
  context: string;
  summary: string;
  program: string;
  solutions: { name: string; focus: string[]; capacity: string; components?: string[]; outputs?: string[] }[];
  objectives: string[];
  outputs: string[];
  logistics: string[];
  scope: string[];
  nextStep?: string;
  costs: { name: string; detail: string; amount: string }[];
  total?: string;
  terms: string[];

};

export function buildDeliverySlides(data: DeliveryData) {
  const title = 'Penawaran Pelaksanaan';
  const pending = 'Dikonfirmasi bersama.';
  const { company, contact, consultant, status, nextStep, total } = data;
  return <Document title={`${title} - ${company}`} author="BinaHub" subject={data.reference} creationDate={new Date(data.issuedAt)} modificationDate={new Date(data.issuedAt)}>
    <Slide cover background="delivery">
      <View style={{ alignItems: 'center', marginTop: 75 }}>
        <Text style={[s.coverTitle, { textAlign: 'center', fontSize: 51 }]}>{title}</Text>
        <View style={[s.card, { backgroundColor: '#f9f7f2', marginTop: 30, alignItems: 'center', width: '70%' }]}>
          <Text style={s.label}>{company}</Text>
          {[contact, consultant, data.reference, slideDate(data.issuedAt, 'id-ID'), status].filter(Boolean).map((value, index) => <Text key={index}>{value}</Text>)}
        </View>
      </View>
    </Slide>
    <Slide title={'Ringkasan Eksekutif'}>
      <View style={s.row}>
        <View style={s.column}>
          <Text style={s.label}>{'Kebutuhan klien'}</Text>
          <Text style={s.paragraph}>{data.context || pending}</Text>
          {data.summary !== data.context && <Text style={s.paragraph}>{data.summary}</Text>}
        </View>
        <View style={[s.column, s.card]}>
          <Text style={s.label}>{'Usulan BinaHub'}</Text>
          <Text style={s.paragraph}>{data.program}</Text>
          <SlideItems items={data.logistics.slice(0, 2)} />
        </View>
      </View>
      {nextStep && <SlideArtCard art="summary"><Text>{nextStep}</Text></SlideArtCard>}
    </Slide>
    <Slide title={'Desain Program dan Keluaran'}>
      <SlideArtCard art="design"><Text style={{ fontSize: 23, fontWeight: 700 }}>{data.program}</Text></SlideArtCard>
      <View style={s.row}>
        <View style={s.column}>
          <Text style={s.label}>{'Fokus pembelajaran'}</Text>
          {data.solutions.map(({ name, focus }, index) => <View key={index} style={s.rule}>
            <Text style={s.label}>{name}</Text><SlideItems items={focus} />
          </View>)}
          {data.solutions.length === 0 && <Text>{pending}</Text>}
        </View>
        <View style={[s.column, s.card]}>
          <Text style={s.label}>{'Keluaran yang disiapkan'}</Text>
          {data.outputs.length ? <SlideItems items={data.outputs} /> : <Text>{pending}</Text>}
        </View>
      </View>
    </Slide>
    <Slide title={'Jadwal dan Ruang Lingkup'}>
      <View style={s.row}>
        <View style={s.column}>
          <SlideArtCard art="schedule">
            <Text style={[s.label, { color: '#fff' }]}>{'Rencana pelaksanaan'}</Text>
            {data.logistics.length ? <SlideItems items={data.logistics} /> : <Text>{pending}</Text>}
          </SlideArtCard>
        </View>
        <View style={[s.column, s.card]}>
          <Text style={s.label}>{'Ruang lingkup'}</Text>
          {data.scope.length ? <SlideItems items={data.scope} /> : <Text>{pending}</Text>}
        </View>
      </View>
    </Slide>
    <Slide title={'Pengukuran Keberhasilan'}>
      <SlideArtCard art="measurement">
        <Text style={[s.label, { color: '#fff' }]}>{'Tujuan pembelajaran'}</Text>
        {data.objectives.length ? <SlideItems items={data.objectives} /> : <Text>{pending}</Text>}
      </SlideArtCard>
      <View style={s.row}>
        {['Kondisi awal', 'Target dan waktu peninjauan'].map(label => <View key={label} style={[s.column, s.card]}>
          <Text style={s.label}>{label}</Text><Text>{pending}</Text>
        </View>)}
      </View>
    </Slide>
    <Slide title={'Investasi dan Ketentuan'}>
      <View style={s.row}>
        <View style={s.column}>
          {data.costs.map(({ name, detail, amount }, index) => <View key={index} style={[s.row, s.rule]} wrap={false}>
            <View style={s.column}><Text style={{ fontWeight: 600 }}>{name}</Text><Text style={s.note}>{detail}</Text></View>
            <Text style={{ minWidth: 125, textAlign: 'right' }}>{amount}</Text>
          </View>)}
          {data.costs.length === 0 && <Text>{pending}</Text>}
        </View>
        <View style={{ width: 345 }}>
          <SlideArtCard art="investment">
            <Text>{'Total investasi'}</Text>
            <Text style={total ? s.total : { marginTop: 8 }}>{total ?? pending}</Text>
          </SlideArtCard>
          <Text style={s.label}>{'Ketentuan'}</Text>
          <SlideItems items={data.terms} />
        </View>
      </View>
    </Slide>
    {data.solutions.some(solution => solution.capacity) && <Slide title={'Lampiran Rincian Program'}>
      {data.solutions.map(({ name, capacity, components, outputs }, index) => <View key={index} style={s.card}>
        <Text style={s.label}>{name}</Text><Text>{capacity || pending}</Text><SlideItems items={[...(components ?? []), ...(outputs ?? [])]} />
      </View>)}
    </Slide>}
  </Document>;
}
