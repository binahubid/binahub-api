import React from 'react';
import {Document,Page,Text,View,Svg,Line,Rect,Circle,Path,Text as PDFText,StyleSheet,renderToBuffer} from '@react-pdf/renderer';
import {z} from 'zod';
import {PetaIndividualPDFData,PetaGroupReport,PetaError} from './contracts';
import {petaDimensions,petaGroupPattern,petaReportNarrative} from './reporting';
import { PDFBrand, PDFFooter, pdfColors } from '../pdf-brand';
import { EditorialCover } from '../proposal-cover';
import { ReportBanner, reportPage } from '../report-pdf';

const { navy, muted, ice, rule } = pdfColors;
const s=StyleSheet.create({
 page:reportPage,
 compactTitle:{fontSize:20,fontWeight:600,color:navy,letterSpacing:-.3,marginBottom:8},
 meta:{fontSize:9,color:muted,marginBottom:4},header:{paddingBottom:12,borderBottomWidth:1,borderBottomColor:rule,marginBottom:16},
 h:{fontSize:14,fontWeight:600,color:navy,marginBottom:10},sub:{fontSize:11,fontWeight:600,color:navy,marginBottom:6},
 note:{fontSize:8.5,color:muted},body:{marginBottom:12},
 notice:{backgroundColor:ice,padding:12,borderRadius:6,marginBottom:10},noticeTitle:{fontSize:9.5,fontWeight:600,color:navy,marginBottom:6},
 bold:{fontWeight:600},section:{marginTop:20},row:{flexDirection:'row',gap:20},half:{width:'48%'},
 chartTitle:{fontSize:10,fontWeight:600,color:navy,marginBottom:8},tableHead:{flexDirection:'row',alignItems:'center',backgroundColor:ice,paddingVertical:8,paddingHorizontal:12},
 tableRow:{flexDirection:'row',alignItems:'center',paddingVertical:8,paddingHorizontal:12,borderBottomWidth:1,borderBottomColor:rule},
 cell:{width:'25%',fontSize:9.5},numberCell:{width:'25%',fontSize:9.5,textAlign:'right'},
 tableLabel:{width:'80%',fontSize:9.5,paddingRight:12},tableNumber:{width:'20%',fontSize:9.5,textAlign:'right'},
 dimension:{paddingVertical:5,borderBottomWidth:1,borderBottomColor:rule},question:{marginBottom:7},
 reflectionLine:{height:9,borderBottomWidth:.6,borderBottomColor:rule},
 participant:{width:'40%',fontSize:9.5,paddingRight:16},scores:{width:'15%',fontSize:9.5,textAlign:'right'},matrixRow:{flexDirection:'row',alignItems:'center',paddingHorizontal:12,paddingVertical:12,borderBottomWidth:1,borderBottomColor:rule},
});
const date=(value:string)=>new Date(value).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'long',year:'numeric'});
const signed=(n:number)=>n>0?'+'+n:String(n);
const text=(value:string)=>value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[\u2010-\u2015\u2212]/g,'-');
function Footer({ internal = false }: { internal?: boolean }) {
  return <PDFFooter label={internal ? 'Rahasia | PETA - BinaHub' : 'Pribadi | PETA - BinaHub'} />;
}
function Disclaimer(){return <View style={s.notice} wrap={false}><Text style={s.noticeTitle}>Hasil merupakan kecenderungan pribadi/tabiat, bukan ukuran kemampuan/kompetensi.</Text><Text style={s.note}>Pilihan bersifat relatif dalam diri peserta, bukan perbandingan kemampuan antarpeserta, label permanen, atau dasar tunggal seleksi dan promosi. PETA masih dalam tahap uji pengembangan.</Text></View>;}
const pieColors = ['#153967', '#2D7264', '#B77A24', '#6887AE'];
function SelectionPie({ title, items }: { title: string; items: { label: string; count: number }[] }) {
 const total = items.reduce((count, item) => count + item.count, 0);
 return <View style={[s.row, { alignItems: 'center', backgroundColor: ice, padding: 9, marginBottom: 9 }]} wrap={false}>
  <Svg viewBox="0 0 100 100" width={91} height={91}>
   <Circle cx={50} cy={50} r={46} fill={rule}/>
   {items.map(({ label, count }, index) => {
     if (!count || !total) return null;
     if (count === total) return <Circle key={label} cx={50} cy={50} r={46} fill={pieColors[index]}/>;
     const earlierChoices = items.slice(0, index).reduce((sum, item) => sum + item.count, 0);
     const start = earlierChoices / total * Math.PI * 2 - Math.PI / 2;
     const end = start + count / total * Math.PI * 2;
     const x = (a: number) => 50 + 46 * Math.cos(a);
     const y = (a: number) => 50 + 46 * Math.sin(a);
     const segment = 'M 50 50 L ' + x(start) + ' ' + y(start) + ' A 46 46 0 ' + (count * 2 > total ? 1 : 0) + ' 1 ' + x(end) + ' ' + y(end) + ' Z';
     return <Path key={label} d={segment} fill={pieColors[index]}/>;
   })}
  </Svg>
  <View style={{ flex: 1 }}>
   <Text style={s.sub}>{title}</Text>
   {items.map(({ label, count }, index) => <View key={label} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4, gap: 6 }}>
    <View style={{ width: 8, height: 8, backgroundColor: pieColors[index] }} />
    <Text>{label} · {count} dari {total}</Text>
   </View>)}
  </View>
 </View>;
}
type Individual=z.infer<typeof PetaIndividualPDFData>;
function Charts({data}:{data:Individual}){
 const rows=data.report.result.rows;
 return <View style={s.row} wrap={false}>
  <View style={s.half}><Text style={s.chartTitle}>Selisih pilihan relatif</Text><Svg viewBox="0 0 300 210" width="100%" height={119}>
   {[-24,-12,0,12,24].map(n=><React.Fragment key={n}><Line x1={148+n*102/24} x2={148+n*102/24} y1={15} y2={180} stroke={n===0?muted:rule}/><PDFText x={148+n*102/24} y={202} style={{fontSize:10}} textAnchor="middle" fill={muted}>{signed(n)}</PDFText></React.Fragment>)}
   {rows.map((r,i)=><React.Fragment key={r.dimension}><PDFText x={5} y={41+i*42} style={{fontSize:12}} fill={navy}>{r.dimension}</PDFText><Rect x={r.net<0?148+r.net*102/24:148} y={25+i*42} width={Math.abs(r.net)*102/24} height={23} rx={2} fill={r.net<0?'#647ca5':navy}/><PDFText x={295} y={41+i*42} textAnchor="end" style={{fontSize:11}} fill={navy}>{signed(r.net)}</PDFText></React.Fragment>)}
  </Svg><Text style={s.note}>Rentang tetap -24 hingga +24. Garis tengah: nol.</Text></View>
  <View style={s.half}><Text style={s.chartTitle}>Frekuensi pilihan per dimensi</Text><Svg viewBox="0 0 300 210" width="100%" height={119}>
   {[0,6,12,18,24].map(n=><React.Fragment key={n}><Line x1={28+n*222/24} x2={28+n*222/24} y1={12} y2={183} stroke={rule}/><PDFText x={28+n*222/24} y={202} style={{fontSize:10}} textAnchor="middle" fill={muted}>{n}</PDFText></React.Fragment>)}
   {rows.map((r,i)=><React.Fragment key={r.dimension}><PDFText x={5} y={37+i*43} style={{fontSize:12}} fill={navy}>{r.dimension}</PDFText>{[r.most,r.least].map((v,j)=><React.Fragment key={j}><Rect x={28} y={19+i*43+j*16} width={v*222/24} height={11} rx={2} fill={j?'#647ca5':navy}/><PDFText x={295} y={28+i*43+j*16} textAnchor="end" style={{fontSize:10}} fill={navy}>{v}</PDFText></React.Fragment>)}</React.Fragment>)}
  </Svg><Text style={s.note}>Atas: paling sesuai. Bawah: paling kurang sesuai.</Text></View>
 </View>;
}
export function PetaIndividualPDF({data}:{data:Individual}){
 return <Document title="Laporan Individu PETA" author="BinaHub" creationDate={new Date(data.issuedAt)}>
  <EditorialCover variant="peta" title={['Laporan', 'PETA', 'Hasil Individu']} client={text(data.participantName || data.programName)}
   contact={data.participantName ? text(data.programName) : undefined} issuedAt={data.issuedAt}
   description="Pemetaan Tabiat" status="Dokumen pribadi" />
  <Page size="A4" style={s.page}><View fixed><PDFBrand/></View>
   <ReportBanner title="Peta preferensi perilaku kerja Anda" detail={`Diselesaikan pada ${date(data.report.submittedAt)}`} />
   <SelectionPie title="Distribusi pilihan paling sesuai" items={data.report.result.rows.map(row => ({
     label: row.dimension + ' | ' + petaDimensions[row.dimension].title, count: row.most,
   }))} /><Disclaimer/><Text style={s.h}>Baca pola Anda secara utuh</Text><Text style={s.body}>{petaReportNarrative(data.report.result)}</Text><Charts data={data}/>
   <Footer/>
  </Page>
  <Page size="A4" style={s.page}><View fixed><PDFBrand/></View><View style={s.header}><Text style={s.compactTitle}>Memahami pola, memilih langkah</Text><Text style={s.meta}>{data.participantName?text(data.participantName):'Laporan pribadi'} | {date(data.report.submittedAt)}</Text></View>   <View style={{marginBottom:14}} wrap={false}><Text style={s.h}>Rincian angka pilihan</Text><View style={s.tableHead}>{['Dimensi','Paling sesuai','Paling kurang sesuai','Selisih'].map((v,i)=><Text key={v} style={[i?s.numberCell:s.cell,s.bold]}>{v}</Text>)}</View>{data.report.result.rows.map(r=><View key={r.dimension} style={s.tableRow}><Text style={s.cell}>{r.dimension}</Text><Text style={s.numberCell}>{r.most}</Text><Text style={s.numberCell}>{r.least}</Text><Text style={s.numberCell}>{signed(r.net)}</Text></View>)}<Text style={[s.note,{marginTop:10}]}>Selisih = paling sesuai dikurangi paling kurang sesuai. Nilai positif bukan lebih baik; nilai negatif bukan kemampuan yang buruk.</Text></View><Text style={s.h}>Empat kecenderungan yang dibaca bersama</Text>
   {Object.entries(petaDimensions).map(([d,value])=><View key={d} style={s.dimension} wrap={false}><Text style={s.sub}>{d} - {value.title}</Text><Text>{value.text}</Text></View>)}
   <View style={s.section}><Text style={s.h}>Bawa hasil ini ke situasi nyata</Text>{['Dalam situasi apa cara kerja ini paling membantu saya?','Kapan saya perlu mencoba pendekatan berbeda?','Langkah konkret apa yang akan saya lakukan dalam dua minggu ke depan?'].map((q,i)=><View style={s.question} key={q} wrap={false}><Text>{i+1}. {q}</Text><View style={s.reflectionLine}/></View>)}</View><Text style={s.note}>Cocokkan hasil dengan pengalaman sehari-hari. Cara merespons dapat berubah sesuai situasi; tidak perlu memaksakan satu label diri.</Text><Footer/>
  </Page>
 </Document>;
}
type Group=z.infer<typeof PetaGroupReport>;
export function PetaGroupPDF({data}:{data:Group}){
 const pattern=petaGroupPattern(data.members);
 return <Document title="Laporan Grup PETA" author="BinaHub" creationDate={new Date(data.issuedAt)}>
  <EditorialCover variant="peta" title={['Laporan', 'PETA', 'Hasil Grup']} client={text(data.programName)}
   issuedAt={data.issuedAt} description="Pemetaan Tabiat" status="Dokumen rahasia" />
  <Page size="A4" style={s.page}><View fixed><PDFBrand/></View>
   <ReportBanner title="Peta kecenderungan dalam kelompok" /><Disclaimer/>
   <SelectionPie title="Cakupan hasil kelompok" items={[
    {label:'Hasil disertakan', count:data.counts.included},
    {label:'Hasil tidak disertakan', count:data.counts.total-data.counts.included},
   ]} />
   <Text style={s.body}>Laporan ini hanya mencakup hasil selesai yang masih dalam masa simpan dan diizinkan untuk ditinjau. Tidak mewakili peserta yang belum mengisi atau tidak disertakan.</Text>
   <Text style={s.note}>Belum selesai: {data.counts.unfinished}. Peninjauan tidak diizinkan/tidak tersedia: {data.counts.restricted}. Akses dicabut, kedaluwarsa, atau hasil tidak tersedia: {data.counts.unavailable}.</Text>
   <View style={s.section}><Text style={s.h}>Kecenderungan yang muncul dalam kelompok</Text><View style={s.tableHead}><Text style={[s.tableLabel,s.bold]}>Dimensi</Text><Text style={[s.tableNumber,s.bold]}>Jumlah peserta</Text></View>{Object.entries(petaDimensions).map(([d,value])=><View key={d} style={s.tableRow}><Text style={s.tableLabel}>{d} - {value.title}</Text><Text style={s.tableNumber}>{pattern.counts[d as keyof typeof petaDimensions]}</Text></View>)}
    <Text style={[s.note,{marginTop:10}]}>Hitungan menunjukkan dimensi dengan selisih tertinggi dalam diri peserta. Jika dua atau tiga dimensi seri, setiap dimensi dihitung: {pattern.tied} peserta memiliki pola seri. Pola berimbang di keempat dimensi: {pattern.balanced} peserta, dicatat terpisah. Jumlah pada empat baris tidak harus sama dengan jumlah hasil yang disertakan.</Text>
   </View><View style={s.section}><Text style={s.h}>Bahan percakapan kelompok</Text><Text style={s.body}>Cara kerja apa yang sudah saling melengkapi? Di situasi apa perbedaan pendekatan perlu dibicarakan? Kesepakatan kerja apa yang ingin dicoba bersama?</Text><Text style={s.note}>Ini bukan tipe kepribadian kelompok, rata-rata kemampuan, atau peringkat peserta. Baca bersama konteks pekerjaan dan percakapan dengan peserta.</Text></View><Footer internal/>
  </Page>
  <Page size="A4" style={s.page}><View fixed><PDFBrand/><View style={s.header}><Text style={s.compactTitle}>Rincian hasil peserta</Text><Text style={s.meta}>{text(data.programName)}</Text><Text style={s.note}>Urutan alfabetis, bukan peringkat. Setiap sel: paling sesuai / paling kurang sesuai / selisih.</Text></View><View style={s.tableHead}><Text style={[s.participant,s.bold]}>Peserta</Text>{[...'DISC'].map(d=><Text key={d} style={[s.scores,s.bold]}>{d}</Text>)}</View></View>
   {data.members.map((m,i)=><View key={m.report.participantCode+':'+i} style={s.matrixRow} wrap={false} minPresenceAhead={i===data.members.length-1?65:0}><Text style={s.participant}>{text(m.participantName||`Peserta ${i+1}`)}</Text>{[...'DISC'].map(d=>{const r=m.report.result.rows.find(r=>r.dimension===d)!;return <Text key={d} style={s.scores}>{r.most} / {r.least} / {signed(r.net)}</Text>;})}</View>)}
   <Text style={[s.note,{marginTop:18}]}>Rahasia. Memuat hasil pribadi peserta. Izin peninjauan bukan izin penyebaran kepada perusahaan, atasan, atau pihak lain. Jangan bagikan tanpa dasar dan izin yang sesuai.</Text><Footer internal/>
  </Page>
 </Document>;
}
export async function renderPetaIndividualPDF(input:unknown){return renderToBuffer(<PetaIndividualPDF data={PetaIndividualPDFData.parse(input)}/>);}
export async function renderPetaGroupPDF(input:unknown){const data=PetaGroupReport.parse(input);if(!data.members.length)throw new PetaError('PETA_NO_REVIEWABLE_RESULTS');return renderToBuffer(<PetaGroupPDF data={data}/>);}
