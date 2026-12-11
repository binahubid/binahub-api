import React from 'react';
import { readFileSync } from 'node:fs';
import { Image, Link, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { PDFBrand, pdfStyles } from './pdf-brand';
import { proposalFont } from './proposal-cover';

export const slideStyles = StyleSheet.create({
  page: { ...pdfStyles.page, paddingHorizontal: 56, paddingTop: 31, paddingBottom: 53, fontFamily: proposalFont, fontSize: 14, backgroundColor: '#f4f8fd' },
  heading: { color: '#0c2040', fontSize: 38, fontWeight: 700, marginBottom: 18 },
  label: { color: '#174675', fontSize: 16, fontWeight: 700, marginBottom: 7 },
  paragraph: { marginBottom: 8 },
  row: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  column: { flex: 1 },
  card: { padding: 15, borderRadius: 7, backgroundColor: '#e2edf8', marginBottom: 10 },
  total: { fontSize: 35, fontWeight: 700, marginTop: 6, color: '#fff' },
  rule: { paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#c6d8eb' },
  note: { color: '#344e6d', fontSize: 11, marginTop: 8 },
  coverTitle: { fontSize: 57, fontWeight: 700, color: '#142f58' },
  button: { alignSelf: 'flex-start', padding: 12, borderRadius: 6, backgroundColor: '#f1d599', color: '#102542', textDecoration: 'none', fontWeight: 700, marginTop: 9 },
});

const artFiles = {
  recommendation: 'r01-gradient-art.jpg',
  indicative: 'solution.jpg',
  consultation: 'i05-consultation-faceless.png',
  delivery: 'p01-architectural-art.jpg',
  deliveryCover: 'delivery-proposal-cover.jpg',
  summary: 'p02-decision-art.jpg',
  design: 'p03-program-art.jpg',
  schedule: 'p04-timeline-art.jpg',
  measurement: 'p05-chart-art.jpg',
  investment: 'p06-total-art.jpg',
  darkLogo: 'proposal-binahub-wordmark-on-dark.png',
} as const;

type Art = keyof typeof artFiles;
const assets = new Map<Art, { data: Buffer; format: 'png' | 'jpg' }>();

export function getArt(key: Art) {
  const cached = assets.get(key);
  if (cached) return cached;
  const file = artFiles[key];
  const format = file.endsWith('.png') ? 'png' as const : 'jpg' as const;
  const image = { data: readFileSync('public/brand/slide-pdfs/' + file), format };
  assets.set(key, image);
  return image;
}

const backgrounds = {
  recommendation: { width: 960, height: 540, left: 0, top: 0 },
  indicative: { width: 960, height: 540, left: 0, top: 0 },
  delivery: { width: 960, height: 540, left: 0, top: 0 },
  consultation: { width: 345, height: 345, right: 45, top: 112 },
} as const;

export function Slide({ title, background, cover, dark, children }: {
  title?: string;
  background?: keyof typeof backgrounds;
  cover?: boolean;
  dark?: boolean;
  children: React.ReactNode;
}) {
  // Repeat the logo and footer when real client content needs a continuation page.
  const ink = dark ? '#eef5ff' : '#174675';
  return <Page size={[960, 540]} style={[slideStyles.page, dark ? { backgroundColor: '#102542', color: ink } : {}]}>
    {background && <Image src={getArt(background)} style={{ position: 'absolute', objectFit: 'cover', ...backgrounds[background], opacity: dark ? 0.31 : 1 }} fixed />}
    <View fixed style={cover && background === 'delivery' ? { alignItems: 'center' } : {}}>
      {dark
        ? <Image src={getArt('darkLogo')} style={{ width: 128, height: 40, objectFit: 'contain', marginBottom: 12 }}/>
        : <PDFBrand />}
      {title && <Text style={[slideStyles.heading, dark ? { color: '#fff' } : {}]}>{title}</Text>}
    </View>
    {children}
    <View style={pdfStyles.footer} fixed>
      <Link src="https://binahub.id/" style={{ ...pdfStyles.footerLabel, color: ink, textDecoration: 'none' }}>binahub.id</Link>
      <Text style={{ ...pdfStyles.footerPage, color: ink }} render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`}/>
    </View>
  </Page>;
}

export function SlideArtCard({ art, children }: { art: 'summary' | 'design' | 'schedule' | 'measurement' | 'investment'; children: React.ReactNode }) {
  return <View style={[slideStyles.card, { backgroundColor: '#102542', color: '#eef5ff', overflow: 'hidden' }]}>
    <Image src={getArt(art)} style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.30 }}/>
    {children}
  </View>;
}

export function SlideItems({ items }: { items: string[] }) {
  return <View>{items.filter(Boolean).map((text, index) => <Text key={index} style={slideStyles.paragraph}>• {text}</Text>)}</View>;
}

export const slideDate = (issuedAt: string, locale = 'id-ID') =>
  new Date(issuedAt).toLocaleDateString(locale, { dateStyle: 'long', timeZone: 'Asia/Jakarta' });

export function slideBookingUrl(value?: string | null) {
  return value && /^https:\/\/(app\.)?cal\.com\//.test(value) ? value : null;
}
