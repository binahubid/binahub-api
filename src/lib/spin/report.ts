import { z } from 'zod';
import { SPIN_CATALOG } from './catalog';
import { SPIN_PRICE_VERSION } from './commercial';
import { SPIN_DEFINITION, SpinError, spinInternalRules } from './intake';
import { spinLabel, type SpinAnswers } from './form';
import { buildSpinRecommendationResult } from './recommendation';

const solutionSchema=z.object({code:z.string(),name:z.string(),components:z.array(z.string()),outputs:z.array(z.string()),
 competencies:z.array(z.string()).optional(),evidence:z.array(z.object({need:z.string(),objective:z.string()}).strict())}).strict();
export const SpinReportSchema=z.object({version:z.literal('spin-report-v3-v1'),reference:z.string(),issuedAt:z.string().datetime({offset:true}).transform(value=>new Date(value).toISOString()),company:z.string().max(150),
  summary:z.object({situation:z.string(),problem:z.string(),impact:z.string(),outcome:z.string()}).strict(),
  snapshot:z.array(z.object({label:z.string(),value:z.string()}).strict()),
  solutions:z.array(solutionSchema).max(3),
  catalogVersion:z.string().optional(),
  dictionaryVersion:z.string().optional(),
  exploration:z.array(solutionSchema).max(3).optional(),
  advisory:z.object({status:z.enum(['recommended','review_required','clarification_needed','temporarily_unavailable']),
   title:z.string(),description:z.string(),reasons:z.array(z.string())}).strict().optional(),
  investments:z.array(z.object({name:z.string(),baseAmountIdr:z.number().int().positive().nullable(),duration:z.string(),capacity:z.string(),included:z.array(z.string()),note:z.string()}).strict()).max(3),
  confirmations:z.array(z.string()),nextStep:z.string(),bookingUrl:z.string().url().nullable(),
  taxNote:z.string(),disclaimer:z.string(),
}).strict();
export type SpinReport=z.infer<typeof SpinReportSchema>;
export function readSpinReport(value:unknown){const parsed=SpinReportSchema.safeParse(value);if(!parsed.success)throw new SpinError('SPIN_INVALID_REPORT');return parsed.data;}
export function buildSpinReport(input:{id:string;submittedAt:string;company:string;answers:SpinAnswers;summary:{situation:string;problem:string;impact:string;outcome:string};status:'confirmed'|'edited'|'supplemented';selection:ReturnType<typeof buildSpinRecommendationResult>;bookingUrl?:string}) {
  const {answers:a,selection}=input, rules=spinInternalRules(a,{status:input.status});
  const label=(k:string)=>spinLabel(SPIN_DEFINITION,a,k);
  const detail = (key: string) => a[key] == null ? '' : label(key).replace(/[.]+$/, '');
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
  const allCandidates=selection.publicReportDraft.recommendations;
  const candidates=blocked?[]:allCandidates.filter(program => !program.reviewReason);
  const exploration=blocked?allCandidates:allCandidates.filter(program => program.reviewReason);
  const reasons:string[]=[];
  if(rules.fitType==='C')reasons.push('Hambatan proses, peran, alat, atau dukungan kerja perlu ditangani bersama pengembangan kompetensi. Pelatihan saja belum cukup.');
  if(rules.fitType==='D')reasons.push('Kebutuhan mencakup arah strategis, cakupan organisasi, atau kelompok peserta yang luas; penerapan program perlu dirancang bersama.');
  if(rules.fitType==='E')reasons.push(a.outcomeHelp==='help'&&!rules.conflicts.length
   ?'Sasaran pengembangan akan dirumuskan bersama. Opsi awal mengacu pada tantangan dan manfaat yang Anda harapkan.'
   :'Tantangan, sasaran, atau beberapa jawaban belum cukup selaras untuk menetapkan program secara pasti.');
  if (exploration.some(program => program.reviewReason === 'discovery')) {
    reasons.push('Bahas sasaran, peserta, dan ruang lingkup sebelum menetapkan program.');
  }
  if (exploration.some(program => program.reviewReason === 'leadership_audience')) {
    reasons.push('Coaching Skills for Leaders ditujukan bagi peserta yang bertanggung jawab mengembangkan anggota tim.');
  }
  if(input.status!=='confirmed')reasons.push('Koreksi atau tambahan pada ringkasan Anda menjadi bahan penyelarasan ruang lingkup bersama konsultan.');
  if(rules.conflicts.length)reasons.push('Prioritas, waktu, dampak, atau cakupan peserta perlu diselaraskan sebelum pelaksanaan.');
  const aiUnavailable=selection.internalConsultant.consultationReasons.includes('AI_MATCH_UNAVAILABLE');
  const advisory=allCandidates.length?{
    status:candidates.length?'recommended' as const:'review_required' as const,
    title:candidates.length?'Arah pengembangan yang direkomendasikan':'Opsi program untuk dibahas bersama',
    description:!candidates.length?'Program berikut memiliki kaitan dengan kebutuhan yang Anda sampaikan. Bahas kecocokan program dan urutan pelaksanaannya bersama konsultan.':'Program dipilih dengan menghubungkan kebutuhan dan hasil yang Anda harapkan dengan sasaran pembelajaran serta kompetensi yang dikembangkan.',reasons,
  }:{status:aiUnavailable?'temporarily_unavailable' as const:'clarification_needed' as const,
    title:aiUnavailable?'Pencocokan program belum dapat diselesaikan':'Kebutuhan Anda perlu diperjelas',
    description:aiUnavailable?'Ringkasan kebutuhan Anda tetap tersedia. Tim BinaHub dapat membantu meninjau program yang sesuai.':'Belum ada program yang cukup didukung oleh informasi saat ini. Diskusi singkat akan membantu memperjelas sasaran dan memilih program yang sesuai.',reasons};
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
   return {code:c.solutionCode,name:c.name,components:product.content,outputs:product.outputs,competencies:[...product.core,...product.secondary],evidence:c.fitEvidence.map(e=>({need:e.answer,objective:e.learningObjective}))};
  };
  return {publicReport:SpinReportSchema.parse({version:'spin-report-v3-v1',reference:input.id,issuedAt:input.submittedAt,company:input.company,summary,
    snapshot:[['Konteks','role'],['Bidang usaha','industry'],['Kelompok sasaran','audienceGroups'],['Peserta','participantCount'],['Upaya sebelumnya','priorEfforts'],['Hambatan','barriers'],['Konsekuensi yang dikhawatirkan','implications'],['Manfaat prioritas','benefits'],['Ukuran kemajuan','successMeasures']].map(([title,k])=>({label:title,value:label(k)})),
    catalogVersion:SPIN_CATALOG.catalogVersion,dictionaryVersion:SPIN_CATALOG.dictionaryVersion,
    solutions:candidates.map(toSolution),exploration:exploration.map(toSolution),advisory,investments:[],
    confirmations:[...new Set(confirmations)],nextStep:label('nextStep'),bookingUrl,taxNote:'',
    disclaimer:'Dokumen ini adalah rekomendasi awal berdasarkan informasi responden, bukan diagnosis organisasi, asesmen psikometrik, jaminan hasil, atau penawaran final. Indikator, ruang lingkup, perlu divalidasi bersama. Hasil program juga dipengaruhi penerapan di pekerjaan, dukungan atasan, dan sistem kerja.'}),
    internal:{...selection.internalConsultant,...rules,
      // Candidate matches remain visible to consultants when public rules require review.
      aiCandidates:selection.publicReportDraft.recommendations,
      catalogVersion:SPIN_CATALOG.catalogVersion,pricingVersion:SPIN_PRICE_VERSION}};
}
