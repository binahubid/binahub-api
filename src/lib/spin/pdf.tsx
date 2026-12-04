import React from 'react';
import { Defs,Document,LinearGradient,Link,Page,Path,Polygon,Rect,Stop,Svg,Text,View,StyleSheet,renderToBuffer } from '@react-pdf/renderer';
import { type SpinReport,SpinReportSchema } from './report';
import { spinSummaryParagraph } from './summary-points';
import { PDFListItem, PDFHeader, PDFFooter, pdfStyles, pdfOverviewStyles as overview } from '../pdf-brand';
import { ProposalCoverPage } from '../proposal-cover';
import { reportPage } from '../report-pdf';

const s=StyleSheet.create({
 page:reportPage,
 h:{...pdfStyles.h},sub:{...pdfStyles.sub},
 path: { flexDirection: "row", position: "relative", marginBottom: 17 },
 pathCell: { flex: 1, paddingTop: 12, paddingBottom: 12, paddingLeft: 29, paddingRight: 10 },
 pathArt: { position: "absolute", top: 0, left: 0, bottom: 0, right: 0 },
 pathText: { fontSize: 9.25 },
 label:{...overview.label,fontFamily:reportPage.fontFamily},status:{padding:13,backgroundColor:'#f1f5fb',borderRadius:5,marginBottom:20},
 note:{...pdfStyles.note,marginTop:6},section:{marginTop:14},
 row:{flexDirection:'row',gap:15},main:{flex:3},aside:{flex:2,padding:14,backgroundColor:'#163F6C',color:'#FFFFFF',alignSelf:'flex-start'},
 asideTitle:{fontWeight:700,fontSize:11,marginBottom:7,color:'#FFFFFF'},
 asideLink:{color:'#CFEAFE',fontWeight:700},
 asideNote:{fontSize:8.5,color:'#E0EDF8',marginTop:7},
 evidence:{padding:10,marginBottom:7,fontSize:9.5,backgroundColor:'#F0F5FC',borderTopWidth:.7,borderTopColor:'#8AACCE'},
 objective:{fontSize:8.5,color:'#435A76',marginTop:5},tags:{fontSize:9,color:'#0b2c6b',marginTop:5},
 line:{marginBottom:7},
 rule:{flexDirection:'row',gap:10,alignItems:'flex-start',borderTopWidth:.8,borderTopColor:'#BBCCE3',paddingVertical:8},
 programCode:{fontSize:8.5,fontWeight:700,color:'#224F7D',width:83,paddingTop:2},
 programText:{flex:1},
 gradientBand:{position:'relative',padding:'13 15',marginBottom:13},
 gradientTitle:{fontSize:15,fontWeight:700,color:'#FFFFFF'},
 gradientArt:{position:'absolute',top:0,right:0,bottom:0,left:0},
 component:{flex:1,padding:13,backgroundColor:'#E7F1FA',marginTop:13},
 body:{marginBottom:8},small:{fontSize:8.5,color:'#526479'},
});
const footer=<PDFFooter label="BinaHub | Rekomendasi pengembangan organisasi"/>;
const steps = [
  ['situation', 'Konteks', '#103761', '#FFFFFF'],
  ['problem', 'Tantangan', '#255783', '#FFFFFF'],
  ['impact', 'Dampak', '#376F9A', '#FFFFFF'],
  ['outcome', 'Hasil yang diharapkan', '#E0EDF8', '#123656'],
] as const;

function RecommendationBand({ title }: { title: string }) {
 return <View style={s.gradientBand} wrap={false}>
  <Svg style={s.gradientArt} width="100%" height="100%" viewBox="0 0 512 55" preserveAspectRatio="none">
   <Defs><LinearGradient id="spin-title-band" x1="0%" x2="100%" y1="50%" y2="50%">
    <Stop offset="0%" stopColor="#102E58"/><Stop offset="64%" stopColor="#26558F"/><Stop offset="100%" stopColor="#438795"/>
   </LinearGradient></Defs>
   <Rect width={512} height={55} fill="url(#spin-title-band)"/>
   <Path d="M351 55 C398 11 438 56 477 29 Q502 13 512 0 V55Z" fill="#BAE4E4" fillOpacity={.25}/>
   <Path d="M380 55 C427 21 454 54 494 24 L512 10 M405 55 C452 28 470 50 512 22" stroke="#DCEFFA" strokeOpacity={.58} strokeWidth={.8} fill="none"/>
  </Svg>
  <Text style={s.gradientTitle}>{title}</Text>
 </View>;
}

export function SpinPDF({report:r}:{report:SpinReport}){
 const programs=[...r.solutions,...(r.exploration||[])],review=!r.solutions.length&&programs.length>0;
 const reviewCodes=new Set((r.exploration||[]).map(program=>program.code));
 const advisory=r.advisory||{title:programs.length?'Arah pengembangan yang direkomendasikan':'Mari perjelas arah pengembangan Anda',description:programs.length?'Program berikut menghubungkan kebutuhan kerja dengan fokus pengembangan.':'Belum ada program yang ditetapkan. Gunakan ringkasan ini untuk memperjelas sasaran dan pendekatan bersama BinaHub.',reasons:[]};
 return <Document title="Rekomendasi Pengembangan Organisasi" author="BinaHub" creationDate={new Date(r.issuedAt)} modificationDate={new Date(r.issuedAt)}>
  <ProposalCoverPage title={["Rekomendasi", "Pengembangan", "Organisasi"]} client={r.company}
   issuedAt={r.issuedAt}/>
  <Page size="A4" style={s.page}>
   <PDFHeader title="Rekomendasi pengembangan organisasi" meta={`${r.company} | ${new Date(r.issuedAt).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta'})}`}/>
   <RecommendationBand title="Ringkasan arah pengembangan" />
   <View style={s.path}>
    <View style={s.pathArt}>
     <Svg width="100%" height="100%" viewBox="0 0 400 100" preserveAspectRatio="none">
      {[...steps].reverse().map(([key,,fill], reverseIndex) => {
       const index = steps.length - 1 - reverseIndex;
       const left = index * 100, right = left + 100;
       const points = index === steps.length - 1
        ? left + ',0 ' + right + ',0 ' + right + ',100 ' + left + ',100'
        : left + ',0 ' + right + ',0 ' + (right + 16) + ',50 ' + right + ',100 ' + left + ',100';
       return <Polygon key={key} points={points} fill={fill}/>;
      })}
     </Svg>
    </View>
    {steps.map(([key,label,,color],index)=><View key={key} style={index ? s.pathCell : [s.pathCell,{paddingLeft:12}]}>
     <Text style={[s.label,{color}]}>{label}</Text>
     <Text style={[s.pathText,{color}]}>{spinSummaryParagraph(r.summary[key])}</Text>
    </View>)}
   </View>
   <View style={s.status}><Text style={s.sub}>{advisory.title}</Text><Text>{advisory.description}</Text>{advisory.reasons.map(reason=><Text key={reason} style={s.note}>{reason}</Text>)}</View>
   <Text style={s.h}>{review?'Opsi program untuk konsultasi':'Program yang relevan'}</Text>
   {programs.length?programs.map(program=><View key={program.code} style={s.rule} wrap={false}>
    <Text style={s.programCode}>{program.code}</Text>
    <View style={s.programText}><Text style={s.sub}>{program.name}</Text>
     {reviewCodes.has(program.code)&&!review&&<Text style={s.note}>Opsi untuk dibahas</Text>}
     {!!program.competencies?.length&&<Text style={s.tags}>{program.competencies.slice(0,3).join(' / ')}{program.competencies.length>3?' / dan '+(program.competencies.length-3)+' lainnya':''}</Text>}
    </View>
   </View>):<Text style={s.body}>Belum ada program yang ditetapkan. Hubungi admin@binahub.id untuk membahas kebutuhan dan sasaran pengembangan.</Text>}
   <Text style={s.note}>Kompetensi merupakan fokus program, bukan hasil pengukuran. Rincian lengkap tersedia pada halaman berikutnya.</Text>{footer}
  </Page>
  {programs.map(program=>{
   const discussion=r.bookingUrl||`mailto:admin@binahub.id?subject=${encodeURIComponent('Diskusi program '+program.name)}`;
   return <Page key={program.code} size="A4" style={s.page}>
   <PDFHeader title={program.name} meta={`${program.code} | ${reviewCodes.has(program.code)?'Opsi program untuk konsultasi':'Rekomendasi awal untuk '+r.company}`}/>
   <View style={s.row}><View style={s.main}><Text style={s.h}>Kenapa program ini relevan?</Text>{program.evidence.map((e,index)=><View key={index} style={s.evidence} wrap={false}><Text style={s.label}>Kebutuhan Anda</Text><Text>{e.need}</Text><Text style={s.objective}>Fokus pembelajaran: {e.objective}</Text></View>)}
    {!!program.competencies?.length&&<View style={s.section}><Text style={s.sub}>Kompetensi yang dikembangkan</Text><Text style={s.tags}>{program.competencies.join(' / ')}</Text><Text style={s.note}>Fokus program, bukan hasil pengukuran kompetensi.</Text></View>}
   </View><View style={s.aside} wrap={false}>
     <Text style={s.asideTitle}>Diskusi dengan BinaHub</Text>
     <Text style={s.line}>Bahas sasaran, peserta, dan ruang lingkup program bersama konsultan.</Text>
     <Link style={s.asideLink} src={discussion}>Diskusikan program ini</Link>
   </View></View>
   <View style={s.row}>
    {program.outputs.length>0&&<View style={s.component}><Text style={s.h} minPresenceAhead={18}>Hasil yang dibawa pulang</Text>{program.outputs.map(text=><PDFListItem key={text} color="#26558F">{text}</PDFListItem>)}</View>}
    {program.components.length>0&&<View style={s.component}><Text style={s.h} minPresenceAhead={18}>Materi dan komponen program</Text>{program.components.map(text=><PDFListItem key={text} color="#26558F">{text}</PDFListItem>)}</View>}
   </View>{footer}
  </Page>;})}
  <Page size="A4" style={s.page}>
   <PDFHeader title="Rencana tindak lanjut" meta={`${r.company} | Persiapan pelaksanaan`}/>
   <RecommendationBand title="Daftar persiapan" />
   <View style={s.row}><View style={s.main}><Text style={s.h}>Sebelum pelaksanaan</Text>{r.confirmations.map(text=><PDFListItem key={text}>{text}</PDFListItem>)}</View><View style={s.aside}><Text style={s.asideTitle} minPresenceAhead={21}>Langkah berikutnya</Text><Text style={s.line}>1. Selaraskan sasaran dan prioritas.</Text><Text style={s.line}>2. Tentukan peserta, ruang lingkup, dan jadwal.</Text><Text style={s.line}>3. Finalisasi proposal dan pelaksanaan.</Text><Text style={s.asideNote}>Preferensi Anda: {r.nextStep}</Text><Text style={s.asideNote}>Hubungi admin@binahub.id</Text>{r.bookingUrl&&<Link style={[s.asideLink,s.asideNote]} src={r.bookingUrl}>Jadwalkan diskusi</Link>}</View></View>
   <View style={{marginTop:12}} wrap={false}><Text style={s.small}>Dampak dan konsekuensi berdasarkan informasi responden, belum diverifikasi secara independen.</Text><Text style={s.note}>{r.disclaimer}</Text></View>{footer}
  </Page>
 </Document>;
}
export async function renderSpinPDF(input:unknown){return renderToBuffer(<SpinPDF report={SpinReportSchema.parse(input)}/>);}
