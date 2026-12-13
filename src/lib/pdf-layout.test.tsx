import React from 'react';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { renderToBuffer, type DocumentProps } from '@react-pdf/renderer';
import { describe, expect, it } from 'vitest';
import { EnterpriseAssessmentReport } from './assessment-report-enterprise';
import { SignatureProposalReport } from './signature-proposal-report';
import { SpinPDF } from './spin/pdf';
import { consultantProposalDocument } from './consultant/pdf';
import type { ProposalSnapshot } from './consultant/proposal';
import { buildSpinReport, readSpinReport, type SpinReport } from './spin/report';
import { SPIN_CATALOG } from './spin/catalog';
import { buildSpinRecommendationResult } from './spin/recommendation';
import { syntheticSpinNeeds, syntheticSpinSelection } from './spin/synthetic-fixture';
import { ProgramQuestionnaireReportDocument } from './program-questionnaire-report-document';
import { TbosTeamReportDocument, TbosGroupReportDocument } from './tbos-report-document';
import { buildTbosProgramReport, TBOS_REPORT_DIMENSIONS } from './tbos-report-data';
import type { AssessmentResult, ProposalResult } from './pdf-service';
import type { AssessmentData } from './validations';

type Node = { type: string; value?: string; box: { top: number; left: number; height: number; width: number }; style?: { fontSize?: number; lineHeight?: number; backgroundColor?: string }; props?: { render?: unknown; fixed?: boolean }; children?: Node[]; lines?: { string?: string; box: { height: number } }[] };
const nodes = (n: Node): Node[] => [n, ...(n.children || []).flatMap(nodes)];
const bufferLinks = (pages: Node[]) => pages.flatMap(nodes).filter(n => n.type === 'LINK').map(n => (n.props as { src?: string })?.src);
const content = (n: Node): string => [n.value || '', ...(n.children || []).map(content)].join(' ');
const paragraph = 'Tim menyelaraskan prioritas lintas fungsi, membagi tanggung jawab, dan meninjau bukti penerapan secara berkala. ';
const form = { name: 'Peserta Sintetis', department: 'People Operations', email: 'sample@example.invalid', company: 'Organisasi Contoh untuk Pengujian PDF', employees: '100 karyawan', challenge: paragraph, answers: {}, locale: 'id' } as AssessmentData;
const result: AssessmentResult = { scores: { Insights: 78, Lab: 64, Coach: 72, Play: 58, Academy: 69, Works: 55, Impact: 74, overall: 67 }, category: 'Profesional', aiAnalysis: paragraph.repeat(6) + 'AKHIR ANALISIS', scoreInterpretation: paragraph.repeat(2), recommendations: Array.from({ length: 5 }, (_, i) => ({ title: `Prioritas pengembangan ${i + 1}`, description: paragraph.repeat(2) + `AKHIR REKOMENDASI ${i + 1}`, diagnosis: paragraph, priority: 'Tinggi', service: 'BinaWorks' })) };
const spinExampleLink = 'https://app.example.invalid/discovery/result?id=example&view=indicative#link=example&access=fixture';
const solution = { code: 'SS-CONTOH', name: 'Program Kolaborasi Tim', competencies: ['Collaboration', 'Communication'], evidence: [{ need: paragraph, objective: paragraph }], outputs: ['Rencana penerapan kerja bersama.'], components: ['Praktik kolaborasi dan refleksi terfasilitasi.'] };
const spin: SpinReport = { version: 'spin-report-v3-v1', reference: 'SYNTHETIC-REPORT', issuedAt: '2026-11-02T03:00:00Z', company: form.company, summary: { situation: 'Perusahaan manufaktur dengan 100 karyawan. Program ditujukan untuk 30 leader dari tim produksi dan logistik.', problem: 'Pembagian tanggung jawab saat pergantian sif belum jelas. Tim sudah mencoba rapat harian, tetapi kesepakatan tindak lanjut belum tercatat.', impact: 'Pekerjaan sering diulang karena informasi antar-sif berbeda. Perbedaan ini membuat penyelesaian pesanan lebih lambat.', outcome: 'Tim ingin menyepakati cara serah terima pekerjaan dan mencatat tindakan setelah rapat. Kemajuan diukur dari jumlah tugas yang selesai tepat waktu.' }, snapshot: [{ label: 'Konteks', value: paragraph.repeat(2) }], solutions: [solution], investments: [{ name: solution.name, baseAmountIdr: 25000000, duration: '1 hari', capacity: '30 target peserta', included: ['Fasilitasi', 'Bahan pembelajaran'], note: 'Investasi indikatif, dikonfirmasi sebelum pelaksanaan.' }], confirmations: ['Selaraskan sasaran dan jadwal.'], nextStep: 'Diskusi kebutuhan', bookingUrl: null, taxNote: 'Pajak dikonfirmasi terpisah.', disclaimer: 'Rekomendasi awal, bukan penawaran final.' };
const proposal: ProposalResult = { opening: paragraph.repeat(3), proposedProgram: 'Program Pengembangan Kolaborasi', documentKind: 'commercial', scope: [paragraph, paragraph], selectedSolutions: [{ code: 'SS-CONTOH', name: solution.name, focus: paragraph }], learningObjectives: [paragraph], deliverables: ['Rencana penerapan tim'], nextStep: 'Konfirmasi ruang lingkup bersama BinaHub.', commercialSnapshot: { items: Array.from({ length: 12 }, (_, i) => ({ name: `Komponen program ${i + 1}`, quantity: 1, pricingUnit: 'program', basePrice: 2500000, lineTotal: 2500000 })), subtotal: 30000000, discountPercent: 0, discountAmount: 0, totalBeforeTax: 30000000, currency: 'IDR', validityDays: 14 } };
const deliveryFixture: ProposalSnapshot = {
  company: 'Organisasi Contoh untuk Pengujian PDF', name: 'Peserta Sintetis', consultant: 'Konsultan Contoh',
  email: 'sample@example.invalid', issuedAt: spin.issuedAt,
  summary: { ...spin.summary, problem: 'Koordinasi dan kepercayaan antardivisi perlu diperkuat.' },
  days: 3, participants: 50, venue: 'hybrid', location: 'Jakarta', intendedSchedule: '15–20 Desember',
  scopeNote: 'Simulasi, refleksi dan komitmen tindak lanjut.',
  programs: [{ code: 'SS-11', name: 'Team Building', objectives: ['Bekerja lintas divisi.'],
    capacity: '30 peserta dalam tarif dasar', dailyRate: 25000000, total: 105000000,
    priceBasis: 'Setelah penyesuaian penawaran.' }],
  additionalComponents: [{ name: 'Kaos', amountIdr: 2500000 }, { name: 'Makan siang', amountIdr: 4000000 }],
  total: 111500000, priceNote: '',
};
const teams = Array.from({ length: 16 }, (_, i) => ({ id: `t-${i}`, name: `Tim Sintetis ${i + 1}`, batch: 'Batch Contoh', members: Array.from({ length: 16 }, (_, j) => ({ name: `Anggota contoh dengan nama panjang ${j + 1}`, isCaptain: j === 0 })) }));
const tbos = buildTbosProgramReport({ program: { id: 'synthetic', code: 'QA-PDF', title: 'Program Pengujian Tata Letak', startDate: null, endDate: null }, teams, observations: teams.map(t => ({ id: t.id, teamId: t.id, missionCode: 'contoh', missionName: 'Observasi kerja sama', facilitatorName: 'Pendamping Contoh', status: 'submitted', observedAt: '2026-11-02T03:00:00Z', submittedAt: '2026-11-02T03:00:00Z', notes: paragraph.repeat(12) + 'AKHIR CATATAN', scores: TBOS_REPORT_DIMENSIONS.map(d => ({ dimensionCode: d.code, dimensionName: d.name, levelValue: 3 })) })), generatedAt: '2026-11-02T03:00:00Z' });

async function check(name: string, document: React.ReactElement, expected: string[], recipient = form.company) {
  let pages: Node[] = [];
  const resolved = (document.type as (props: unknown) => React.ReactElement<DocumentProps>)(document.props);
  const buffer = await renderToBuffer(React.cloneElement(resolved, { onRender: (props: unknown) => { pages = (props as { _INTERNAL__LAYOUT__DATA_: { children: Node[] } })._INTERNAL__LAYOUT__DATA_.children; } }));
  expect(buffer.subarray(0, 5).toString()).toBe('%PDF-');
  const all = pages.map(content).join(' ').replace(/\s+/g, ' ');
  expected.forEach(text => expect(all).toContain(text));
  for (const [i, page] of pages.entries()) {
    expect(nodes(page).some(n => n.type === 'IMAGE'), `${name} page ${i + 1} original logo`).toBe(true);
    if (i === 0) {
      const presentation = name.startsWith("proposal-");
      expect(page.box.width).toBeCloseTo(presentation ? 960 : 595.28, 1);
      expect(page.box.height).toBeCloseTo(presentation ? 540 : 841.89, 1);
      if (!presentation && !name.startsWith('rekomendasi')) expect(content(page)).toContain('People. Learning. Elevated.');
      expect(content(page).replace(/\s+/g, ' ')).toContain(recipient);
    } else {
      expect(nodes(page).some(n => n.props?.render && content(n).includes(`${i + 1} / ${pages.length}`)), `${name} page ${i + 1} footer`).toBe(true);
    }
    if(name.startsWith('tbos') && content(page).includes('Catatan Observasi')) expect(content(page)).toContain('Fasilitator:');
    for (const node of nodes(page).filter(n => n.type === 'TEXT' && n.lines?.length && n.style?.fontSize)) {
      expect(node.style?.lineHeight, `${name} stable leading`).toBeUndefined();
      for (const line of node.lines!) expect(line.box.height).toBeLessThanOrEqual(node.style!.fontSize! * 1.65);
    }
  }
  if (process.env.PDF_LAYOUT_QA_DIR) {
    mkdirSync(process.env.PDF_LAYOUT_QA_DIR, { recursive: true });
    writeFileSync(path.join(process.env.PDF_LAYOUT_QA_DIR, name + '.pdf'), buffer);
    const compact = (n: Node): unknown => ({ type:n.type,value:n.value,box:n.box,style:{fontSize:n.style?.fontSize},children:n.children?.map(compact) });
    writeFileSync(path.join(process.env.PDF_LAYOUT_QA_DIR, name + '.layout.json'), JSON.stringify(pages.map(compact)));
  }
  return pages;
}
describe('Shared BinaHub PDF layout', () => {
  it('renders direct consultation in a report without a supported program', async () => {
    const report=readSpinReport({ ...spin, solutions: [], investments: [] });
    const pages=await check('rekomendasi-konsultasi', <SpinPDF report={report} />,
      ['Ringkasan Kebutuhan', 'Konsultasikan dengan tim kami', 'Janji Temu']);
    expect(pages.map(content).join(' ')).not.toMatch(/Preliminary Proposal|Diagnosis Tim\/Organisasi/);
  }, 30000);
  it.each(['id', 'en'] as const)('uses stable organization report wording in %s', async locale => {
    const expected = locale === 'id'
      ? ['Laporan Diagnostik Level Pengembangan SDM dalam Organisasi', 'Tinjauan Eksekutif', 'PORTOFOLIO AREA', 'Mengukur kemajuan dan dampak pengembangan.']
      : ['Diagnostic Report Development Level in the Organization', 'Executive Review', 'AREA PORTFOLIO', 'Measure development progress and outcomes.'];
    const pages = await check(`diagnosis-${locale}`, <EnterpriseAssessmentReport formData={form} result={result} locale={locale} issuedAt="2026-11-02T03:00:00Z" />, [...expected, 'Strategic Builder', '67%', 'People Operations', locale === 'id' ? 'Janji Temu' : 'Book a consultation']);
    expect(content(pages[0])).not.toMatch(/Fungsi \/ Divisi \/ Departemen|Function \/ Division \/ Department/);
    expect(content(pages[1])).toContain(locale === 'id' ? 'memilih prioritas' : 'inform priorities');
    expect(content(pages[1])).toContain(locale === 'id' ? 'penanggung jawab, tenggat' : 'a deadline and a review date');
  }, 30000);
  it('keeps the projected risk on the diagnostic map and uses approved copy', async () => {
    const risk = 'PROYEKSI RISIKO 12-18 BULAN';
    const legacy = { ...result, riskProjection: paragraph.repeat(24) + 'AKHIR PROYEKSI RISIKO' };
    const pages = await check('diagnosis-risk-long', <EnterpriseAssessmentReport formData={form} result={legacy} locale="id" issuedAt="2026-11-02T03:00:00Z" />, [risk, 'Jika perbaikan Works tertunda']);
    const page = pages.find(item => content(item).includes(risk));
    expect(page).toBeDefined();
    expect(content(page!)).toContain('Peta Hasil Diagnosis');
    expect(pages.map(content).join(' ')).not.toContain('AKHIR PROYEKSI RISIKO');
  }, 30000);
  it('paginates the indicative proposal and keeps long scope without exposing prices', async () => {
    const pages = await check('proposal-indikatif', <SignatureProposalReport formData={form} proposal={{ ...proposal, scope: Array.from({ length: 24 }, (_, i) => paragraph + 'Komponen program ' + (i + 1)) }} issuedAt="2026-11-02T03:00:00Z" />, ['Proposal Indikatif', 'Komponen program 24', 'Konsultasi Proposal']);
    expect(pages.length).toBeGreaterThan(5);
    expect(pages.map(content).join(' ')).not.toMatch(/2[.,]500[.,]000|30[.,]000[.,]000/);
  }, 30000);
  it('renders an A4 report with program objectives or a consultation-only result', async () => {
    const pages = await check('rekomendasi', <SpinPDF report={spin} indicativeUrl={spinExampleLink} />, ['Rekomendasi Program', 'Ringkasan Eksekutif', 'Detail Kebutuhan', 'Sasaran pembelajaran', 'Hasil yang dibawa peserta', 'Preliminary Proposal']);
    expect(pages).toHaveLength(4);
    expect(content(pages[0]).replace(/\s+/g, ' ')).toContain('Rekomendasi Pengembangan Organisasi');
    const copy = pages.map(content).join(' ');
    expect(copy).not.toMatch(/SYNTHETIC-REPORT|25\.000\.000|Ringkasan dan rincian pengisian/);
    expect(copy).toContain('jumlah tugas yang selesai tepat waktu');
    expect(bufferLinks(pages)).toContain(spinExampleLink);
    const closingPage = pages.at(-1)!;
    const closingCopy = content(closingPage);
    for (const channel of ['Website', 'Email', 'Telepon', 'Instagram', 'TikTok', 'LinkedIn', 'YouTube']) {
      expect(closingCopy).toContain(channel);
    }
    expect(closingCopy).not.toMatch(/Kencana Tower|Jl\. Raya Meruya Ilir/);
    expect(nodes(closingPage).filter(node => node.type === 'SVG')).toHaveLength(7);
    const noMatch = await check('rekomendasi-belum-ditetapkan', <SpinPDF report={{ ...spin, solutions: [], investments: [] }} />, ['Konsultasikan dengan tim kami', 'Detail Kebutuhan']);
    expect(noMatch).toHaveLength(3);
  }, 30000);
  it('keeps labeled needs and complete catalog options together with long answers', async () => {
    const long = paragraph.repeat(4).trim();
    const report: SpinReport = {
      ...spin,
      summary: {
        ...spin.summary,
        impact: 'Dampak yang dirasakan meliputi Target sulit dicapai.; Kualitas hasil kerja belum konsisten.',
      },
      executiveSummary: 'Target sulit dicapai., Kualitas hasil kerja belum konsisten.',
      needDetails: {
        problem: [
          { label: 'Contoh spesifik', text: long },
          { label: 'Hambatan yang masih dihadapi', text: long },
        ],
      },
      solutions: [{
        ...solution, evidence: [
          { need: long, objective: paragraph },
          { need: 'Prioritas tim. ' + long, objective: paragraph },
          { need: 'Keputusan tim. ' + long, objective: paragraph },
        ],
      }],
    };
    const pages = await check('rekomendasi-long', <SpinPDF report={report} indicativeUrl={spinExampleLink} />,
      ['Contoh spesifik', 'Hambatan yang masih dihadapi', 'Dampak yang dirasakan', 'Target sulit dicapai, Kualitas',
        'Program Kolaborasi Tim', 'Kaitan dengan Kebutuhan Anda', 'PT Binahub Solusi Transformasi']);
    const copy = pages.map(content).join(' ');
    expect(copy).not.toMatch(/\.\s*[,;]/);
    expect(pages).toHaveLength(4);
    expect(content(pages[2])).toContain('Keputusan tim.');
  }, 30000);
  it('fits selected Product Knowledge pages with complete catalog details in an A4 report', async () => {
    const codes = ['SS-01', 'SS-27', 'SS-31'];
    const selection = buildSpinRecommendationResult(syntheticSpinNeeds({ spiritualOptIn: 'yes' }),
      { matches: codes.flatMap(code => syntheticSpinSelection(code).matches) });
    const { publicReport: report } = buildSpinReport({
      id: spin.reference, company: spin.company, submittedAt: spin.issuedAt,
      status: 'confirmed', answers: { problemCluster: 'C2', programScope: 'one_team' },
      summary: spin.summary, selection,
    });
    const pages = await check('rekomendasi-product-knowledge', <SpinPDF report={report} />,
      ['Opsi Pengembangan', 'Sasaran pembelajaran', 'Hasil yang dibawa peserta', 'Materi dan aktivitas',
        'Kompetensi inti', 'Kompetensi pendukung', 'Catatan pelaksanaan']);
    expect(pages).toHaveLength(6);
    for (const code of codes) {
      const product = SPIN_CATALOG.modules.find(item => item.code === code)!;
      const page = pages.find(item => content(item).includes(product.name))!;
      const text = content(page).replace(/\s+/g, ' ');
      for (const value of [product.name, product.duration, product.capacity, product.note,
        ...product.objectives.map(objective => objective.text), ...product.outputs, ...product.content, ...product.core, ...product.secondary]) {
        if (value) expect(text).toContain(value);
      }
      expect(text).not.toMatch(/Rp\s*\d|Tarif Harian Standar|Untuk konsultasi|Special Program|SS-0[1-9]|SS-[1-3][0-9]/);
    }
  }, 30000);
  it('renders the six reviewed slides for a stored consultant offer', async () => {
    const baseline = 'Kesepakatan rapat lintas divisi sering belum memiliki penanggung jawab.';
    const successTarget = 'Minimal 80% keputusan lintas divisi memiliki penanggung jawab dan tenggat dalam 60 hari.';
    const report = () => consultantProposalDocument({
      ...deliveryFixture, baseline, successTarget, priceNote: 'Pajak dan termin pembayaran dibahas bersama.',
      nextStep: 'Mohon konfirmasi ruang lingkup dan pilihan jadwal agar kami dapat menyiapkan kesepakatan pelaksanaan.',
    });
    const pages = await check('proposal-penawaran', React.createElement(report), [
      'Penawaran Pelaksanaan', 'Disiapkan untuk', 'Disiapkan oleh',
      'Ringkasan Eksekutif', 'Desain Program', 'Ruang Lingkup dan Jadwal',
      'Durasi program', 'Rentang tanggal usulan', '15–20 Desember',
      'Pengukuran Keberhasilan', 'Waktu tinjau usulan', 'Kondisi awal', 'Target keberhasilan',
      'Investasi dan Langkah Berikutnya', 'Rp105.000.000', 'Rp2.500.000', 'Rp4.000.000',
      'Rp111.500.000', 'agar kami dapat melanjutkan persiapan program.',
    ]);
    expect(pages).toHaveLength(6);
    expect(content(pages[0])).toContain('2 November 2026');
    expect(content(pages[0])).not.toMatch(/BH\/\d{6}\//);
    expect(content(pages[4])).toContain(baseline);
    expect(content(pages[4])).toContain(successTarget);
    const cards = nodes(pages[4]).filter(node => node.type === 'VIEW' && node.children?.[0]?.type === 'TEXT'
      && ['Kondisi awal', 'Target keberhasilan'].includes(content(node.children[0]).trim()));
    expect(new Set(cards.map(card => card.style?.backgroundColor)).size).toBe(2);
    expect(pages.map(content).join(' ')).not.toMatch(/30 peserta dalam tarif dasar|pajak|termin pembayaran|menyiapkan SKP/i);
  }, 30000);
  it('keeps a three-program offer readable with real-length form fields', async () => {
    const baseline = paragraph.repeat(3).trim();
    const successTarget = paragraph;
    const programs = ['SS-04', 'SS-05', 'SS-28'].map(code => {
      const item = SPIN_CATALOG.modules.find(program => program.code === code)!;
      return {
        code, name: item.name, objectives: item.objectives.map(objective => objective.text),
        components: item.content, outputs: item.outputs, capacity: item.capacity, dailyRate: 25000000,
        total: 270000000, priceBasis: '(Rp25.000.000 + 20 peserta × Rp1.000.000) × 6 hari',
      };
    });
    const report = () => consultantProposalDocument({
      ...deliveryFixture, days: 6, programs, baseline, successTarget,
      clientNeeds: { challenge: 'Tim perlu memperkuat komunikasi dengan pelanggan.', example: baseline, goal: '',
        measures: ['M2','M5'], measureDetail: 'Rasio tindak lanjut, penyelesaian keluhan, konsistensi kualitas layanan, dan umpan balik pelanggan.' },
      additionalComponents: [{ name: 'Konsumsi makan siang', amountIdr: 7500000 }],
      total: 817500000,
    });
    const pages = await check('proposal-penawaran-tiga-program', React.createElement(report), [
      'Ringkasan Eksekutif', 'Kondisi awal', 'Target keberhasilan', 'Konsumsi makan siang', 'Rp817.500.000', 'agar kami dapat melanjutkan persiapan program.',
    ]);
    const pageText = pages.map(page => content(page).replace(/\s+/g, ' '));
    expect(pages).toHaveLength(8);
    expect(pageText.filter(text => text.includes('Ringkasan Eksekutif'))).toHaveLength(1);
    expect(pageText.filter(text => text.includes('Pengukuran Keberhasilan'))).toHaveLength(1);
    expect(pageText.filter(text => text.includes('Investasi dan Langkah Berikutnya'))).toHaveLength(1);
    const designPages = pages.filter(page => content(page).includes('Desain Program'));
    expect(designPages.every(page => (page.style?.fontSize ?? 0) >= 16)).toBe(true);
    const design = pageText.filter(text => text.includes('Desain Program'));
    const continuation = 'Lanjutan untuk kebutuhan klien yang sama';
    expect(design).toHaveLength(programs.length);
    expect(design[0]).not.toContain(continuation);
    expect(design.slice(1).every(text => text.split(continuation).length === 2)).toBe(true);
    expect(design.join(' ').split('Tim perlu memperkuat komunikasi dengan pelanggan.')).toHaveLength(2);
    for (const program of programs) {
      const page = design.find(text => text.includes(program.name));
      for (const item of [...program.components, ...program.outputs]) expect(page).toContain(item);
    }
    for (const page of pages) {
      const body = (page.children ?? []).filter(node => !node.props?.fixed).map(content).join(' ').trim();
      expect(body).not.toBe('');
    }

    const mixed = () => consultantProposalDocument({
      ...deliveryFixture,
      summary: { ...deliveryFixture.summary, problem: 'Kepercayaan dan koordinasi lintas divisi perlu diperkuat.' },
      programs: [...deliveryFixture.programs, ...programs],
    });
    const mixedPages = await check('proposal-penawaran-kebutuhan-berbeda', React.createElement(mixed),
      ['Kebutuhan 1', 'Kebutuhan 4', 'Lanjutan kebutuhan 4']);
    const mixedDesign = mixedPages.filter(page => content(page).includes('Desain Program'));
    expect(mixedDesign).toHaveLength(programs.length + 1);
    const teamPage = content(mixedDesign[0]);
    for (const topic of ['Team Building', 'Kepercayaan antardivisi', 'Koordinasi kerja', 'Perbedaan sudut pandang']) {
      expect(teamPage).toContain(topic);
    }
    expect(mixedPages.map(content).join(' ')).not.toContain(continuation);
  }, 30000);
  it('fits a long consultant offer while retaining all catalog options, scope and line items', async () => {
    const catalog = [...SPIN_CATALOG.modules];
    const [longest] = catalog.splice(catalog.findIndex(program => program.code === 'SS-32'), 1);
    catalog.unshift(longest);
    const challenge = paragraph.repeat(3).slice(0, 279).trimEnd() + ' AKHIR KEBUTUHAN';
    const company = 'Perusahaan Contoh Pengembangan Organisasi ' + 'Nusantara Mandiri '.repeat(5).trim();
    const report = () => consultantProposalDocument({
      ...deliveryFixture, company,
      consultant: 'Konsultan Contoh ' + 'Nama Panjang '.repeat(6).trim(),
      name: 'Penerima Contoh ' + 'Nama Panjang '.repeat(7).trim(),
      baseline: paragraph.repeat(5).slice(0, 479) + ' AKHIR KONDISI AWAL',
      successTarget: paragraph.repeat(5).slice(0, 479) + ' AKHIR TARGET',
      scopeNote: (paragraph + '\n').repeat(25) + 'AKHIR RUANG LINGKUP',
      nextStep: paragraph.repeat(3) + 'AKHIR LANGKAH BERIKUTNYA',
      summary: { ...spin.summary, problem: 'Konsistensi pengalaman pelanggan masih perlu diperkuat.', outcome: 'Layanan konsisten.' },
      clientNeeds: { challenge, example: 'Contoh kebutuhan yang telah dicatat.',
        goal: 'Koordinasi dan kualitas layanan lebih konsisten.', measures: ['M2','M5'], measureDetail: 'Penyelesaian keluhan pelanggan' },
      programs: catalog.map(program => ({ name: program.name, code: program.code,
        objectives: program.objectives.map(objective => objective.text), components: program.content,
        outputs: program.outputs, capacity: program.capacity, dailyRate: null, total: 123450000,
        priceBasis: 'Nilai penawaran sesuai ruang lingkup program.' })),
      additionalComponents: Array.from({ length: 6 }, (_, index) => ({
        name: 'Komponen tambahan ' + index + ' ' + 'Deskripsi perangkat dan layanan '.repeat(3).trim(), amountIdr: 1500000,
      })),
      total: 3_959_400_000,
    });
    const pages = await check('proposal-penawaran-panjang', React.createElement(report), [
      'Desain Program', 'Ruang Lingkup dan Jadwal', 'Pengukuran Keberhasilan',
      'Penyelesaian keluhan pelanggan', 'Rincian Investasi (lanjutan)',
      'AKHIR KONDISI AWAL', 'AKHIR TARGET', 'AKHIR RUANG LINGKUP', 'Komponen tambahan 5', 'AKHIR LANGKAH BERIKUTNYA',
      'Rp3.959.400.000',
    ], company);
    expect(pages.length).toBeGreaterThan(6);
    expect(content(pages[1])).toContain('Ringkasan Eksekutif');
    expect(content(pages[0])).toContain('Penerima Contoh');
    const designPages = pages.filter(page => content(page).includes('Desain Program'));
    expect(designPages).toHaveLength(SPIN_CATALOG.modules.length);
    expect(content(designPages[0])).toContain('AKHIR KEBUTUHAN');
    for (const [index, program] of catalog.entries()) {
      const page = designPages[index];
      const pageText = content(page).replace(/\s+/g, ' ');
      expect(pageText).toContain(program.name);
      for (const item of [...program.content, ...program.outputs]) {
        const display = item.replace(/(?:\.\s*)?;\s*/g, '. ').replace(/\s*·\s*/g, ' ').trim();
        expect(pageText).toContain(display);
      }
      expect(page.style?.fontSize, program.code + ' body font size').toBeGreaterThan(12.25);
      for (const block of page.children?.filter(node => !node.props?.fixed) ?? []) {
        expect(block.box.top + block.box.height, program.code + ' stays above the footer').toBeLessThanOrEqual(496);
      }
    }
    for (const [i,page] of pages.entries()) {
      const fixedFooter=nodes(page).find(node => node.props?.render && content(node).includes(`${i+1} / ${pages.length}`));
      expect(fixedFooter).toBeDefined();
      expect(page.box.height).toBeCloseTo(540, 1);
      const body = (page.children ?? []).filter(node => !node.props?.fixed).map(content).join(' ').trim();
      expect(body, 'page ' + (i + 1) + ' has substantive content').not.toBe('');
    }
  }, 60000);
  it('preserves a long questionnaire answer across pages', async () => {
    const questions = [{ id: 'q1', position: 1, question_type: 'long_text', prompt: 'Apa yang akan Anda terapkan?', required: true, options: null, correct_answer: null, points: 0, scale_min: null, scale_max: null }];
    await check('kuesioner', <ProgramQuestionnaireReportDocument program={{ code: 'QA-PDF', title: 'Program Contoh' }} questionnaire={{ title: 'Refleksi Pembelajaran', kind: 'binainsight', passing_score: null }} questions={questions} submissions={[{ id: 's1', participantName: 'Peserta Contoh', participantEmail: null, attemptNumber: 1, submittedAt: '2026-11-02T03:00:00Z', score: null, maximumScore: null, percentage: null, answers: [{ questionId: 'q1', value: paragraph.repeat(60) + 'AKHIR JAWABAN' }], evaluations: [] }]} />, ['AKHIR JAWABAN'], 'Program Contoh');
  }, 30000);
  it('preserves long team notes and multi-page rosters', async () => {
    await check('tbos-tim-panjang', <TbosTeamReportDocument report={tbos} team={tbos.teams[0]} />, ['AKHIR CATATAN', 'Anggota contoh dengan nama panjang 16'], tbos.teams[0].name);
  }, 30000);
  it('keeps an observation heading with its first short note near a page boundary', async () => {
    const team={...tbos.teams[0],members:tbos.teams[0].members.slice(0,10),missions:tbos.teams[0].missions.map(m=>({...m,notes:'Catatan singkat untuk pengujian batas halaman.'}))};
    await check('tbos-tim-catatan-singkat', <TbosTeamReportDocument report={tbos} team={team}/>, ['Catatan Observasi','Catatan singkat untuk pengujian batas halaman.'], team.name);
  }, 30000);
  it('labels a batch on the cover and keeps its teams', async () => {
    const report = { ...tbos, teams: tbos.teams.slice(0, 2) };
    await check('tbos-batch', <TbosGroupReportDocument report={report} batch="Batch Contoh" />, ['Hasil per Batch', 'Batch Contoh'], report.program.title);
  }, 30000);
  it('repeats table headings and retains all teams in a large group', async () => {
    await check('tbos-grup-panjang', <TbosGroupReportDocument report={tbos} />, ['Tim Sintetis 16', 'AKHIR CATATAN'], tbos.program.title);
  }, 60000);
});
