import React from 'react';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { Font, Image as PDFImage, StyleSheet, Text, View } from '@react-pdf/renderer';

// Shared with the approved PETA print identity. Assets are embedded, never fetched.
export const pdfColors = { navy: '#0b2c6b', ink: '#24364b', muted: '#405779', ice: '#eef3fa', rule: '#dce4ef', gold: '#a66a12' };
export const pdfFont = 'BinaHubInter';
const logo = { data: readFileSync(path.join(process.cwd(), 'public/brand/binahub-wordmark-tagline.png')), format: 'png' as const };
Font.register({ family: pdfFont, fonts: [
  { src: path.join(process.cwd(), 'public/fonts/Inter-Regular.ttf'), fontWeight: 400 },
  { src: path.join(process.cwd(), 'public/fonts/Inter-SemiBold.ttf'), fontWeight: 600 },
  { src: path.join(process.cwd(), 'public/fonts/Inter-Bold.ttf'), fontWeight: 700 },
] });
Font.registerHyphenationCallback(word => [word]);

// Do not set lineHeight: the installed React PDF engine compounds it on re-layout.
export const pdfStyles = StyleSheet.create({
  page: { paddingTop: 38, paddingBottom: 58, paddingHorizontal: 42, fontFamily: pdfFont, fontSize: 10.5, color: pdfColors.ink, backgroundColor: '#ffffff' },
  brand: { width: 116, height: 33, objectFit: 'contain', marginBottom: 16 },
  header: { paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: pdfColors.rule, marginBottom: 16 },
  title: { fontSize: 22, fontWeight: 600, color: pdfColors.navy, letterSpacing: -.35, marginBottom: 10 },
  meta: { fontSize: 9, color: pdfColors.muted, marginBottom: 4 },
  h: { fontSize: 14, fontWeight: 600, color: pdfColors.navy, marginBottom: 10 },
  sub: { fontSize: 11, fontWeight: 600, color: pdfColors.navy, marginBottom: 6 },
  note: { fontSize: 8.5, color: pdfColors.muted },
  footer: { position: 'absolute', bottom: 22, left: 42, right: 42, height: 22, borderTopWidth: .6, borderTopColor: pdfColors.rule, paddingTop: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  listRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 5 },
  listMarker: { width: 19, flexShrink: 0, paddingRight: 4, fontWeight: 600, color: pdfColors.gold },
  listText: { flex: 1 },
  footerLabel: { fontSize: 8, color: pdfColors.muted, flex: 1, paddingRight: 16 },
  footerPage: { width: 74, height: 12, fontSize: 8, color: pdfColors.muted, textAlign: 'right' },
});
export const pdfOverviewStyles = StyleSheet.create({
  path: { flexDirection: 'row', marginBottom: 17 },
  cell: { width: '33.333%', backgroundColor: '#f1f5fb', padding: 12, borderRightWidth: 1, borderRightColor: '#ffffff' },
  cellAccent: { backgroundColor: '#e5eefc' },
  label: { fontFamily: pdfFont, fontWeight: 600, fontSize: 9.5, color: pdfColors.navy, marginBottom: 6 },
  row: { flexDirection: 'row', gap: 18 },
  main: { width: '61%' },
  aside: { width: '35%', backgroundColor: '#f1f5fb', padding: 12, borderRadius: 7 },
});
export function PDFListItem({ index, children, color }: {
  index: number; children: React.ReactNode; color?: string;
}) {
  return <View style={pdfStyles.listRow} wrap={false}>
    <Text style={color ? [pdfStyles.listMarker, { color }] : pdfStyles.listMarker}>{String(index + 1).padStart(2, "0")}</Text>
    <Text style={pdfStyles.listText}>{children}</Text>
  </View>;
}
export function PDFBrand() { return <PDFImage src={logo} style={pdfStyles.brand} />; }
export function PDFHeader({ title, meta }: { title: string; meta?: string }) {
  return <View fixed><PDFBrand /><View style={pdfStyles.header}><Text style={pdfStyles.title}>{title}</Text>{meta && <Text style={pdfStyles.meta}>{meta}</Text>}</View></View>;
}
export function PDFFooter({ label = 'BinaHub | Rahasia' }: { label?: string }) {
  return <View fixed style={pdfStyles.footer}><Text style={pdfStyles.footerLabel}>{label}</Text><Text style={pdfStyles.footerPage} render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} /></View>;
}
