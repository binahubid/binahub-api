import { z } from 'zod';
import { SPIN_CATALOG, type SpinCatalogModule } from './catalog';
import { SPIN_PRICE_VERSION } from './commercial';
import { SPIN_DEFINITION, SpinError, spinInternalRules } from './intake';
import { spinLabel, type SpinAnswers } from './form';
import { buildSpinRecommendationResult } from './recommendation';
import { spinQuestionnairePrograms } from './symptom-programs';

import { signatureDailyPricing } from '@/lib/signature-pricing';

const solutionSchema=z.object({code:z.string(),name:z.string(),descriptor:z.string().optional(),serviceBrand:z.string().optional(),capacity:z.string().optional(),coreCompetencies:z.array(z.string()).optional(),supportingCompetencies:z.array(z.string()).optional(),format:z.string().nullable().optional(),duration:z.string().optional(),audience:z.string().nullable().optional(),objectives:z.array(z.string()).optional(),components:z.array(z.string()),outputs:z.array(z.string()),
 competencies:z.array(z.string()).optional(),deliveryNote:z.string().nullable().optional(),specialProgram:z.boolean().optional(),consultationFocus:z.string().optional(),evidence:z.array(z.object({need:z.string(),objective:z.string()}).strict())}).strict();
export const SpinReportSchema=z.object({version:z.literal('spin-report-v3-v1'),reference:z.string(),issuedAt:z.string().datetime({offset:true}).transform(value=>new Date(value).toISOString()),company:z.string().max(150),
  summary:z.object({situation:z.string(),problem:z.string(),impact:z.string(),outcome:z.string()}).strict(),
  executiveSummary:z.string().max(850).optional(),
  needDetails:z.partialRecord(z.enum(['situation','problem','impact','outcome']),z.array(z.object({label:z.string(),text:z.string()}).strict())).optional(),
  snapshot:z.array(z.object({label:z.string(),value:z.string()}).strict()),
  solutions:z.array(solutionSchema).max(3),
  catalogVersion:z.string().optional(),
  dictionaryVersion:z.string().optional(),
  exploration:z.array(solutionSchema).max(3).optional(),
  developmentOptions:z.array(z.object({title:z.string(),description:z.string()}).strict()).min(1).max(2).optional(),
  advisory:z.object({status:z.enum(['recommended','review_required','clarification_needed','temporarily_unavailable']),
   title:z.string(),description:z.string(),reasons:z.array(z.string())}).strict().optional(),
  investments:z.array(z.object({name:z.string(),baseAmountIdr:z.number().int().positive().nullable(),extraParticipantDayIdr:z.number().int().positive().optional(),dayRateCapacity:z.number().int().positive().optional(),duration:z.string(),capacity:z.string(),included:z.array(z.string()),note:z.string()}).strict()).max(3),
  confirmations:z.array(z.string()),nextStep:z.string(),bookingUrl:z.string().url().nullable(),
  taxNote:z.string(),disclaimer:z.string(),
}).strict();
export type SpinReport=z.infer<typeof SpinReportSchema>;
const reportNeedGroups = [
  { key: 'situation', label: 'Konteks', fields: [
    ['industry', 'Sektor usaha', 'Sektor usaha yang dicatat adalah '],
    ['orgSize', 'Skala organisasi', 'Skala organisasi yang dipilih adalah '],
    ['trigger', 'Latar belakang kebutuhan', 'Kebutuhan ini muncul karena '],
    ['audienceGroups', 'Sasaran peserta', 'Peserta yang dituju mencakup '],
    ['participantCount', 'Jumlah peserta', 'Jumlah peserta yang direncanakan adalah '],
  ] },
  { key: 'problem', label: 'Tantangan & Upaya', fields: [
    ['problemCluster', 'Tantangan utama', 'Tim melaporkan tantangan terkait '],
    ['symptoms', 'Kondisi yang diamati', 'Kondisi yang diamati meliputi '],
    ['example', 'Contoh spesifik', 'Contoh yang disampaikan adalah '],
    ['priorEfforts', 'Upaya yang sudah dicoba', 'Upaya yang sudah dicoba mencakup '],
    ['priorOutcome', 'Hasil dari upaya tersebut', 'Hasil dari upaya tersebut adalah '],
    ['barriers', 'Hambatan yang masih dihadapi', 'Hambatan yang masih dihadapi mencakup '],
  ] },
  { key: 'impact', label: 'Dampak', fields: [
    ['effects', 'Dampak yang dirasakan', 'Dampak yang dirasakan meliputi '],
    ['implications', 'Risiko bila berlanjut', 'Klien mengkhawatirkan '],
    ['impactScope', 'Cakupan dampak', 'Cakupan dampak yang dilaporkan adalah '],
    ['impactFrequency', 'Frekuensi dampak', 'Frekuensi dampak yang dilaporkan adalah '],
  ] },
  { key: 'outcome', label: 'Hasil yang Diharapkan', fields: [
    ['desiredOutcome', 'Sasaran pengembangan', 'Hasil yang diharapkan adalah '],
    ['benefits', 'Manfaat yang diprioritaskan', 'Manfaat yang diprioritaskan meliputi '],
    ['successMeasures', 'Indikator keberhasilan', 'Kemajuan dapat diamati melalui '],
  ] },
] as const;

type SpinNeedKey = typeof reportNeedGroups[number]['key'];
type SpinNeedItem = { label: string; text: string };

export function cleanSpinPunctuation(text: string) {
  return text.trim().replace(/\.\s*([,;])/g, '$1');
}

export function spinReportNeeds(report: SpinReport): Array<{ label: string; items: SpinNeedItem[] }> {
  return reportNeedGroups.map(({ key, label, fields }) => {
    const saved = report.needDetails?.[key];
    if (saved?.length) return { label, items: saved };
    const text = cleanSpinPunctuation(report.summary[key]);
    // Older reports stored prose and selections together. Recognize known field boundaries.
    const titles: string[] = fields.map(([, , intro]) => intro);
    if (key === 'outcome') titles.push('Sasaran pengembangan akan dibahas bersama konsultan');
    const legacy = text.split(new RegExp('(?<=[.!?])\\s+(?=' + titles.join('|') + ')'));
    const items = legacy.flatMap(value => value.split(' · ')).filter(Boolean).map(value => {
      const field = fields.find(([, , intro]) => value.startsWith(intro));
      return {
        label: field?.[1] ?? (value.startsWith('Sasaran pengembangan akan dibahas') ? 'Sasaran pengembangan' : 'Keterangan'),
        text: field ? value.slice(field[2].length) : value,
      };
    });
    return { label, items: items.length ? items : [{ label: 'Keterangan', text: 'Belum disampaikan.' }] };
  });
}

function buildSpinNeedDetails(answers: SpinAnswers, corrections?: Partial<Record<SpinNeedKey, string>>, status?: 'confirmed' | 'edited' | 'supplemented') {
  return Object.fromEntries(reportNeedGroups.map(({ key, fields }) => {
    const correction = corrections?.[key]?.trim();
    if (status === 'edited' && correction) return [key, [{ label: 'Keterangan klien', text: cleanSpinPunctuation(correction) }]];
    const items: SpinNeedItem[] = fields.flatMap(([answerKey, label]) => {
      if (answerKey === 'desiredOutcome' && answers.outcomeHelp === 'help') {
        return [{ label, text: 'Akan dirumuskan bersama konsultan.' }];
      }
      if (answers[answerKey] == null) return [];
      const text = cleanSpinPunctuation(spinLabel(SPIN_DEFINITION, answers, answerKey));
      return text ? [{ label, text }] : [];
    });
    if (status === 'supplemented' && correction) items.push({ label: 'Tambahan dari klien', text: cleanSpinPunctuation(correction) });
    return [key, items];
  })) as Record<SpinNeedKey, SpinNeedItem[]>;
}

export function makeSpinExecutiveSummary(summary: SpinReport['summary']) {
  return [summary.problem, summary.impact, summary.outcome].map(section => {
    const first = cleanSpinPunctuation(section).split(/(?<=[.!?])\s+/)[0]?.replaceAll(';', ',') || '';
    if (first.length <= 225) return !first || /[.!?…]$/.test(first) ? first : first + '.';
    return first.slice(0, 224).replace(/\s+\S*$/, '') + '\u2026';
  }).filter(Boolean).join(' ');
}

export function makeSpinIndicativeReport(report: SpinReport) {
  const programs = [...report.solutions, ...(report.exploration ?? [])];
  return {
    ...report, investments: programs.map(program => {
      const item = SPIN_CATALOG.modules.find(item => item.code === program.code);
      const price = item ? signatureDailyPricing(item) : null;
      return {
        name: program.name,
        baseAmountIdr: price?.dailyRateIdr ?? null,
        extraParticipantDayIdr: price?.additionalParticipantRateIdr,
        dayRateCapacity: price?.includedParticipants,
        duration: item?.duration ?? 'Dibahas bersama konsultan',
        capacity: item?.capacity ?? 'Dibahas bersama konsultan',
        included: price ? ['Trainer/fasilitator', 'Modul pelatihan'] : [],
        note: price ? 'Tarif dasar per hari. Cakupan dan biaya tambahan dibahas saat konsultasi.'
          : 'Biaya disusun setelah ruang lingkup program dibahas bersama.',
      };
    }),
  };
}
export const SPIN_CONSULTATION_TITLE = 'Konsultasikan kebutuhan Anda dengan tim BinaHub';

function consultationAdvisory(reasons: string[] = []) {
  return {
    status: 'clarification_needed' as const,
    title: SPIN_CONSULTATION_TITLE,
    description: 'Dalam konsultasi, kita akan menyepakati prioritas tim dan memilih langkah pengembangan yang sesuai.',
    reasons,
  };
}

export function readSpinReport(value: unknown): SpinReport {
  const parsed = SpinReportSchema.safeParse(value);
  if (!parsed.success) throw new SpinError('SPIN_INVALID_REPORT');
  const report = parsed.data;
  if (!report.solutions.length && !report.exploration?.length) {
    return { ...report, developmentOptions: undefined, advisory: consultationAdvisory(report.advisory?.reasons) };
  }
  if (report.catalogVersion !== SPIN_CATALOG.catalogVersion) return report;
  const withCatalogDetails = (program: SpinReport['solutions'][number]) => {
    if (program.deliveryNote !== undefined && program.specialProgram !== undefined) return program;
    const source = SPIN_CATALOG.modules.find(item => item.code === program.code);
    if (!source) return program;
    return {
      ...program,
      deliveryNote: program.deliveryNote === undefined ? source.note : program.deliveryNote,
      specialProgram: program.specialProgram ?? source.specialProgram,
    };
  };
  return { ...report, solutions: report.solutions.map(withCatalogDetails), exploration: report.exploration?.map(withCatalogDetails) };
}

function catalogSolution(product: SpinCatalogModule) {
  return {
    code: product.code, name: product.name, descriptor: product.descriptor, serviceBrand: product.serviceBrand,
    capacity: product.capacity, coreCompetencies: product.core, supportingCompetencies: product.secondary,
    format: product.format, duration: product.duration, audience: product.audience,
    objectives: product.objectives.map(item => item.text), components: product.content, outputs: product.outputs,
    competencies: [...product.core, ...product.secondary], deliveryNote: product.note, specialProgram: product.specialProgram,
  };
}
export function buildSpinReport(input:{id:string;submittedAt:string;company:string;answers:SpinAnswers;summary:{situation:string;problem:string;impact:string;outcome:string};status:'confirmed'|'edited'|'supplemented';selection:ReturnType<typeof buildSpinRecommendationResult>;bookingUrl?:string;executiveSummary?:string;corrections?:Parameters<typeof spinQuestionnairePrograms>[1]}) {
  const {answers:a,selection}=input, rules=spinInternalRules(a,{status:input.status});
  const label=(k:string)=>spinLabel(SPIN_DEFINITION,a,k);
  const detail = (key: string) => a[key] == null ? '' : cleanSpinPunctuation(label(key)).replace(/[.]+$/, '');
  const sentence = (key: string, intro: string) => detail(key) ? intro + detail(key) + '.' : '';
  const paragraph = (...parts: string[]) => parts.filter(Boolean).join(' ');
  const summary = input.status !== 'confirmed' ? input.summary : {
    situation: paragraph(
      sentence('industry', 'Sektor usaha yang dicatat adalah '),
      sentence('orgSize', 'Skala organisasi yang dipilih adalah '),
      sentence('trigger', 'Kebutuhan ini muncul karena '),
      sentence('audienceGroups', 'Peserta yang dituju mencakup '),
      sentence('participantCount', 'Jumlah peserta yang direncanakan adalah '),
    ) || input.summary.situation,
    problem: paragraph(
      sentence('problemCluster', 'Tim melaporkan tantangan terkait '),
      sentence('symptoms', 'Kondisi yang diamati meliputi '),
      sentence('example', 'Contoh yang disampaikan adalah '),
      sentence('priorEfforts', 'Upaya yang sudah dicoba mencakup '),
      sentence('priorOutcome', 'Hasil dari upaya tersebut adalah '),
      sentence('barriers', 'Hambatan yang masih dihadapi mencakup '),
    ) || input.summary.problem,
    impact: paragraph(
      sentence('effects', 'Dampak yang dirasakan meliputi '),
      sentence('implications', 'Klien mengkhawatirkan '),
      sentence('impactScope', 'Cakupan dampak yang dilaporkan adalah '),
      sentence('impactFrequency', 'Frekuensi dampak yang dilaporkan adalah '),
    ) || input.summary.impact,
    outcome: paragraph(
      a.outcomeHelp === 'help' ? 'Sasaran pengembangan akan dibahas bersama konsultan.'
        : sentence('desiredOutcome', 'Hasil yang diharapkan adalah '),
      sentence('benefits', 'Manfaat yang diprioritaskan meliputi '),
      sentence('successMeasures', 'Kemajuan dapat diamati melalui '),
    ) || input.summary.outcome,
  };
  const blocked=!['A','B'].includes(rules.fitType)||rules.confidence==='low';
  const matches = selection.publicReportDraft.recommendations;
  const viaCatalog = selection.internalConsultant.consultationReasons.includes('CATALOG_FALLBACK');
  const structured = !matches.length || viaCatalog
    ? spinQuestionnairePrograms(a, input.status === 'edited' ? input.corrections : undefined) : [];
  // Specific symptoms take precedence over keyword overlap. A broader choice can fill in when neither finds an option.
  const questionnaireOptions = structured.filter(option => !matches.length || option.field === 'symptoms')
    .map(({ program, focus }) => ({ ...catalogSolution(program), consultationFocus: focus, evidence: [] }));
  const allCandidates = questionnaireOptions.length ? [] : matches;
  const candidates=blocked?[]:allCandidates.filter(program => !program.reviewReason);
  const exploration=blocked?allCandidates:allCandidates.filter(program => program.reviewReason);
  const hasPrograms = allCandidates.length > 0 || questionnaireOptions.length > 0;
  const reasons:string[]=[];
  if(rules.fitType==='C')reasons.push('Hambatan proses, peran, alat, atau dukungan kerja perlu ditangani bersama pengembangan kompetensi. Pelatihan saja belum cukup.');
  if(rules.fitType==='D')reasons.push('Kebutuhan mencakup arah strategis, cakupan organisasi, atau kelompok peserta yang luas; penerapan program perlu dirancang bersama.');
  if(rules.fitType==='E')reasons.push(a.outcomeHelp==='help'&&!rules.conflicts.length
   ?'Sasaran pengembangan akan dirumuskan bersama. Opsi awal mengacu pada tantangan dan manfaat yang Anda harapkan.'
   :'Tantangan, sasaran, atau beberapa jawaban belum cukup selaras untuk menetapkan program secara pasti.');
  if (exploration.some(program => program.reviewReason === 'catalog_fallback')) {
    reasons.push('Katalog menunjukkan opsi awal yang perlu dikonfirmasi bersama konsultan.');
  }
  if (exploration.some(program => program.reviewReason === 'discovery')) {
    reasons.push('Bahas sasaran, peserta, dan ruang lingkup sebelum menetapkan program.');
  }
  if (exploration.some(program => program.reviewReason === 'leadership_audience')) {
    reasons.push('Coaching Skills for Leaders ditujukan bagi peserta yang bertanggung jawab mengembangkan anggota tim.');
  }
  if(input.status!=='confirmed')reasons.push('Koreksi atau tambahan pada ringkasan Anda menjadi bahan penyelarasan ruang lingkup bersama konsultan.');
  if(rules.conflicts.length)reasons.push('Prioritas, waktu, dampak, atau cakupan peserta perlu diselaraskan sebelum pelaksanaan.');
  const advisory=hasPrograms?{
    status:candidates.length?'recommended' as const:'review_required' as const,
    title:candidates.length?'Arah pengembangan yang direkomendasikan':'Opsi program untuk dibahas bersama',
    description:!candidates.length?'Program berikut memiliki kaitan dengan kebutuhan yang Anda sampaikan. Bahas kecocokan program dan urutan pelaksanaannya bersama konsultan.':'Program dipilih dengan menghubungkan kebutuhan dan hasil yang Anda harapkan dengan sasaran pembelajaran serta kompetensi yang dikembangkan.',reasons,
  }:consultationAdvisory(reasons);
  const confirmations:string[]=[];
  if(blocked||!candidates.length)confirmations.push('Perjelas kebutuhan dan ruang lingkup bersama konsultan sebelum menentukan program.');
  if(rules.fitType==='B')confirmations.push('Dukungan atasan dan kesempatan menerapkan pembelajaran perlu dibahas; pelatihan saja belum tentu mencukupi.');
  if(rules.fitType==='C')confirmations.push('Peran, proses, alat, atau dukungan kerja perlu ditinjau; pelatihan saja tidak dijanjikan menyelesaikan kondisi ini.');
  if(rules.conflicts.length)confirmations.push('Beberapa jawaban perlu diselaraskan bersama sebelum menetapkan ruang lingkup.');
  if(a.countStatus!=='known')confirmations.push('Jumlah peserta dan komposisi kelompok perlu dikonfirmasi.');
  if(!a.location||!a.dates)confirmations.push('Lokasi, jadwal, dan kesiapan pelaksanaan perlu dikonfirmasi.');
  const bookingUrl=input.bookingUrl&&/^https:\/\/(app\.)?cal\.com\//.test(input.bookingUrl)?input.bookingUrl:null;
  const toSolution=(c:typeof allCandidates[number])=>{
   const product=SPIN_CATALOG.modules.find(p=>p.code===c.solutionCode)!;
   return { ...catalogSolution(product), evidence: c.fitEvidence.map(e => ({ need: e.answer, objective: e.learningObjective })) };
  };
  return {publicReport:SpinReportSchema.parse({version:'spin-report-v3-v1',reference:input.id,issuedAt:input.submittedAt,company:input.company,summary,executiveSummary:input.executiveSummary || makeSpinExecutiveSummary(summary),needDetails:buildSpinNeedDetails(a,input.corrections,input.status),
    snapshot:[['Konteks','role'],['Bidang usaha','industry'],['Kelompok sasaran','audienceGroups'],['Peserta','participantCount'],['Upaya sebelumnya','priorEfforts'],['Hambatan','barriers'],['Konsekuensi yang dikhawatirkan','implications'],['Manfaat prioritas','benefits'],['Ukuran kemajuan','successMeasures']].map(([title,k])=>({label:title,value:label(k)})),
    catalogVersion:SPIN_CATALOG.catalogVersion,dictionaryVersion:SPIN_CATALOG.dictionaryVersion,
    solutions:candidates.map(toSolution),exploration:[...exploration.map(toSolution), ...questionnaireOptions],advisory,investments:[],
    confirmations:[...new Set(confirmations)],nextStep:label('nextStep'),bookingUrl,taxNote:'',
    disclaimer:'Dokumen ini adalah rekomendasi awal berdasarkan informasi responden, bukan diagnosis organisasi, asesmen psikometrik, jaminan hasil, atau penawaran final. Indikator, ruang lingkup, perlu divalidasi bersama. Hasil program juga dipengaruhi penerapan di pekerjaan, dukungan atasan, dan sistem kerja.'}),
    internal:{...selection.internalConsultant,...rules,
      // Candidate matches remain visible to consultants when public rules require review.
      aiCandidates:matches,
      catalogConsultationProgramCodes:questionnaireOptions.map(option => option.code),
      catalogVersion:SPIN_CATALOG.catalogVersion,pricingVersion:SPIN_PRICE_VERSION}};
}
