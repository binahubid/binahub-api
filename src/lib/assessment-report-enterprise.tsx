import React from 'react';
import { readFileSync } from 'node:fs';
import { Circle, Document, Image, Line, Link, Page, Polygon, StyleSheet, Svg, Text, View } from '@react-pdf/renderer';
import type { Locale } from '@/i18n/config';
import type { AssessmentResult } from './pdf-service';
import { DIMENSIONS, type AssessmentData } from './validations';
import { PDFBrand, PDFFooter, PDFListItem } from './pdf-brand';
import { EditorialCover, proposalFont } from './proposal-cover';
import { diagnosticBookingUrl } from './diagnostic-booking';
import { ReportBanner } from './report-pdf';
import { assessmentReportCopy } from './assessment-report-copy';
import { getDevelopmentLevel, MATURITY_LEVELS } from './assessment-development-level';

const NAVY = '#0A285F';
const INK = '#152033';
const GOLD = '#C9952E';
const SLATE = '#58657A';
const MUTED = '#4B5F7B';
const LINE_COLOR = '#D8DEE8';
const PAPER = '#FFFFFF';
const WASH = '#F3F5F8';

const AREA_LEGEND: Record<Locale, Record<(typeof DIMENSIONS)[number], string>> = {
  id: {
    Insights: 'Mengenali kekuatan dan kebutuhan pengembangan.',
    Lab: 'Mengasah keterampilan lewat latihan dan simulasi.',
    Coach: 'Mendampingi individu lewat percakapan pengembangan.',
    Play: 'Membangun kerja sama lewat pengalaman tim.',
    Academy: 'Mengembangkan kemampuan lewat program terstruktur.',
    Works: 'Menerapkan rencana pengembangan dalam proses dan cara kerja.',
    Impact: 'Mengukur kemajuan dan dampak pengembangan.',
  },
  en: {
    Insights: 'Identify strengths and development needs.',
    Lab: 'Build skills through practice and simulation.',
    Coach: 'Support individuals through development conversations.',
    Play: 'Build collaboration through team experiences.',
    Academy: 'Build capabilities through structured programs.',
    Works: 'Put changes into practice in daily work.',
    Impact: 'Measure development progress and outcomes.',
  },
};

function copyFor(locale: Locale) {
  return locale === 'en'
    ? {
        title: 'Organizational Development Level',
        cover: ['Diagnostic Report', 'Development Level', 'in the Organization'] as const,
        titleAccent: 'Executive Review',
        confidential: 'CONFIDENTIAL',
        overall: 'Overall index',
        maturity: 'Level',
        team: 'Scale',
        scope: 'Diagnostic scope',
        dimensions: '7 areas / 49 criteria',
        executiveProfile: 'EXECUTIVE PROFILE',
        maturityModel: 'Organizational Development Level',
        nextStage: 'NEXT LEVEL',
        gap: 'POINT GAP',
        strongest: 'STRONGEST SIGNAL',
        priority: 'DEVELOPMENT OPPORTUNITY',
        diagnosticMap: 'Diagnostic Intelligence Map',
        diagnosticMapSub: 'Distribution, balance, and cross-area reading',
        scoreDistribution: 'SCORE DISTRIBUTION',
        portfolio: 'AREA PORTFOLIO',
        crossReading: 'CROSS-AREA READING',
        risk: '12-18 MONTH RISK OUTLOOK',
        strategicPriorities: 'Strategic Priorities',
        strategicPrioritiesSub: 'Key findings and development focus',
        executiveSummary: 'EXECUTIVE SUMMARY',
        priorityActions: 'PRIORITY ACTIONS',
        strategicDirection: 'STRATEGIC DIRECTION',
        supportingInitiatives: 'SUPPORTING INITIATIVES',
        implementation: '90-DAY IMPLEMENTATION CADENCE',
        nextStep: 'RECOMMENDED NEXT STEP',
        nextStepText: 'Review these findings with the BinaHub team and convert the selected priorities into a governed implementation plan, with clear owners, decision rights, and measurable outcomes.',
        phases: [
          { period: 'DAY 0-30', title: 'Align', text: 'Confirm priorities, owners, success measures, and the first process to improve.' },
          { period: 'DAY 31-60', title: 'Pilot', text: 'Test the operating rhythm in a controlled scope and document decisions and evidence.' },
          { period: 'DAY 61-90', title: 'Review and scale', text: 'Evaluate adoption and business impact, then standardize the practices that work.' },
        ],
        footer: 'BinaHub | Executive Review | Confidential',
      }
    : {
        title: 'Level Pengembangan SDM dalam Organisasi',
        cover: ['Laporan Diagnostik', 'Level Pengembangan', 'SDM dalam Organisasi'] as const,
        titleAccent: 'Tinjauan Eksekutif',
        confidential: 'RAHASIA',
        overall: 'Indeks keseluruhan',
        maturity: 'Level',
        team: 'Skala',
        scope: 'Cakupan diagnostik',
        dimensions: '7 area / 49 kriteria',
        executiveProfile: 'PROFIL EKSEKUTIF',
        maturityModel: 'Level Pengembangan SDM dalam Organisasi',
        nextStage: 'LEVEL BERIKUTNYA',
        gap: 'SELISIH POIN',
        strongest: 'AREA TERKUAT',
        priority: 'AREA PELUANG PENGEMBANGAN',
        diagnosticMap: 'Peta Hasil Diagnosis',
        diagnosticMapSub: 'Perbandingan skor dan hubungan antararea',
        scoreDistribution: 'DISTRIBUSI SKOR',
        portfolio: 'PORTOFOLIO AREA',
        crossReading: 'HUBUNGAN ANTARAREA',
        risk: 'PROYEKSI RISIKO 12-18 BULAN',
        strategicPriorities: 'Prioritas Strategis',
        strategicPrioritiesSub: 'Temuan Utama dan Fokus Pengembangan',
        executiveSummary: 'RINGKASAN EKSEKUTIF',
        priorityActions: 'TINDAKAN PRIORITAS',
        strategicDirection: 'ARAH STRATEGIS',
        supportingInitiatives: 'INISIATIF PENDUKUNG',
        implementation: 'RENCANA KERJA 90 HARI',
        nextStep: 'LANGKAH YANG DIREKOMENDASIKAN',
        nextStepText: 'Bahas temuan ini bersama tim BinaHub. Pilih prioritas, tentukan penanggung jawab dan pengambil keputusan, lalu sepakati ukuran keberhasilannya.',
        phases: [
          { period: 'HARI 0-30', title: 'Selaraskan', text: 'Pilih prioritas, tunjuk penanggung jawab, dan sepakati cara mengukur hasil.' },
          { period: 'HARI 31-60', title: 'Uji terbatas', text: 'Uji cara kerja baru di satu tim. Catat keputusan dan hasilnya.' },
          { period: 'HARI 61-90', title: 'Tinjau dan perluas', text: 'Tinjau apakah cara kerja baru diterapkan dan apa hasilnya. Terapkan praktik yang berhasil ke tim lain.' },
        ],
        footer: 'BinaHub | Tinjauan Eksekutif | Dokumen Rahasia',
      };
}

function cleanText(text = '') {
  return text
    .normalize('NFC')
    .replace(/([a-zà-ÿ])([A-Z])/g, '$1 $2')
    .replace(/([.!?])(?=[A-ZÀ-Ý])/g, '$1 ')
    .replace(/\s+/g, ' ')
    .trim();
}

function percentageCopy(value: string) {
  const text = value.replace(/\(\s*([^()]*\d\s*%[^()]*?)\s*\)/g, '$1');
  return text.split(/(\d+(?:[.,]\d+)?\s*%)/g).map((part, index) =>
    index % 2 === 0 ? part : <Text key={index} style={{ fontWeight: 700 }}>{part.replace(/\s+%/, '%')}</Text>,
  );
}

const styles = StyleSheet.create({
  page: { backgroundColor: PAPER, color: INK, fontFamily: proposalFont, paddingBottom: 58 },
  summaryHeader: { padding: '38 42 0 42' },
  summaryBody: { padding: '0 42' },
  metricRail: { flexDirection: 'row', borderWidth: 0.7, borderColor: LINE_COLOR, borderRadius: 5, overflow: 'hidden', backgroundColor: WASH },
  metricScore: { width: '24%', paddingVertical: 10, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: NAVY },
  metricDetails: { flex: 1, flexDirection: 'row', alignItems: 'stretch', paddingVertical: 17, paddingHorizontal: 4 },
  metricCell: { flex: 1, flexBasis: 0, paddingHorizontal: 12, borderRightWidth: 0.6, borderRightColor: LINE_COLOR },
  metricScope: { flex: 1.22, borderRightWidth: 0 },
  metricLabel: { fontSize: 8.5, color: MUTED, fontWeight: 600 },
  metricScoreLabel: { color: '#E5ECFA' },
  metricValueLarge: { marginTop: 1, fontSize: 29, color: PAPER, fontWeight: 700 },
  metricValue: { marginTop: 5, fontSize: 11, color: INK, fontWeight: 600 },
  sectionKicker: { fontSize: 8.5, color: GOLD, fontWeight: 700, letterSpacing: 1.4 },
  sectionHeading: { marginTop: 5, fontSize: 17, color: NAVY, fontWeight: 600 },
  profileGrid: { marginTop: 26, flexDirection: 'row', gap: 28 },
  profileLead: { width: '34%' },
  profileBody: { flex: 1 },
  profileArchetype: { marginTop: 8, fontSize: 17, color: INK, fontWeight: 600 },
  bodyText: { fontSize: 10.5, color: SLATE },
  maturityBlock: { marginTop: 25, borderTopWidth: 0.7, borderBottomWidth: 0.7, borderColor: LINE_COLOR, paddingVertical: 14 },
  maturityTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  maturityTitle: { marginTop: 5, fontSize: 13, color: NAVY, fontWeight: 600 },
  maturityMeta: { fontSize: 8.5, color: SLATE, textAlign: 'right' },
  maturityTrack: { marginTop: 13, flexDirection: 'row' },
  maturityStep: { flex: 1, height: 29, justifyContent: 'center', alignItems: 'center', backgroundColor: WASH, borderRightWidth: 2, borderRightColor: PAPER },
  maturityStepActive: { backgroundColor: NAVY },
  maturityStepText: { fontSize: 8.5, color: SLATE, fontWeight: 700 },
  maturityStepTextActive: { color: '#FFFFFF' },
  signalGrid: { marginTop: 25, flexDirection: 'row', gap: 28 },
  signal: { flex: 1, borderTopWidth: 0.7, borderTopColor: LINE_COLOR, paddingTop: 11 },
  signalIndex: { fontSize: 8.5, color: GOLD, fontWeight: 700, letterSpacing: 1 },
  signalTitle: { marginTop: 6, fontSize: 13, color: NAVY, fontWeight: 600 },
  signalText: { marginTop: 5, fontSize: 8.5, color: SLATE },
  header: { padding: '38 42 12 42', borderBottomWidth: .8, borderBottomColor: LINE_COLOR, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  headerLeft: { width: '88%' },
  headerTitle: { marginTop: 4, fontSize: 16, color: NAVY, fontWeight: 600 },
  headerSubtitle: { marginTop: 3, fontSize: 8.5, color: SLATE },
  headerSectionNo: { fontSize: 25, color: '#DCE2EA', fontWeight: 600 },
  content: { padding: '20 42 0 42' },
  sectionTitleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', borderBottomWidth: 1.1, borderBottomColor: NAVY, paddingBottom: 8 },
  sectionTitleText: { fontSize: 8, color: NAVY, fontWeight: 700, letterSpacing: 1.2 },
  sectionTitleNote: { fontSize: 8.5, color: MUTED },
  diagnosticGrid: { marginTop: 18, flexDirection: 'row' },
  radarColumn: { width: '48%', paddingRight: 14, borderRightWidth: 0.7, borderRightColor: LINE_COLOR },
  barsColumn: { flex: 1, paddingLeft: 16 },
  blockLabel: { fontSize: 8.5, color: MUTED, fontWeight: 700, letterSpacing: 1 },
  barRow: { marginTop: 7 },
  barDescription: { marginTop: 3, fontSize: 8, color: SLATE },
  barTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  barLabel: { fontSize: 8.5, color: INK, fontWeight: 500 },
  barValue: { fontSize: 8.5, color: NAVY, fontWeight: 700 },
  barTrack: { marginTop: 4, height: 3, backgroundColor: '#E9EDF2' },
  barFill: { height: 3, backgroundColor: NAVY },
  insightSection: { marginTop: 18 },
  insightRow: { flexDirection: 'row', borderTopWidth: 0.6, borderTopColor: LINE_COLOR, paddingVertical: 9 },
  insightNumber: { width: 42, fontSize: 18, color: GOLD, fontWeight: 300 },
  insightText: { flex: 1, fontSize: 10.5, color: SLATE },
  darkPanel: { marginTop: 16, backgroundColor: NAVY, padding: '15 18', borderRadius: 5 },
  darkPanelLabel: { fontSize: 8.5, color: GOLD, fontWeight: 700, letterSpacing: 1.1 },
  darkPanelText: { marginTop: 8, fontSize: 10.5, color: '#ffffff' },
  summaryGrid: { marginTop: 18, flexDirection: 'row', gap: 28 },
  summaryLead: { width: '28%' },
  summaryCopy: { flex: 1, fontSize: 10.5, color: SLATE },
  priorities: { marginTop: 24 },
  priorityRow: { flexDirection: 'row', borderTopWidth: 0.7, borderTopColor: LINE_COLOR, paddingVertical: 12 },
  priorityIndex: { width: 48, fontSize: 23, color: '#CCD3DE', fontWeight: 300 },
  priorityMain: { width: '36%', paddingRight: 18 },
  priorityService: { fontSize: 8.5, color: GOLD, fontWeight: 700, letterSpacing: 0.8 },
  priorityTitle: { marginTop: 4, fontSize: 10, color: NAVY, fontWeight: 600 },
  priorityDetail: { flex: 1 },
  priorityDiagnosis: { fontSize: 8.5, color: INK, fontWeight: 500 },
  priorityDescription: { marginTop: 5, fontSize: 8.5, color: SLATE },
  roadmapRows: { marginTop: 16 },
  timeline: { marginTop: 22, flexDirection: 'row', borderTopWidth: 0.8, borderBottomWidth: 0.8, borderColor: LINE_COLOR, paddingVertical: 14 },
  timelinePhase: { flex: 1, minHeight: 94, paddingHorizontal: 14, borderRightWidth: 0.6, borderRightColor: LINE_COLOR },
  timelineFirst: { paddingLeft: 0 },
  timelineLast: { paddingRight: 0, borderRightWidth: 0 },
  timelinePeriod: { fontSize: 8.5, color: GOLD, fontWeight: 700, letterSpacing: 0.8 },
  timelineTitle: { marginTop: 6, fontSize: 10.5, color: NAVY, fontWeight: 600 },
  timelineText: { marginTop: 7, fontSize: 8.5, color: SLATE },
  nextStepBlock: { marginTop: 24, backgroundColor: WASH, padding: '18 20', borderTopWidth: 1.2, borderBottomWidth: 1.2, borderColor: NAVY },
  nextStepLabel: { fontSize: 8.5, color: GOLD, fontWeight: 700, letterSpacing: 1.1 },
  nextStepText: { marginTop: 8, fontSize: 10.5, color: INK },
});

function Wordmark() {
  return <PDFBrand />;
}

function ReportHeader({ section, title, subtitle }: { section: string; title: string; subtitle: string }) {
  return (
    <View style={styles.header} fixed>
      <View style={styles.headerLeft}>
        <PDFBrand />
        <Text style={styles.headerTitle}>{title}</Text>
        <Text style={styles.headerSubtitle}>{subtitle}</Text>
      </View>
      <Text style={styles.headerSectionNo}>{section}</Text>
    </View>
  );
}

function PriorityRow({
  index,
  recommendation,
}: {
  index: number;
  recommendation: AssessmentResult['recommendations'][number];
}) {
  return (
    <View style={styles.priorityRow}>
      <Text style={styles.priorityIndex}>{String(index).padStart(2, '0')}</Text>
      <View style={styles.priorityMain}>
        <Text style={styles.priorityService}>{cleanText(recommendation.service).toUpperCase()}</Text>
        <Text style={styles.priorityTitle}>{cleanText(recommendation.title)}</Text>
      </View>
      <View style={styles.priorityDetail}>
        {recommendation.diagnosis ? <Text style={styles.priorityDiagnosis}>{percentageCopy(cleanText(recommendation.diagnosis))}</Text> : null}
        <Text style={styles.priorityDescription}>{percentageCopy(cleanText(recommendation.description))}</Text>
      </View>
    </View>
  );
}

export function EnterpriseAssessmentReport({
  formData,
  result,
  locale = 'id',
  issuedAt = new Date().toISOString(),
}: {
  formData: AssessmentData;
  result: AssessmentResult;
  locale?: Locale;
  issuedAt?: string;
}) {
  const copy = copyFor(locale);
  const scores = result.scores;
  const rankedDimensions = [...DIMENSIONS].sort((a, b) => (scores[b] || 0) - (scores[a] || 0));
  const strongest = rankedDimensions[0];
  const priority = rankedDimensions[rankedDimensions.length - 1];
  const areaColor = (area: typeof strongest) => scores[strongest] === scores[priority] ? NAVY
    : area === strongest ? '#167048' : area === priority ? '#A85A0B' : NAVY;
  const consultation = diagnosticBookingUrl();
  const levels = MATURITY_LEVELS;
  const maturity = getDevelopmentLevel(scores.overall);
  const nextMaturity = levels.find((level) => scores.overall < level.min) || null;
  const gap = nextMaturity ? Math.max(0, nextMaturity.min - scores.overall) : 0;
  const narrative = assessmentReportCopy(scores, locale);
  const { scoreInterpretation, crossDimensionalInsights: crossInsights, riskProjection, strategicKey } = narrative;
  const primaryRecommendations = narrative.recommendations.slice(0, 3);
  const secondaryRecommendations = narrative.recommendations.slice(3);
  const radarCenter = { x: 112, y: 93 };
  const radarRadius = 55;
  const radarAxes = DIMENSIONS.map((dimension, index) => {
    const angle = index * 2 * Math.PI / DIMENSIONS.length - Math.PI / 2;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    return {
      dimension,
      score: scores[dimension] || 0,
      point: (radius: number) => [radarCenter.x + radius * dx, radarCenter.y + radius * dy] as const,
      anchor: dx > 0.6 ? 'start' as const : dx < -0.6 ? 'end' as const : 'middle' as const,
    };
  });
  const radarPoints = radarAxes.map(axis => axis.point(radarRadius * axis.score / 100).join(',')).join(' ');

  return (
    <Document title={`${copy.cover.join(' ')} - ${formData.company}`} author="BinaHub" creationDate={new Date(issuedAt)}>
      <EditorialCover
        variant="diagnosis"
        title={copy.cover}
        client={cleanText(formData.company)}
        contact={cleanText(formData.name)}
        contactDetail={cleanText(formData.department)}
        issuedAt={issuedAt}
        locale={locale}
        description={copy.titleAccent}
        status={copy.confidential}
      />
      <Page size="A4" style={styles.page}>
        <View style={styles.summaryHeader} fixed>
          <Wordmark />
          <ReportBanner title={copy.titleAccent} detail={copy.title} />
        </View>

        <View style={styles.summaryBody}>
          <View style={styles.metricRail} wrap={false}>
            <View style={styles.metricScore}>
              <Text style={[styles.metricLabel, styles.metricScoreLabel]}>{copy.overall}</Text>
              <Text style={styles.metricValueLarge}>{scores.overall}</Text>
            </View>
            <View style={styles.metricDetails}>
              <View style={styles.metricCell}>
                <Text style={styles.metricLabel}>{copy.maturity}</Text>
                <Text style={styles.metricValue}>{maturity.label}</Text>
              </View>
              <View style={styles.metricCell}>
                <Text style={styles.metricLabel}>{copy.team}</Text>
                <Text style={styles.metricValue}>{formData.employees || '-'}</Text>
              </View>
              <View style={[styles.metricCell, styles.metricScope]}>
                <Text style={styles.metricLabel}>{copy.scope}</Text>
                <Text style={styles.metricValue}>{copy.dimensions}</Text>
              </View>
            </View>
          </View>

          <View style={styles.profileGrid}>
            <View style={styles.profileLead}>
              <Text style={styles.sectionKicker}>{copy.executiveProfile}</Text>
              <Text style={styles.profileArchetype}>{narrative.archetype}</Text>
            </View>
            <View style={styles.profileBody}>
              <Text style={styles.bodyText}>{percentageCopy(scoreInterpretation)}</Text>
            </View>
          </View>

          <View style={styles.maturityBlock}>
            <View style={styles.maturityTop}>
              <View>
                <Text style={styles.sectionKicker}>{copy.maturityModel}</Text>
                <Text style={styles.maturityTitle}>{maturity.label}</Text>
              </View>
              <Text style={styles.maturityMeta}>
                {nextMaturity ? `${copy.nextStage}: ${nextMaturity.label}\n${copy.gap}: +${gap}` : `${copy.nextStage}: -\n${copy.gap}: -`}
              </Text>
            </View>
            <View style={styles.maturityTrack}>
              {levels.map((level) => {
                const active = level.label === maturity.label;
                return (
                  <View key={level.label} style={[styles.maturityStep, active ? styles.maturityStepActive : {}]}>
                    <Text style={[styles.maturityStepText, active ? styles.maturityStepTextActive : {}]}>{level.label}</Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={styles.signalGrid}>
            <View style={styles.signal}>
              <Text style={styles.signalIndex}>{copy.strongest}</Text>
              <Text style={styles.signalTitle}>{strongest}</Text>
              <Text style={styles.signalText}>{percentageCopy((locale === 'en' ? 'Score ' : 'Skor ') + scores[strongest] + '%. ' + AREA_LEGEND[locale][strongest])}</Text>
              <Text style={[styles.signalText, { marginTop: 8 }]}>{locale === 'en' ? 'Use the practices in this area as examples when developing other areas.' : 'Tinjau praktik yang sudah berjalan di area ini dan pertimbangkan mana yang bisa diterapkan di area lain.'}</Text>
            </View>
            <View style={styles.signal}>
              <Text style={styles.signalIndex}>{copy.priority}</Text>
              <Text style={styles.signalTitle}>{priority}</Text>
              <Text style={styles.signalText}>{percentageCopy((locale === 'en' ? 'Score ' : 'Skor ') + scores[priority] + '%. ' + AREA_LEGEND[locale][priority])}</Text>
              <Text style={[styles.signalText, { marginTop: 8 }]}>{locale === 'en' ? 'Review the lowest-rated practices in this area to identify a practical first improvement.' : 'Tinjau praktik dengan skor terendah di area ini untuk menentukan perbaikan yang bisa dimulai lebih dulu.'}</Text>
            </View>
          </View>
        </View>
        <PDFFooter label={copy.footer} />
      </Page>

      <Page size="A4" style={styles.page}>
        <ReportHeader section="02" title={copy.diagnosticMap} subtitle={copy.diagnosticMapSub} />
        <View style={styles.content}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitleText}>{copy.scoreDistribution}</Text>
            <Text style={styles.sectionTitleNote}>{copy.dimensions}</Text>
          </View>

          <View style={styles.diagnosticGrid} wrap={false}>
            <View style={styles.radarColumn}>
              <Text style={styles.blockLabel}>{locale === 'en' ? 'BALANCE INDEX' : 'INDEKS KESEIMBANGAN'}</Text>
              <Svg width="222" height="188" viewBox="0 0 224 190" style={{ marginTop: 14, alignSelf: 'center' }}>
                {[0.25, 0.5, 0.75, 1].map(scale => (
                  <Polygon key={scale} points={radarAxes.map(axis => axis.point(radarRadius * scale).join(',')).join(' ')}
                    fill="none" stroke={LINE_COLOR} strokeWidth="0.7" />
                ))}
                {radarAxes.map(axis => {
                  const [x, y] = axis.point(radarRadius);
                  return <Line key={axis.dimension} x1={radarCenter.x} y1={radarCenter.y}
                    x2={x} y2={y} stroke={LINE_COLOR} strokeWidth="0.6" />;
                })}
                <Polygon points={radarPoints} fill="#DCE4F0" fillOpacity={0.8} stroke={NAVY} strokeWidth="1.3" />
                {radarAxes.map(axis => {
                  const [x, y] = axis.point(radarRadius * axis.score / 100);
                  return <Circle key={axis.dimension} cx={x} cy={y} r="2.3" fill={areaColor(axis.dimension)} />;
                })}
                {radarAxes.map(axis => {
                  const [x, y] = axis.point(70);
                  return (
                    <React.Fragment key={axis.dimension}>
                      <Text x={x} y={y - 1} textAnchor={axis.anchor} fill={INK} style={{ fontFamily: proposalFont, fontSize: 8.5 }}>
                        {axis.dimension}
                      </Text>
                      <Text x={x} y={y + 10} textAnchor={axis.anchor} fill={areaColor(axis.dimension)} style={{ fontFamily: proposalFont, fontSize: 9, fontWeight: 700 }}>
                        {String(axis.score)}
                      </Text>
                    </React.Fragment>
                  );
                })}
              </Svg>
            </View>

            <View style={styles.barsColumn}>
              <Text style={styles.blockLabel}>{copy.portfolio}</Text>
              {DIMENSIONS.map((dimension) => (
                <View key={dimension} style={styles.barRow}>
                  <View style={styles.barTop}>
                    <Text style={styles.barLabel}>{dimension}</Text>
                    <Text style={styles.barValue}>{scores[dimension] || 0}</Text>
                  </View>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${scores[dimension] || 0}%`, backgroundColor: areaColor(dimension) }]} />
                  </View>
                  <Text style={styles.barDescription}>{AREA_LEGEND[locale][dimension]}</Text>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.insightSection}>
            <View style={styles.sectionTitleRow} minPresenceAhead={45}>
              <Text style={styles.sectionTitleText}>{copy.crossReading}</Text>
              <Text style={styles.sectionTitleNote}>01-02</Text>
            </View>
            {crossInsights.slice(0, 2).map((insight, index) => (
              <View key={index} style={styles.insightRow} wrap={false}>
                <Text style={styles.insightNumber}>{String(index + 1).padStart(2, '0')}</Text>
                <Text style={styles.insightText}>{percentageCopy(cleanText(insight))}</Text>
              </View>
            ))}
          </View>

          <View style={styles.darkPanel} wrap={false}>
            <Text style={styles.darkPanelLabel}>{copy.risk}</Text>
            <Text style={styles.darkPanelText}>{percentageCopy(riskProjection)}</Text>
          </View>
        </View>
        <PDFFooter label={copy.footer} />
      </Page>

      <Page size="A4" style={styles.page}>
        <ReportHeader section="03" title={copy.strategicPriorities} subtitle={copy.strategicPrioritiesSub} />
        <View style={styles.content}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitleText}>{copy.executiveSummary}</Text>
            <Text style={styles.sectionTitleNote}>{maturity.label}</Text>
          </View>
          <View style={styles.summaryGrid}>
            <View style={styles.summaryLead}>
              <Text style={styles.sectionKicker}>{narrative.archetype}</Text>
              <Text style={styles.sectionHeading}>{scores.overall} / 100</Text>
            </View>
            <View style={styles.summaryCopy}>
              {narrative.analysis.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý](?!\.))/).map((point, index) => (
                <PDFListItem key={index}>{percentageCopy(point)}</PDFListItem>
              ))}
            </View>
          </View>

          <View style={styles.priorities}>
            <View style={styles.sectionTitleRow}>
              <Text style={styles.sectionTitleText}>{copy.priorityActions}</Text>
              <Text style={styles.sectionTitleNote}>01-03</Text>
            </View>
            {primaryRecommendations.map((recommendation, index) => (
              <PriorityRow key={`${recommendation.service}-${index}`} index={index + 1} recommendation={recommendation} />
            ))}
          </View>

          <View style={styles.darkPanel} wrap={false}>
            <Text style={styles.darkPanelLabel}>{copy.strategicDirection}</Text>
            <Text style={styles.darkPanelText}>{percentageCopy(strategicKey)}</Text>
            <Text style={[styles.darkPanelText, { marginTop: 8 }]}>{locale === 'en'
              ? 'You can also discuss your next strategic steps with a BinaHub consultant.'
              : 'Anda juga dapat berdiskusi dengan konsultan kami untuk menentukan rencana strategis berikutnya.'}</Text>
          </View>
        </View>
        <PDFFooter label={copy.footer} />
      </Page>

      <Page size="A4" style={styles.page}>
        <ReportHeader section="03" title={copy.strategicPriorities} subtitle={copy.strategicPrioritiesSub} />
        <View style={styles.content}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitleText}>{copy.supportingInitiatives}</Text>
            <Text style={styles.sectionTitleNote}>04-{String(Math.max(4, narrative.recommendations.length)).padStart(2, '0')}</Text>
          </View>

          <View style={styles.roadmapRows}>
            {secondaryRecommendations.map((recommendation, index) => (
              <PriorityRow key={`${recommendation.service}-${index}`} index={index + 4} recommendation={recommendation} />
            ))}
          </View>

          <View style={{ marginTop: 24 }}>
            <View style={styles.sectionTitleRow}>
              <Text style={styles.sectionTitleText}>{copy.implementation}</Text>
              <Text style={styles.sectionTitleNote}>0-90</Text>
            </View>
            <View style={styles.timeline} wrap={false}>
              {copy.phases.map((phase, index) => (
                <View
                  key={phase.period}
                  style={[
                    styles.timelinePhase,
                    index === 0 ? styles.timelineFirst : {},
                    index === copy.phases.length - 1 ? styles.timelineLast : {},
                  ]}
                >
                  <Text style={styles.timelinePeriod}>{phase.period}</Text>
                  <Text style={styles.timelineTitle}>{phase.title}</Text>
                  <Text style={styles.timelineText}>{phase.text}</Text>
                </View>
              ))}
            </View>
          </View>

          <View style={[styles.nextStepBlock, { paddingRight: 85 }]} wrap={false}>
            <Link src={consultation} style={{ position: 'absolute', top: 14, right: 12 }}>
              <Image src={{ data: readFileSync('public/brand/diagnosis-consultation-qr.png'), format: 'png' }} style={{ width: 62, height: 62 }} />
            </Link>
            <Text style={styles.nextStepLabel}>{copy.nextStep}</Text>
            <Text style={styles.nextStepText}>{copy.nextStepText}</Text>
            <Text style={[styles.nextStepText, { marginTop: 9 }]}>{locale === 'en' ? 'Discuss your results with our team.' : 'Konsultasikan dengan tim kami'}</Text>
            <Link src={consultation}
              style={{ alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 13, paddingVertical: 8, backgroundColor: '#F2D497', color: NAVY, fontSize: 10, fontWeight: 700, textDecoration: 'none', borderRadius: 5 }}>
              {locale === 'en' ? 'Book a consultation' : 'Janji Temu'}
            </Link>
          </View>
        </View>
        <PDFFooter label={copy.footer} />
      </Page>
    </Document>
  );
}
