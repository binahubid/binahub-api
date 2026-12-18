import { after,NextRequest } from 'next/server';
import { z } from 'zod';
import { classifyInboundAttribution, compactInboundAttribution } from '@/lib/inbound-journey';
import { enforceRateLimit } from '@/lib/rate-limit';
import { referralAttribution } from '@/lib/referrals';
import { SpinKey,spinHash,summaryHash,validateSpinWrite } from '@/lib/spin/intake';
import { processSpinWork } from '@/lib/spin/worker';
import { spinBody,spinDraft,spinFailure,spinJson,spinRPC } from '@/lib/spin/http';
import { spinVerification,verifySpinSubmission } from '@/lib/spin/verification';
export const maxDuration=120;
type Context={params:Promise<{id:string}>};
export async function GET(req:NextRequest,ctx:Context){try{
 const id=z.uuid().parse((await ctx.params).id),key=SpinKey.parse(req.headers.get('authorization')?.replace(/^Bearer /,''));
 const limited=await enforceRateLimit(req,'spin-draft-read',300,3600);if(limited)return limited;
 const attempt=await spinRPC('spin_read_draft',{p_id:id,p_hash:spinHash(key)});
 return spinJson({success:true,attempt:spinDraft(attempt),...spinVerification(id)});
}catch(e){return spinFailure(e);}}
export async function PATCH(req:NextRequest,ctx:Context){try{
 const id=z.uuid().parse((await ctx.params).id),input=validateSpinWrite(await spinBody(req));
 const limited=await enforceRateLimit(req,'spin-draft-write',300,3600);if(limited)return limited;
 const { referralConsentCode,turnstileToken,challengeAnswer,journeyId,attribution: rawAttribution,...submission } = input.submit || {};
 if(input.submit)await verifySpinSubmission(id,{turnstileToken,challengeAnswer});
 const args={p_id:id,p_hash:spinHash(input.key),p_revision:input.revision,p_answers:input.answers,p_confirmation:input.confirmation,p_summary:input.summary,p_submit:input.submit ? submission : null};
 const referral = input.submit ? await referralAttribution(req, referralConsentCode) : null;
 const attempt = referral
   ? await spinRPC('referral_spin_write', { ...args, p_visit: referral.visitId, p_share: referral.share })
   : await spinRPC('spin_write', args);
 if(input.submit)after(async()=>{
   const attribution = compactInboundAttribution(rawAttribution ?? {});
   const record = spinRPC('record_inbound_form_submission', {
     p_kind:'spin', p_id:id, p_journey_id:journeyId ?? null, p_attribution:attribution, p_channel:classifyInboundAttribution(attribution),
   }).catch(() => console.warn('[Inbound Journey] SPIN submission tracking failed'));
   const process = processSpinWork(id).catch(() => console.error('[SPIN] RECOVERY_REQUIRED'));
   await Promise.all([record, process]);
 });
 return spinJson({success:true,attempt:spinDraft(attempt),summaryHash:summaryHash(input.answers)},input.submit?202:200);
}catch(e){return spinFailure(e);}}
