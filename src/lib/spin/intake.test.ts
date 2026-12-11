import { describe,it,expect,vi } from 'vitest';
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
vi.mock('server-only',()=>({}));
import { SPIN_DEFINITION,summaryHash,validateSpinAnswers,validateSpinWrite,spinInternalRules,spinNeeds } from './intake';
import { spinOptions,spinVisible,spinSummary,spinSanitize,SPIN_NOTICE_VERSION,type SpinAnswers } from './form';
import { buildSpinReport, readSpinReport, SPIN_CONSULTATION_TITLE } from './report';
import { spinQuestionnairePrograms } from './symptom-programs';
import { buildSpinRecommendationResult } from './recommendation';
import { SPIN_CATALOG } from './catalog';
import { renderSpinPDF } from './pdf';
export function completeAnswers():SpinAnswers {
 const a:SpinAnswers={};
 for(const f of SPIN_DEFINITION.fields){if(!spinVisible(f,a))continue;
  if(!f.required)continue;
  if(f.type==='text')a[f.key]='Contoh kebutuhan kerja yang ingin diperbaiki.';
  else if(f.type==='number')a[f.key]=20;
  else {const options=spinOptions(f,a);a[f.key]=f.type==='multi'?[options[0].value]:options[0].value;}
 }
 return spinSanitize(SPIN_DEFINITION,{...a,countStatus:'known',participantCount:20,programScope:'one_team',problemCluster:'C8',symptoms:['S3'],effects:['E1'],barriers:['none'],priorEfforts:['P8'],approaches:['A1'],duration:'one',deliveryMode:'onsite',location:'Jakarta',facilities:'ready',desiredOutcome:'Rapat menghasilkan keputusan dan tindak lanjut yang jelas.'});
}
describe('SPIN public question and report contract',()=>{
 it('retains concrete benefits and examples when the respondent requests help defining targets',()=>{
  const a={...completeAnswers(),outcomeHelp:'help',benefits:['other','investment'],benefitOther:'Koordinasi lintas tim lebih lancar.',example:'Informasi antar unit sering berbeda.'};
  const needs=spinNeeds(a,'confirmed');expect(needs.outcomeBasis).toBe('benefits');
  expect(needs.evidence).toContainEqual({id:'Q06',text:a.example});
  expect(needs.evidence).toContainEqual({id:'Q14.other',text:a.benefitOther});
  expect(needs.evidence.some(e=>e.id==='Q13')).toBe(false);
  const selection=buildSpinRecommendationResult(needs,{matches:[{solutionCode:'SS-29',evidenceLinks:[{evidenceId:'Q06',objectiveId:'SS-29.LO01'},{evidenceId:'Q14.other',objectiveId:'SS-29.LO01'}]}]});
  const {publicReport:r}=buildSpinReport({id:'11111111-1111-4111-8111-111111111111',submittedAt:'2026-10-27T04:00:00Z',company:'Synthetic organization',answers:a,summary:spinSummary(SPIN_DEFINITION,a),status:'confirmed',selection});
  expect(r.exploration).toHaveLength(1);expect(r.solutions).toEqual([]);expect(r.investments).toEqual([]);
  expect(r.advisory?.reasons.join(' ')).toContain('Sasaran pengembangan akan dirumuskan bersama');
  expect(spinNeeds({...a,benefits:['unknown'],benefitOther:''},'confirmed').evidence.some(e=>e.id.startsWith('Q14'))).toBe(false);
 });
 it('keeps browser validation on the pinned public contract without a sibling checkout or server dependency',()=>{
  const source=readFileSync(new URL('./form.ts',import.meta.url),'utf8').replace(/\r/g,'');
  const contract=JSON.parse(readFileSync(new URL('./form.contract.json',import.meta.url),'utf8'));
  expect(contract).toMatchObject({name:'binahub-spin-public-form',version:1,normalization:'remove-carriage-returns'});
  expect(createHash('sha256').update(source).digest('hex')).toBe(contract.sha256);
  expect(source).not.toMatch(/^\s*import\s|\brequire\s*\(|\bprocess\.env|server-only|node:/m);
 });
 it('accepts a complete path and preserves confirmed raw source answers',()=>{const a=validateSpinAnswers(completeAnswers(),true);expect(spinSummary(SPIN_DEFINITION,a).outcome).toContain('Rapat');expect(summaryHash(a)).toHaveLength(64);});
 it('rejects unknown fields, bad options, exclusive combinations and sensitive free text',()=>{
 for(const a of [{...completeAnswers(),price:1},{...completeAnswers(),problemCluster:'C99'},{...completeAnswers(),effects:['E1','E8']},{...completeAnswers(),desiredOutcome:'Hubungi person@example.invalid'}])expect(()=>validateSpinAnswers(a,true)).toThrow();
 });
 it('removes stale conditional fields and validates mirrored benefits',()=>{
 const a=spinSanitize(SPIN_DEFINITION,{...completeAnswers(),deliveryMode:'online',venue:'outdoor',location:'Jakarta'});
 expect(a).not.toHaveProperty('venue');expect(a).not.toHaveProperty('location');
 expect(()=>validateSpinAnswers({...completeAnswers(),implications:['I1'],benefits:['I8']},true)).toThrow();
 });
 it('invalidates a summary only when its underlying answers change',()=>{
 const a=validateSpinAnswers(completeAnswers(),true),before=summaryHash(a);
 expect(summaryHash({...a,budget:'available'})).toBe(before);
 expect(summaryHash({...a,desiredOutcome:'Tujuan berubah.'})).not.toBe(before);
 const input={key:'a'.repeat(64),revision:0,answers:a,confirmation:{hash:before,status:'confirmed',corrections:{}}};
 expect(validateSpinWrite(input).summary).not.toBeNull();
 expect(()=>validateSpinWrite({...input,answers:{...a,desiredOutcome:'Tujuan berubah.'}})).toThrow('SPIN_SUMMARY_CHANGED');
 });
 it('keeps four signals independent and applies conservative rules instead of incorrect sample arithmetic',()=>{
 const a={...completeAnswers(),priority:'high',decisionRole:'sponsor',budget:'proposed',impactScope:'units'};
 expect(spinInternalRules(a,{status:'confirmed'})).toMatchObject({signalCount:4,leadTemperature:'hot'});
 expect(spinInternalRules({...a,barriers:['B2','B3']},{status:'confirmed'}).fitType).toBe('B');
 expect(spinInternalRules({...a,barriers:['B1','B2'],approaches:['A7']},{status:'confirmed'}).fitType).toBe('C');
 });
 it('keeps system/unclear cases unpriced, public output free of internal flags and commercial expiry',()=>{
 const a=completeAnswers(),needs=spinNeeds(a,'confirmed'),selection=buildSpinRecommendationResult(needs,{matches:[]});
 const result=buildSpinReport({id:'11111111-1111-4111-8111-111111111111',submittedAt:'2026-10-22T03:00:00Z',company:'Synthetic Company',answers:a,summary:spinSummary(SPIN_DEFINITION,a),status:'confirmed',selection});
 expect(result.publicReport.solutions).toEqual([]);
 expect(JSON.stringify(result.publicReport)).not.toMatch(/fitType|leadTemperature|pricingVersion|prepared_not_active|validity|expire|INTERNAL|{{/);
 expect(result.publicReport.taxNote).toBe('');
 });
 it('generates a PDF from the same strict public snapshot (not internal records)',async()=>{
 const a=completeAnswers(),selection=buildSpinRecommendationResult(spinNeeds(a,'confirmed'),{matches:[{solutionCode:'SS-29',evidenceLinks:[{evidenceId:'Q05',objectiveId:'SS-29.LO01'},{evidenceId:'Q13',objectiveId:'SS-29.LO01'}]}]});
 const {publicReport:r}=buildSpinReport({id:'11111111-1111-4111-8111-111111111111',submittedAt:'2026-10-22T03:00:00Z',company:'Synthetic Company',answers:a,summary:spinSummary(SPIN_DEFINITION,a),status:'confirmed',selection});
 expect(r.investments).toEqual([]);expect(r.solutions[0].outputs.length).toBeGreaterThan(0);
 expect(r.solutions[0].components.join(' ')).not.toMatch(/investasi standar|sub-brand|kompetensi inti|model harga/i);
 const buffer=await renderSpinPDF(r);expect(buffer.subarray(0,4).toString()).toBe('%PDF');
 if(process.env.SPIN_RENDER_SAMPLE==='true'){mkdirSync('.codex_tmp',{recursive:true});writeFileSync('.codex_tmp/spin-sample.pdf',buffer);}
 },15000);
 it('uses the Product Knowledge source for both historical and new program notes',()=>{
  const a=completeAnswers();
  const product=SPIN_CATALOG.modules[0];
  const selection=buildSpinRecommendationResult(spinNeeds(a,'confirmed'),{matches:[{
    solutionCode:product.code,
    evidenceLinks:['Q05','Q13'].map(evidenceId=>({evidenceId,objectiveId:product.objectives[0].id})),
  }]});
  const {publicReport}=buildSpinReport({id:'11111111-1111-4111-8111-111111111111',submittedAt:'2026-10-27T04:00:00Z',company:'Synthetic',answers:a,summary:spinSummary(SPIN_DEFINITION,a),status:'confirmed',selection});
  const program=publicReport.solutions[0];
  expect(program).toMatchObject({code:product.code,deliveryNote:product.note,outputs:product.outputs});
  const legacy={...publicReport,solutions:[{...program,deliveryNote:undefined}]};
  expect(readSpinReport(legacy).solutions[0].deliveryNote).toBe(product.note);
  expect(readSpinReport({...legacy,catalogVersion:'historical'}).solutions[0].deliveryNote).toBeUndefined();
 });
 it('separates processing and marketing consent, with indefinite retention notice',()=>{expect(SPIN_NOTICE_VERSION).toContain('indefinite');});
 it('keeps program benefits without disclosing prices', async () => {
  const answers = { ...completeAnswers(), participantCount: 35 };
  const matches = ['SS-29', 'SS-32'].map(solutionCode => ({
   solutionCode,
   evidenceLinks: ['Q05', 'Q13'].map(evidenceId => ({ evidenceId, objectiveId: solutionCode + '.LO01' })),
  }));
  const selection = buildSpinRecommendationResult(spinNeeds(answers, 'confirmed'), { matches });
  const { publicReport: report } = buildSpinReport({
   id: '11111111-1111-4111-8111-111111111111', submittedAt: '2026-11-28T03:00:00Z',
   company: 'Synthetic', answers, summary: spinSummary(SPIN_DEFINITION, answers), status: 'confirmed',
   selection, bookingUrl: 'https://cal.com/binahub/konsultasi',
  });
  expect(report.investments).toEqual([]);
  expect(report.exploration?.[0]).toMatchObject({ code: 'SS-32', outputs: expect.arrayContaining([expect.stringContaining('IDP')]) });
  expect(report.confirmations.join(' ')).not.toContain('Investasi Self-Development');
  expect((await renderSpinPDF(report)).subarray(0, 4).toString()).toBe('%PDF');
 }, 15_000);
 it('shows verified program options for system-barrier cases without promoting them to a priced offer',async()=>{
 const a={...completeAnswers(),barriers:['B1','B2','B3'],approaches:['A7']},needs=spinNeeds(a,'confirmed');
 const matches=['SS-06','SS-13','SS-15'].map(solutionCode=>({solutionCode,evidenceLinks:[{evidenceId:'Q05',objectiveId:solutionCode+'.LO01'},{evidenceId:'Q13',objectiveId:solutionCode+'.LO01'}]}));
 const selection=buildSpinRecommendationResult(needs,{matches});
 const {publicReport:r}=buildSpinReport({id:'11111111-1111-4111-8111-111111111111',submittedAt:'2026-10-27T04:00:00+00:00',company:'Contoh Organisasi - data sintetis',answers:a,summary:spinSummary(SPIN_DEFINITION,a),status:'confirmed',selection});
 expect(r.solutions).toEqual([]);expect(r.investments).toEqual([]);expect(r.exploration).toHaveLength(3);
 expect(r.advisory?.status).toBe('review_required');expect(r.advisory?.reasons.join(' ')).toContain('Pelatihan saja belum cukup');
 expect(r.exploration?.every(p=>p.competencies&&p.competencies.length>0)).toBe(true);
 expect(JSON.stringify(r)).not.toMatch(/SYSTEM_BARRIERS|confidence|aiCandidates|sourceText|sourceSha256|prepared_not_active/);
 const buffer=await renderSpinPDF(r);expect(buffer.subarray(0,4).toString()).toBe('%PDF');
 if(process.env.SPIN_RENDER_SAMPLE==='true'){mkdirSync('.codex_tmp',{recursive:true});writeFileSync('.codex_tmp/spin-review-sample.pdf',buffer);}
 },20000);
 it('uses selected symptoms for catalog consultation when no AI match is available',()=>{
 const a=completeAnswers(),needs=spinNeeds(a,'confirmed');
 const selection=buildSpinRecommendationResult(needs,{matches:[]},'AI_MATCH_UNAVAILABLE');
 const {publicReport:r}=buildSpinReport({id:'11111111-1111-4111-8111-111111111111',submittedAt:'2026-10-27T04:00:00Z',company:'Synthetic',answers:a,summary:spinSummary(SPIN_DEFINITION,a),status:'confirmed',selection});
 expect(r.advisory?.status).toBe('review_required');
 expect(r.solutions).toEqual([]);
 expect(r.exploration).toEqual([expect.objectContaining({
   code:'SS-29', consultationFocus:expect.any(String), evidence:[],
 })]);
 expect(r.investments).toEqual([]);
 });
 it('offers catalog options for every named challenge when the symptom is unknown',()=>{
  const clusters=SPIN_DEFINITION.fields.find(field=>field.key==='problemCluster')!.options!;
  for(const {value} of clusters.filter(option=>/^C(?:[1-9]|1[01])$/.test(option.value))){
   const options=spinQuestionnairePrograms({...completeAnswers(),problemCluster:value,symptoms:['unknown'],benefits:['unknown']});
   expect(options[0]).toMatchObject({field:'problemCluster',program:{code:expect.stringMatching(/^SS-\d{2}$/)}});
  }
 });
 it('uses a concrete benefit or impact when the client cannot name the challenge',()=>{
  const a={...completeAnswers(),problemCluster:'C0',symptoms:['unknown']};
  expect(spinQuestionnairePrograms({...a,benefits:['I6']})[0]).toMatchObject({field:'benefits',program:{code:'SS-31'}});
  expect(spinQuestionnairePrograms({...a,benefits:['unknown'],effects:['E6']})[0]).toMatchObject({field:'effects',program:{code:'SS-05'}});
  expect(spinQuestionnairePrograms({...a,problemCluster:'C8',symptoms:['S3'],benefits:['I6']},{problem:'Edited challenge'})[0].program.code).toBe('SS-31');
 });
 it('preserves written descriptions for other challenges as match evidence',()=>{
  const a={...completeAnswers(),problemCluster:'other',problemOther:'Risiko operasional perlu dipetakan.',symptoms:['other'],symptomOther:'Insiden berulang belum dianalisis.'};
  expect(spinNeeds(a,'confirmed').evidence).toEqual(expect.arrayContaining([
   {id:'Q04.other',text:a.problemOther}, {id:'Q05.other',text:a.symptomOther},
  ]));
 });
 it('directs a report with no supported program to consultation, including legacy reports',()=>{
 const a={...completeAnswers(),problemCluster:'C0',symptoms:['unknown'],outcomeHelp:'help',benefits:['unknown']};
 const selection=buildSpinRecommendationResult(spinNeeds(a,'confirmed'),{matches:[]});
 const {publicReport:r}=buildSpinReport({id:'11111111-1111-4111-8111-111111111111',submittedAt:'2026-10-27T04:00:00Z',company:'Synthetic',answers:a,summary:spinSummary(SPIN_DEFINITION,a),status:'confirmed',selection});
 expect(r.advisory?.status).toBe('clarification_needed');
 expect(r.solutions).toEqual([]);
 expect(r.exploration).toEqual([]);
 expect(r.advisory?.title).toBe(SPIN_CONSULTATION_TITLE);
 expect(r.developmentOptions).toBeUndefined();
 const legacy=readSpinReport({...r,advisory:undefined,developmentOptions:[{title:'Diagnosis Tim/Organisasi',description:'Old option'}]});
 expect(legacy.developmentOptions).toBeUndefined();
 expect(legacy.advisory?.title).toBe(SPIN_CONSULTATION_TITLE);
 });
});
