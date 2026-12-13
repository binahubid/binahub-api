import 'server-only';
import { createHmac, randomBytes } from 'node:crypto';
import { Resend } from 'resend';
import { generateSpinExecutiveSummary } from './executive-summary';
import { diagnosticBookingUrl } from '@/lib/diagnostic-booking';
import { proposalEmailSender } from '@/lib/email-identities';
import { createServerSupabase } from '@/lib/supabase';
import { resolvePublicAppUrl } from '@/lib/public-app-url';
import { renderApprovedOutreachHtml } from '@/lib/email-template-renderer';
import { spinRPC } from './http';
import { SPIN_DEFINITION, SpinError, spinHash, spinConfirmedNeeds, validateSpinAnswers } from './intake';
import { prepareSpinRecommendation } from './service';
import { buildSpinReport, SPIN_CONSULTATION_TITLE, SpinReportSchema } from './report';
import { renderSpinPDF } from './pdf';
import { type SpinAnswers } from './form';

export function spinConfigured() {
 return Boolean(process.env.PROPOSAL_LINK_SECRET && process.env.PROPOSAL_LINK_SECRET.length >= 32
  && process.env.RESEND_API_KEY?.trim());
}
export const spinRandomKey=()=>randomBytes(32).toString('hex');
export function spinLinkKey(job:string) {
 if(!process.env.PROPOSAL_LINK_SECRET||process.env.PROPOSAL_LINK_SECRET.length<32)throw new SpinError('SPIN_SETUP_REQUIRED');
 return createHmac('sha256',process.env.PROPOSAL_LINK_SECRET).update('spin/report-link/v1/'+job).digest('hex');
}
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
function spinResultUrl(origin: string, submissionId: string, linkId: string, key: string) {
  const url = new URL('/discovery/result', resolvePublicAppUrl(origin));
  url.searchParams.set('id', submissionId);
  url.hash = new URLSearchParams({ link: linkId, access: key }).toString();
  return url.toString();
}

function spinIndicativeUrl(reportUrl: string) {
  const url = new URL(reportUrl);
  url.searchParams.set('view', 'indicative');
  return url.toString();
}

export async function spinPDFIndicativeUrl(submissionId: string) {
  if (!process.env.PROPOSAL_LINK_SECRET || process.env.PROPOSAL_LINK_SECRET.length < 32) return;
  const { data, error } = await createServerSupabase().from('spin_mail_jobs')
    .select('id,app_origin,link_hash')
    .eq('submission_id', submissionId)
    .eq('status', 'sent')
    .gt('link_until', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data?.app_origin || !data.link_hash) return;
  const key = spinLinkKey(data.id);
  if (spinHash(key) !== data.link_hash) return;
  return spinIndicativeUrl(spinResultUrl(data.app_origin, submissionId, data.id, key));
}

type SpinEmailMode = 'recommendation' | 'consultation' | 'legacy-mapping';
export function spinEmail(name: string, url: string, bookingUrl = diagnosticBookingUrl(), mode: SpinEmailMode = 'recommendation') {
 const preliminary = spinIndicativeUrl(url);
 const consultation = mode === 'consultation';
 return renderApprovedOutreachHtml(
  '<h1 style="font-size:25px;color:#0B2C6B;margin:0 0 16px">' +
  (consultation ? 'Konsultasikan kebutuhan pengembangan tim Anda' : 'Rekomendasi program pengembangan') + '</h1>' +
  '<p>Yth. Bapak/Ibu ' + escape(name) + ',</p>' +
  '<p>Terima kasih telah menjelaskan kebutuhan tim Anda. ' +
  (mode === 'legacy-mapping'
    ? 'Laporan terlampir merangkum kebutuhan tim dan menawarkan dua langkah awal untuk menentukan prioritas pengembangan.'
    : consultation
      ? 'Ringkasan kebutuhan Anda terlampir. Jadwalkan konsultasi untuk menyepakati prioritas tim dan menentukan langkah pengembangan yang sesuai.'
      : 'Rekomendasi awal terlampir merangkum kebutuhan, program yang relevan, dan hal yang perlu dibahas sebelum pelaksanaan.') +
  '</p>' +
  '<p><a style="display:inline-block;margin:6px 12px 6px 0;padding:11px 16px;background:#0B2C6B;color:white;border-radius:5px;text-decoration:none;font-weight:700" href="' +
  escape(consultation ? bookingUrl : url) + '">' + (consultation ? 'Janji Temu' : 'Baca rekomendasi') + '</a>' +
  (consultation ? '<a style="display:inline-block;margin:6px 0;color:#0B2C6B" href="' + escape(url) + '">Baca ringkasan kebutuhan</a></p>'
    : '<a style="display:inline-block;margin:6px 0;padding:11px 16px;border:1px solid #0B2C6B;border-radius:5px;text-decoration:none;color:#0B2C6B;font-weight:700" href="' + escape(preliminary) + '">Preliminary Proposal</a>' +
      '<a style="display:inline-block;margin:6px 8px;padding:11px 16px;border:1px solid #0B2C6B;border-radius:5px;text-decoration:none;color:#0B2C6B;font-weight:700" href="' + escape(bookingUrl) + '">' + 'Janji Temu</a></p>') +
  '<p style="font-size:13px;color:#405779">Tautan pribadi dapat dibuka kembali selama satu bulan sejak pengisian.</p><p>Salam hangat,<br><strong>Tim BinaHub</strong></p>',
 );
}
type Work={id:string;lease:string;answers:SpinAnswers;summary:{situation:string;problem:string;impact:string;outcome:string};confirmation:{status:'confirmed'|'edited'|'supplemented';corrections?:Parameters<typeof buildSpinReport>[0]['corrections']};contact:{name:string;email:string;company:string};submitted_at:string};
type Mail={id:string;submission_id:string;lease:string;recipient:string;from_address:string;app_origin:string;name:string;report:unknown;link_hash:string|null};
export async function processSpinWork(id?:string) {
 if(!spinConfigured())return {processed:false,status:'setup_required'};
 const row=await spinRPC('spin_claim',{p_id:id||null}) as Work|null;
 let stage='answers';
 if(row)try {
   const answers=validateSpinAnswers(row.answers,true),needs=spinConfirmedNeeds(answers,row.confirmation,row.summary);
   stage='analysis';
   const [selection, executiveSummary] = await Promise.all([
     prepareSpinRecommendation(needs,true),
     row.confirmation.status === 'confirmed' ? generateSpinExecutiveSummary(answers) : Promise.resolve(undefined),
   ]);
   // Report options may come from validated matches, selected symptoms, or needs mapping.
   stage='report';
   const report=buildSpinReport({id:row.id,submittedAt:row.submitted_at,company:row.contact.company,answers,summary:row.summary,status:row.confirmation.status,corrections:row.confirmation.corrections,selection,executiveSummary,bookingUrl:diagnosticBookingUrl()});
   stage='persist';
   if(await spinRPC('spin_finish',{p_id:row.id,p_lease:row.lease,p_report:report.publicReport,p_internal:report.internal,p_error:null})!==true)throw new Error('LEASE_LOST');
 }catch{
   // Stage only: never log contact, answers, links, model output or raw errors.
   console.error('[SPIN] PROCESSING_RETRY stage='+stage);
   await spinRPC('spin_finish',{p_id:row.id,p_lease:row.lease,p_report:null,p_internal:null,p_error:'SPIN_PROCESSING_RETRY'});
   return {processed:true,status:'pending'};
 }
 return processSpinMail(id);
}
export async function processSpinMail(id?:string) {
 if(!spinConfigured())return {processed:false,status:'setup_required'};
 const mail=await spinRPC('spin_claim_mail',{p_id:id||null,p_from:proposalEmailSender(),p_origin:resolvePublicAppUrl()}) as Mail|null;
 if(!mail)return {processed:false};
 let accepted=false;
 try{
  const report=SpinReportSchema.parse(mail.report),key=spinLinkKey(mail.id),hash=spinHash(key);
  if(mail.link_hash&&mail.link_hash!==hash)throw new SpinError('SPIN_SETUP_REQUIRED');
  const url=spinResultUrl(mail.app_origin,mail.submission_id,mail.id,key);
  const preliminary=spinIndicativeUrl(url);
  const rendered=await renderSpinPDF(report,preliminary);
  const frozenPDF=await spinRPC('spin_prepare_mail',{p_id:mail.id,p_lease:mail.lease,p_hash:hash,p_pdf:rendered.toString('base64')});
  if(typeof frozenPDF!=='string')throw new Error('LEASE_LOST');
  const pdf=Buffer.from(frozenPDF,'base64');
  const bookingUrl=diagnosticBookingUrl();
  const consultationOnly=!report.solutions.length&&!report.exploration?.length;
  // Keep the original payload if a previous release already froze the delivery.
  const legacy=Boolean(mail.link_hash)&&report.advisory?.title!==SPIN_CONSULTATION_TITLE;
  const mode:SpinEmailMode=legacy&&report.developmentOptions?.length?'legacy-mapping'
    : consultationOnly&&!legacy?'consultation':'recommendation';
  const text=mode==='consultation'
    ? 'Yth. Bapak/Ibu '+mail.name+', ringkasan kebutuhan tim Anda terlampir.\nJanji Temu: '+bookingUrl+'\nBaca ringkasan kebutuhan: '+url
    : 'Yth. Bapak/Ibu '+mail.name+', rekomendasi awal Anda terlampir. Baca rekomendasi: '+url+'\nPreliminary Proposal: '+preliminary+'\nJanji Temu: '+bookingUrl;
  const response=await new Resend(process.env.RESEND_API_KEY).emails.send({
   from:mail.from_address,to:mail.recipient,subject:mode==='consultation'
    ? 'Konsultasi kebutuhan pengembangan tim — BinaHub' : 'Rekomendasi pengembangan organisasi Anda — BinaHub',
   html:spinEmail(mail.name,url,bookingUrl,mode),text,
   attachments:[{filename:'BinaHub-Rekomendasi-Pengembangan.pdf',content:pdf}],tags:[{name:'category',value:'spin_discovery'}],
  },{idempotencyKey:'spin-report-'+mail.id});
  if(response.error||!response.data?.id)throw new Error('SEND_FAILED');
  accepted=true;
  if(await spinRPC('spin_finish_mail',{p_id:mail.id,p_lease:mail.lease,p_provider:response.data.id})!==true)throw new Error('LEASE_LOST');
  return {processed:true,status:'sent'};
 }catch{
  // Stable body/sender/origin/link and key for retries within 23h. No recipient/provider details logged.
  if(!accepted)await spinRPC('spin_finish_mail',{p_id:mail.id,p_lease:mail.lease,p_provider:null});
  console.error('[SPIN] EMAIL_RETRY');
  return {processed:true,status:'pending'};
 }
}
export async function spinAvailability(){
 if(!spinConfigured())return false;
 const {error}=await createServerSupabase().from('spin_submissions').select('id').limit(0);
 return !error&&SPIN_DEFINITION.fields.length>0;
}
