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
import { buildSpinReport, SpinReportSchema } from './report';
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
export function spinEmail(name: string, url: string, bookingUrl = diagnosticBookingUrl(), needsMapping = false) {
 const preliminary = url.replace('#', '&view=indicative#');
 const discussion = bookingUrl;
 return renderApprovedOutreachHtml(
  '<h1 style="font-size:25px;color:#0B2C6B;margin:0 0 16px">Rekomendasi program pengembangan</h1>' +
  '<p>Yth. Bapak/Ibu ' + escape(name) + ',</p>' +
  '<p>Terima kasih telah menjelaskan kebutuhan tim Anda. ' +
  (needsMapping
    ? 'Laporan terlampir merangkum kebutuhan tim dan menawarkan dua langkah awal untuk menentukan prioritas pengembangan.'
    : 'Rekomendasi awal terlampir merangkum kebutuhan, program yang relevan, dan hal yang perlu dibahas sebelum pelaksanaan.') +
  '</p>' +
  '<p><a style="display:inline-block;margin:6px 12px 6px 0;padding:11px 16px;background:#0B2C6B;color:white;border-radius:5px;text-decoration:none;font-weight:700" href="' + escape(url) + '">Baca rekomendasi</a>' +
  '<a style="display:inline-block;margin:6px 0;padding:11px 16px;border:1px solid #0B2C6B;border-radius:5px;text-decoration:none;color:#0B2C6B;font-weight:700" href="' + escape(preliminary) + '">Preliminary Proposal</a>' +
  '<a style="display:inline-block;margin:6px 8px;padding:11px 16px;border:1px solid #0B2C6B;border-radius:5px;text-decoration:none;color:#0B2C6B;font-weight:700" href="' + escape(discussion) + '">' + 'Janji Temu</a></p>' +
  '<p style="font-size:13px;color:#405779">Tautan pribadi dapat dibuka kembali selama satu bulan sejak pengisian.</p><p>Salam hangat,<br><strong>Tim BinaHub</strong></p>',
 );
}
type Work={id:string;lease:string;answers:SpinAnswers;summary:{situation:string;problem:string;impact:string;outcome:string};confirmation:{status:'confirmed'|'edited'|'supplemented'};contact:{name:string;email:string;company:string};submitted_at:string};
type Mail={id:string;submission_id:string;lease:string;recipient:string;from_address:string;app_origin:string;name:string;report:unknown;link_hash:string|null};
export async function processSpinWork(id?:string) {
 if(!spinConfigured())return {processed:false,status:'setup_required'};
 const row=await spinRPC('spin_claim',{p_id:id||null}) as Work|null;
 let stage='answers';
 if(row)try {
   const answers=validateSpinAnswers(row.answers,true),needs=spinConfirmedNeeds(answers,row.confirmation,row.summary);
   stage='analysis';
   const [selection, executiveSummary] = await Promise.all([
     prepareSpinRecommendation(needs),
     row.confirmation.status === 'confirmed' ? generateSpinExecutiveSummary(answers) : Promise.resolve(undefined),
   ]);
   // Report options may come from validated matches, selected symptoms, or needs mapping.
   stage='report';
   const report=buildSpinReport({id:row.id,submittedAt:row.submitted_at,company:row.contact.company,answers,summary:row.summary,status:row.confirmation.status,selection,executiveSummary,bookingUrl:diagnosticBookingUrl()});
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
  const url=mail.app_origin+'/discovery/result?id='+encodeURIComponent(mail.submission_id)+'#link='+mail.id+'&access='+key;
  const rendered=await renderSpinPDF(report);
  const frozenPDF=await spinRPC('spin_prepare_mail',{p_id:mail.id,p_lease:mail.lease,p_hash:hash,p_pdf:rendered.toString('base64')});
  if(typeof frozenPDF!=='string')throw new Error('LEASE_LOST');
  const pdf=Buffer.from(frozenPDF,'base64');
  const response=await new Resend(process.env.RESEND_API_KEY).emails.send({
   from:mail.from_address,to:mail.recipient,subject:'Rekomendasi pengembangan organisasi Anda — BinaHub',
   html:spinEmail(mail.name,url,diagnosticBookingUrl(),Boolean(report.developmentOptions?.length)),text:'Yth. Bapak/Ibu '+mail.name+', rekomendasi awal Anda terlampir. Baca rekomendasi: '+url+'\nPreliminary Proposal: '+url.replace('#','&view=indicative#')+'\nJanji Temu: '+diagnosticBookingUrl(),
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
