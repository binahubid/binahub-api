import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Image as PDFImage, StyleSheet, Text, View } from '@react-pdf/renderer';
import { pdfStyles } from './pdf-brand';
import { proposalFont } from './proposal-cover';

const artwork = {
  data: readFileSync(path.join(process.cwd(), 'public/brand/report-section-folds.jpg')),
  format: 'jpg' as const,
};

export const reportPage = { ...pdfStyles.page, fontFamily: proposalFont };

const styles = StyleSheet.create({
  banner: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: '#0A2348',
    borderRadius: 5,
    padding: '13 16',
    marginBottom: 14,
  },
  artwork: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', objectFit: 'cover' },
  text: { maxWidth: '72%' },
  title: { color: '#FFFFFF', fontSize: 16, fontWeight: 700 },
  detail: { color: '#E7EEF9', fontSize: 9.5, marginTop: 4 },
});

export function ReportArtwork() {
  return <PDFImage src={artwork} style={styles.artwork} />;
}

export function ReportBanner({ title, detail }: { title: string; detail?: string }) {
  return (
    <View style={styles.banner} wrap={false}>
      <ReportArtwork />
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        {detail && <Text style={styles.detail}>{detail}</Text>}
      </View>
    </View>
  );
}
