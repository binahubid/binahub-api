import React from 'react';
import { Document,Link,Page,Text,View,StyleSheet,renderToBuffer } from '@react-pdf/renderer';
import { type SpinReport,SpinReportSchema } from './report';
import { spinSummaryPoints } from './summary-points';
import { PDFHeader, PDFFooter, pdfStyles, pdfOverviewStyles as overview } from '../pdf-brand';
import { ProposalCoverPage } from '../proposal-cover';
import { ReportBanner, reportPage } from '../report-pdf';

const s=StyleSheet.create({
 page:reportPage,
 h:{...pdfStyles.h},sub:{...pdfStyles.sub},
 path:overview.path,pathCell:overview.cell,pathEnd:overview.cellAccent,
 label:{...overview.label,fontFamily:reportPage.fontFamily},status:{padding:13,backgroundColor:'#f1f5fb',borderRadius:5,marginBottom:20},
 note:{...pdfStyles.note,marginTop:6},section:{marginTop:20},
 row:overview.row,main:overview.main,aside:{...overview.aside,borderRadius:5},
 evidence:{marginBottom:10,fontSize:9.5},objective:{fontSize:8.5,color:'#526479',marginTop:5},tags:{fontSize:9,color:'#0b2c6b',marginTop:5},
 price:{fontSize:14,fontWeight:600,color:'#0b2c6b',marginBottom:10},line:{marginBottom:7},rule:{borderBottomWidth:1,borderBottomColor:'#dce4ef',paddingBottom:8,marginBottom:9},
 body:{marginBottom:8},snapshot:{marginBottom:10,width:'100%',fontSize:9.5},snapshots:{gap:6},small:{fontSize:8.5,color:'#526479'},
});
const footer=<PDFFooter label="BinaHub | Rekomendasi pengembangan organisasi"/>;
const brief=(value:string)=>value.length>220?value.slice(0,217).replace(/\s+\S*$/,'')+'...':value;
export function SpinPDF({report:r}:{report:SpinReport}){
 const programs=[...r.solutions,...(r.exploration||[])],review=!r.solutions.length&&programs.length>0;
 const reviewCodes=new Set((r.exploration||[]).map(program=>program.code));
 const advisory=r.advisory||{title:programs.length?'Arah pengembangan yang direkomendasikan':'Mari perjelas arah pengembangan Anda',description:programs.length?'Program berikut menghubungkan kebutuhan kerja dengan fokus pengembangan.':'Belum ada program yang ditetapkan. Gunakan ringkasan ini untuk memperjelas sasaran dan pendekatan bersama BinaHub.',reasons:[]};
 return <Document title="Rekomendasi Pengembangan Organisasi" author="BinaHub" creationDate={new Date(r.issuedAt)} modificationDate={new Date(r.issuedAt)}>
  <ProposalCoverPage title={["Rekomendasi", "Pengembangan", "Organisasi"]} client={r.company}
   issuedAt={r.issuedAt} reference={r.reference.slice(0,8).toUpperCase()}/>
  <Page size="A4" style={s.page}>
   <PDFHeader title="Rekomendasi pengembangan organisasi" meta={`${r.company} | ${new Date(r.issuedAt).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta'})} | Referensi ${r.reference.slice(0,8).toUpperCase()}`}/>
   <ReportBanner title="Ringkasan arah pengembangan" />
   <View style={s.path}>{[['Kebutuhan utama',r.summary.problem],['Dampak pada pekerjaan',r.summary.impact],['Hasil yang diharapkan',r.summary.outcome]].map(([label,value],index)=><View key={label} style={index===2?[s.pathCell,s.pathEnd]:s.pathCell}><Text style={s.label}>{label}</Text>{spinSummaryPoints(value).slice(0,3).map(point=><Text key={point} style={s.line}>- {brief(point)}</Text>)}{spinSummaryPoints(value).length>3&&<Text style={s.note}>Rincian lainnya pada bagian konteks kebutuhan.</Text>}</View>)}</View>
   <View style={s.status}><Text style={s.sub}>{advisory.title}</Text><Text>{advisory.description}</Text>{advisory.reasons.map(reason=><Text key={reason} style={s.note}>{reason}</Text>)}</View>
   <Text style={s.h}>{review?'Opsi program untuk konsultasi':'Program yang relevan'}</Text>
   {programs.length?programs.map(program=><View key={program.code} style={s.rule} wrap={false}><Text style={s.sub}>{program.code} | {program.name}</Text>{reviewCodes.has(program.code)&&!review&&<Text style={s.note}>Opsi untuk dibahas</Text>}{!!program.competencies?.length&&<Text style={s.tags}>{program.competencies.slice(0,3).join(' / ')}{program.competencies.length>3?' / dan '+(program.competencies.length-3)+' lainnya':''}</Text>}</View>):<Text style={s.body}>Belum ada program yang ditetapkan. Hubungi admin@binahub.id untuk membahas kebutuhan dan sasaran pengembangan.</Text>}
   <Text style={s.note}>Kompetensi merupakan fokus program, bukan hasil pengukuran. Rincian lengkap tersedia pada halaman berikutnya.</Text>{footer}
  </Page>
  {programs.map(program=>{
   const investment=r.investments.find(item=>item.name===program.name);
   const amount=investment?.baseAmountIdr;
   const discussion=r.bookingUrl||`mailto:admin@binahub.id?subject=${encodeURIComponent('Diskusi program '+program.name)}`;
   return <Page key={program.code} size="A4" style={s.page}>
   <PDFHeader title={program.name} meta={`${program.code} | ${reviewCodes.has(program.code)?'Opsi program untuk konsultasi':'Rekomendasi awal untuk '+r.company}`}/>
   <View style={s.row}><View style={s.main}><Text style={s.h}>Kenapa program ini relevan?</Text>{program.evidence.map((e,index)=><View key={index} style={s.evidence} wrap={false}><Text style={s.label}>Kebutuhan Anda</Text><Text>{e.need}</Text><Text style={s.objective}>Fokus pembelajaran: {e.objective}</Text></View>)}
    {!!program.competencies?.length&&<View style={s.section}><Text style={s.sub}>Kompetensi yang dikembangkan</Text><Text style={s.tags}>{program.competencies.join(' / ')}</Text><Text style={s.note}>Fokus program, bukan hasil pengukuran kompetensi.</Text></View>}
   </View><View style={s.aside}>
    {amount!=null && investment ? <>
     <Text style={s.sub}>Estimasi investasi</Text><Text style={s.price}>Rp{amount.toLocaleString('id-ID')}</Text>
     <Text style={s.line}>Durasi: {investment.duration}</Text><Text style={s.line}>Peserta: {investment.capacity}</Text>
     <Text style={s.line}>Termasuk {investment.included.join(' dan ')}.</Text><Text style={s.note}>{investment.note}</Text>
    </> : <>
     <Text style={s.sub}>Rancang program bersama BinaHub</Text>
     <Text style={s.line}>Mari bahas sasaran, peserta, dan cakupan yang sesuai dengan kebutuhan Anda.</Text>
     <Link src={discussion}>Diskusikan program ini</Link>
    </>}
   </View></View>
   {program.outputs.length>0&&<View style={s.section}><Text style={s.h}>Hasil yang dibawa pulang</Text>{program.outputs.map(text=><Text key={text} style={s.line}>- {text}</Text>)}</View>}
   {program.components.length>0&&<View style={s.section}><Text style={s.h}>Materi dan komponen program</Text>{program.components.map(text=><Text key={text} style={s.line}>- {text}</Text>)}</View>}{footer}
  </Page>;})}
  <Page size="A4" style={s.page}>
   <PDFHeader title="Rencana tindak lanjut" meta={`${r.company} | Persiapan pelaksanaan`}/>
   <ReportBanner title="Daftar persiapan" />
   <View style={s.row}><View style={s.main}><Text style={s.h}>Sebelum pelaksanaan</Text>{r.confirmations.map(text=><Text key={text} style={s.line}>- {text}</Text>)}{r.taxNote&&<Text style={s.note}>{r.taxNote}</Text>}</View><View style={s.aside}><Text style={s.sub}>Langkah berikutnya</Text><Text style={s.line}>1. Selaraskan sasaran dan prioritas.</Text><Text style={s.line}>2. Tentukan peserta, ruang lingkup, dan jadwal.</Text><Text style={s.line}>3. Finalisasi proposal dan pelaksanaan.</Text><Text style={s.note}>Preferensi Anda: {r.nextStep}</Text><Text style={s.note}>Hubungi admin@binahub.id</Text>{r.bookingUrl&&<Text style={s.note}>{r.bookingUrl}</Text>}</View></View>
   <View style={s.section}><Text style={s.h} minPresenceAhead={80}>Ringkasan dan rincian pengisian</Text></View>
   {[['Konteks',r.summary.situation],['Kebutuhan utama',r.summary.problem],['Dampak pada pekerjaan',r.summary.impact],['Hasil yang diharapkan',r.summary.outcome]].map(([label,value])=><View key={label} style={s.evidence}><Text style={s.label}>{label}</Text>{spinSummaryPoints(value).map(point=><Text key={point} style={s.line}>- {point}</Text>)}</View>)}
   <View style={s.snapshots}>{r.snapshot.map(row=><View key={row.label} style={s.snapshot} wrap={false}><Text style={s.label}>{row.label}</Text>{spinSummaryPoints(row.value).map(point=><Text key={point} style={s.line}>- {point}</Text>)}</View>)}</View>
   <View style={{marginTop:12}} wrap={false}><Text style={s.small}>Dampak dan konsekuensi berdasarkan informasi responden, belum diverifikasi secara independen.</Text><Text style={s.note}>{r.disclaimer}</Text></View>{footer}
  </Page>
 </Document>;
}
export async function renderSpinPDF(input:unknown){return renderToBuffer(<SpinPDF report={SpinReportSchema.parse(input)}/>);}
