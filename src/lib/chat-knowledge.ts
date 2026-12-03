import dictionary from "@/data/chat-competencies-v51.json";
import { SPIN_CATALOG, requiresProgramDiscovery } from "./spin/catalog";

export type ChatLocale = "id" | "en";
type Bilingual = Record<ChatLocale, string>;

const site = "https://binahub.id";
const app = "https://app.binahub.id";
const journey = "https://journey.binahub.id";

const destinations = {
  about: { path: "/about", label: { id: "Tentang BinaHub", en: "About BinaHub" } },
  profile: { path: "/company-profile-binahub.pdf", label: { id: "Unduh Company Profile", en: "Download company profile" } },
  services: { path: "/ecosystem", label: { id: "Jelajahi layanan", en: "Explore services" } },
  catalog: { path: "/pricing", label: { id: "Lihat katalog program", en: "View program catalog" } },
  diagnosis: { path: "/insight", label: { id: "Cek pilihan diagnosis", en: "Explore diagnostics" } },
  individual: { label: { id: "Self Diagnostic Individu", en: "Individual Self Diagnostic" } },
  team: { label: { id: "Diagnosis Tim/Organisasi", en: "Team/Organization Diagnosis" } },
  recommendation: { path: "/rekomendasi-program", label: { id: "Rekomendasi Program", en: "Program Recommendations" } },
  discovery: { label: { id: "Mulai formulir rekomendasi", en: "Start the recommendation form" } },
  contact: { path: "/contact", label: { id: "Hubungi tim BinaHub", en: "Contact BinaHub" } },
  results: { label: { id: "Buka kembali hasil individu", en: "Reopen individual results" } },
  slj: { label: { id: "Spiritual Leadership Journey", en: "Spiritual Leadership Journey" } },
} as const;
export type ChatLinkId = keyof typeof destinations;

export function chatLinks(ids: ChatLinkId[], locale: ChatLocale) {
  const paths: Partial<Record<ChatLinkId, string>> = {
    profile: site + "/company-profile-binahub.pdf",
    individual: app + "/insight/individual/packages",
    team: app + (locale === "en" ? "/en/insight" : "/insight"),
    discovery: app + "/discovery",
    results: app + "/insight/individual/packages#hasil-sebelumnya",
    slj: journey,
  };
  return [...new Set(ids)].slice(0, 3).map(id => {
    const destination = destinations[id];
    return {
      label: destination.label[locale],
      href: paths[id] ?? site + "/" + locale + ("path" in destination ? destination.path : ""),
    };
  });
}

type Knowledge = { id: string; terms: string[]; body: Bilingual; links: ChatLinkId[] };

const knowledge: Knowledge[] = [
  {
    id: "company", terms: ["apa itu binahub", "tentang binahub", "what is binahub", "about binahub", "profil perusahaan", "company profile", "visi", "misi", "nilai human", "bina daya nugraha", "bdn", "bsksims", "sejarah", "legacy", "founder", "ceo", "bilal"],
    links: ["about", "profile"],
    body: {
      id: "PT Binahub Solusi Transformasi, dipimpin Bilal Dwi Nugraha, membantu individu, tim, dan organisasi menyelaraskan strategi, mengembangkan manusia, memperkuat budaya kerja, dan memanfaatkan teknologi. Visi BinaHub adalah masa depan di mana kemanusiaan dan kemajuan berjalan beriringan. BinaHub berangkat dari pengalaman PT Bina Daya Nugraha (BDN) dan keduanya adalah perusahaan yang berbeda secara legal. Rekam jejak BDN sejak 2010 mencakup lebih dari 10.000 peserta di 80+ organisasi dan perwakilan resmi BSKSims.",
      en: "PT Binahub Solusi Transformasi, led by Bilal Dwi Nugraha, helps individuals, teams and organizations align strategy, develop people, strengthen workplace culture and use technology. Its vision is a future where humanity and progress move together. BinaHub builds on the experience of PT Bina Daya Nugraha (BDN), a legally separate company. BDN has worked with over 10,000 participants across 80+ organizations since 2010 and is an official BSKSims representative.",
    },
  },
  {
    id: "services", terms: ["layanan", "service", "services", "ekosistem", "ecosystem", "binainsight", "binainsights", "binalab", "binacoach", "binajourney", "binaplay", "binaacademy", "binaworks", "binaimpact", "coaching", "mentoring", "workshop", "lokakarya", "simulasi", "business simulation"],
    links: ["services", "catalog"],
    body: {
      id: "Delapan layanan utama BinaHub adalah BinaInsights (diagnosis dan wawasan), BinaLab (lokakarya dan simulasi berbasis pengalaman), BinaCoach (pendampingan individu maupun tim), BinaJourney (pengalaman belajar dan refleksi), BinaPlay (gamifikasi dan keterlibatan tim), BinaAcademy (pembelajaran terstruktur), BinaWorks (pendampingan eksekusi dan perbaikan kinerja), dan BinaImpact (pengukuran dampak dan ROI). Signature Solutions adalah katalog program yang dapat memakai satu atau beberapa layanan.",
      en: "BinaHub has eight services: BinaInsights (diagnosis and insights), BinaLab (experiential workshops and simulations), BinaCoach (individual and team coaching), BinaJourney (learning experiences and reflection), BinaPlay (gamification and team engagement), BinaAcademy (structured learning), BinaWorks (execution and performance support), and BinaImpact (measurement and ROI). Signature Solutions is the program catalog, and a program can draw on one or more services.",
    },
  },
  {
    id: "method", terms: ["4a", "assess align activate accelerate", "pilar", "pillar", "iceo", "own", "4p", "pendekatan", "metodologi", "methodology", "human capability", "transformation ownership", "system enablement", "integrity", "humanity", "core values"],
    links: ["about", "services"],
    body: {
      id: "Siklus 4A terdiri dari Assess (pahami kondisi), Align (selaraskan tujuan dan ukuran keberhasilan), Activate (jalankan perubahan), dan Accelerate (ukur dampak dan perkuat adopsi). Tiga pilarnya adalah Human Capability (ICEO: Insight, Capability, Execution, Outcomes), Transformation Ownership (OWN: Ownership, Way of Working, Nurturing), dan System Enablement (4P: Purpose, Process, Platform, Performance). Nilai BinaHub menekankan Humanity, Integrity, Impact, Growth, dan Excellence.",
      en: "The 4A cycle is Assess (understand the situation), Align (agree on outcomes and measures), Activate (put the change into practice) and Accelerate (measure impact and deepen adoption). The pillars are Human Capability (ICEO: Insight, Capability, Execution, Outcomes), Transformation Ownership (OWN: Ownership, Way of Working, Nurturing) and System Enablement (4P: Purpose, Process, Platform, Performance). The values emphasize humanity, integrity, impact, growth and excellence.",
    },
  },
  {
    id: "catalog", terms: ["signature solutions", "katalog", "catalog", "katalog program", "daftar program", "pilihan program", "training", "pelatihan", "program pengembangan", "solusi khusus", "specialized solutions", "team building", "beda program", "pilih program"],
    links: ["catalog", "recommendation"],
    body: {
      id: "Signature Solutions memuat 32 program resmi berkode SS-01 sampai SS-32 dalam kategori Transformasi Diri, Transformasi Tim, Transformasi Organisasi, dan Solusi Khusus. Rujuk sasaran belajar, audiens, format, dan kompetensi inti atau pendukung pada tiap program. Kesesuaian bagi peserta bergantung pada konteks dan tujuan yang ingin dicapai.",
      en: "Signature Solutions contains 32 official programs, SS-01 through SS-32, across Self Transformation, Team Transformation, Organization Transformation and Specialized Solutions. Compare each program's learning outcomes, audience, format, and core or supporting competencies. Suitability depends on the audience and desired outcomes.",
    },
  },
  {
    id: "competencies", terms: ["kompetensi", "competency", "competencies", "kamus kompetensi", "competency dictionary", "inti", "pendukung", "perilaku kerja", "behavioral indicators", "skill"],
    links: ["catalog", "recommendation"],
    body: {
      id: "Kamus Kompetensi BinaHub V5.1 memuat 34 kompetensi. Kompetensi inti adalah fokus utama yang dilatih pada sebuah program. Kompetensi pendukung ikut dikembangkan dan melengkapi fokus itu. Untuk menjelaskan atau menghubungkan kompetensi dengan program, gunakan definisi dan pemetaan V5.1/V7 yang disertakan. Kompetensi katalog tidak sama dengan tujuh area diagnosis organisasi.",
      en: "BinaHub's V5.1 Competency Dictionary contains 34 competencies. Core competencies are a program's main learning focus; supporting competencies complement it. Use the supplied V5.1 definitions and V7 mapping when connecting a program to a competency. Catalog competencies differ from the seven team/organization diagnostic areas.",
    },
  },
  {
    id: "diagnosis", terms: ["diagnosis", "diagnosa", "diagnostik", "diagnostic", "assessment", "asesmen", "self diagnostic", "mulai diagnosis", "pilih diagnosis", "jenis diagnosis"],
    links: ["individual", "team", "recommendation"],
    body: {
      id: "Self Diagnostic Individu membantu memahami prioritas pengembangan diri. Diagnosis Tim/Organisasi memetakan kondisi pengembangan SDM di organisasi. Rekomendasi Program memakai konteks dan sasaran tim untuk memberi pilihan program. Pilih jalur berdasarkan hasil yang dibutuhkan.",
      en: "Individual Self Diagnostic helps identify personal development priorities. Team/Organization Diagnosis maps the current state of people development. Program Recommendations uses a team's situation and outcomes to suggest applicable programs. Choose the path based on the result you need.",
    },
  },
  {
    id: "individual", terms: ["diagnosis individu", "diagnosa individu", "diagnosis diri", "self diagnostic individu", "self diagnostic gratis", "individual diagnosis", "individual diagnostic", "individual self diagnostic", "pengembangan diri", "paket individu", "hasil individu", "personal effectiveness", "untuk diri sendiri"],
    links: ["individual"],
    body: {
      id: "Self Diagnostic Individu membantu mengenali kekuatan dan prioritas pengembangan diri. Jalur gratis dapat dimulai tanpa akun dan mencakup Self-Development, Adaptability, dan Pressure Management. Halaman paket menampilkan Personal Effectiveness, Relationship Management, Leadership Effectiveness, Work & Business Results, serta paket lengkap sebagai segera hadir. Hasil pribadi dapat dibuka kembali melalui verifikasi. Gunakan hasil sebagai bahan refleksi pengembangan.",
      en: "Individual Self Diagnostic helps identify personal strengths and development priorities. The free path needs no account and covers Self-Development, Adaptability and Pressure Management. The package page lists Personal Effectiveness, Relationship Management, Leadership Effectiveness, Work & Business Results and the full package as coming soon. Reopen past results through the verification flow. Use the result for development reflection.",
    },
  },
  {
    id: "team", terms: ["diagnosis tim", "diagnosa tim", "diagnosis organisasi", "diagnostik organisasi", "team diagnostic", "team diagnosis", "organization diagnosis", "diagnostic level", "49 indikator", "49 kriteria", "tujuh area", "7 area", "level pengembangan sdm", "radar", "portofolio area"],
    links: ["team"],
    body: {
      id: "Diagnosis Tim/Organisasi adalah asesmen gratis untuk membaca Level Pengembangan SDM dalam Organisasi. Ada 49 kriteria di tujuh area: Insights (pemetaan kebutuhan), Lab (pengembangan kompetensi), Coach (kepemimpinan dan pendampingan), Play (keterlibatan tim), Academy (jalur dan budaya belajar), Works (eksekusi dan kinerja), serta Impact (pengukuran dampak). Laporan via email memakai level Beginner, Intermediate, Advanced, dan Expert untuk membantu mengenali kekuatan, kesenjangan, serta prioritas SDM.",
      en: "The free Team/Organization Diagnosis maps the Level of People Development in an Organization. It covers 49 criteria in seven areas: Insights (needs discovery), Lab (competency development), Coach (leadership and coaching), Play (team engagement), Academy (learning paths and culture), Works (execution and performance), and Impact (measurement). The emailed report uses the levels Beginner, Intermediate, Advanced and Expert and highlights strengths, gaps and priorities.",
    },
  },
  {
    id: "recommendation", terms: ["rekomendasi program", "rekomendasi pelatihan", "cocok untuk", "program yang cocok", "program apa", "program recommendations", "recommend a program", "which program", "spin", "needs form", "form kebutuhan", "proposal solusi", "proposal pelaksanaan", "rekomendasi awal"],
    links: ["discovery", "recommendation"],
    body: {
      id: "Rekomendasi Program mengumpulkan situasi, masalah, dampak, dan hasil yang ingin dicapai tim/organisasi dengan alur SPIN. Tidak perlu membuat akun. Form memberi kesempatan memeriksa ringkasan kebutuhan, lalu laporan awal berisi fokus pengembangan dan pilihan program yang relevan dikirim ke email. Rekomendasi awal berbeda dari proposal pelaksanaan. Ruang lingkup, jadwal, dan investasi terakhir dibahas dengan tim BinaHub. Jika kebutuhan belum cukup jelas, jangan memaksakan kecocokan.",
      en: "Program Recommendations uses the SPIN needs form to understand the team's situation, problems, impact and desired outcomes. No account is needed. Visitors can review the needs summary, and an initial report with development priorities and relevant programs is sent by email. The initial recommendation differs from a delivery proposal. Final scope, schedule and investment are discussed with BinaHub. Do not force a match when the need is unclear.",
    },
  },
  {
    id: "contact", terms: ["hubungi", "contact", "kontak", "konsultasi", "consultation", "inquiry", "whatsapp", "alamat kantor", "office address", "email binahub", "nomor telepon", "narahubung", "booking", "jadwal meeting", "cara daftar", "kerja sama", "partnership", "demo"],
    links: ["contact"],
    body: {
      id: "Hubungi tim BinaHub melalui formulir kontak untuk konsultasi, kebutuhan khusus, jadwal, atau penawaran. Alamat yang tercantum di situs adalah Kencana Tower, Level Mezzanine, Jl. Raya Meruya Ilir No. 88, Jakarta Barat 11620. Halaman kontak menyediakan kanal resmi terbaru.",
      en: "Use BinaHub's contact form for a consultation, a tailored request, scheduling or a quote. The published address is Kencana Tower, Mezzanine Level, Jl. Raya Meruya Ilir No. 88, West Jakarta 11620. The contact page lists the current official channels.",
    },
  },
  {
    id: "privacy", terms: ["hasil pribadi", "hasil saya", "hasil sebelumnya", "laporan saya", "laporan belum masuk", "hasil belum masuk", "email belum masuk", "my results", "my report", "resend report", "not received", "privasi", "privacy", "data pribadi", "password", "kode verifikasi"],
    links: ["results", "contact"],
    body: {
      id: "Chat publik tidak dapat membuka hasil, laporan, data pribadi, atau status pengiriman milik pengguna. Untuk hasil individu, gunakan jalur membuka kembali hasil dengan verifikasi. Untuk laporan tim atau rekomendasi, periksa kotak masuk dan spam pada email yang digunakan. Hubungi tim BinaHub melalui halaman kontak jika perlu bantuan. Hindari mengirim data sensitif di chat.",
      en: "The public chat cannot access a user's private results, report, personal data or delivery status. For individual results, use the verified results flow. For a team report or recommendation, check the inbox and spam folder of the submitted email address. Use the official contact page for help. Keep sensitive data out of the chat.",
    },
  },
  {
    id: "peta", terms: ["peta", "pemetaan tabiat", "tabiat", "peta tabiat", "behavior mapping", "behaviour mapping"],
    links: ["services", "contact"],
    body: {
      id: "PETA adalah Pemetaan Tabiat di BinaInsights. PETA menggunakan 24 situasi untuk mengenali preferensi perilaku kerja, terpisah dari paket kompetensi Self Diagnostic. Pengisian PETA tersedia melalui undangan.",
      en: "PETA is BinaInsights' behavior-mapping experience. It uses 24 situations to reflect on workplace behavior preferences, separately from the Self Diagnostic competency package. PETA is available by invitation.",
    },
  },
  {
    id: "slj", terms: ["slj", "spiritual leadership journey", "spiritual growth", "14 hari", "14 day", "30 60 90", "perjalanan spiritual"],
    links: ["slj"],
    body: {
      id: "Spiritual Leadership Journey adalah program pengembangan diri dengan jalur 30/60/90 hari. Uji coba Spiritual Growth berlangsung 14 hari. Gunakan halaman BinaJourney SLJ untuk melihat pilihan dan ketentuan terkini. Program ini relevan ketika pengunjung memang meminta pengembangan spiritual.",
      en: "Spiritual Leadership Journey is a personal development program with 30/60/90-day paths. The Spiritual Growth trial runs for 14 days. See the SLJ site for current options and terms. Discuss this program when a visitor explicitly asks about spiritual development.",
    },
  },
];

export const chatKnowledge = Object.fromEntries(knowledge.map(doc => [doc.id, doc])) as Record<string, Knowledge>;
export const chatDictionary = dictionary;
const programClarifications: Record<string, Bilingual> = {
  "SS-10": {
    id: "Lokakarya keterampilan coaching untuk pemimpin. Pendampingan coaching satu lawan satu tersedia melalui BinaCoach.",
    en: "A coaching-skills workshop for leaders. For one-to-one coaching, explore BinaCoach.",
  },
  "SS-27": {
    id: "Program spiritual khusus dengan pilihan pendampingan 30/60/90 hari. Bahas konteks spiritual dengan peserta sebelum memilihnya.",
    en: "A specialized spiritual program with 30/60/90-day guidance paths. Discuss the spiritual context with participants before choosing it.",
  },
  "SS-32": {
    id: "Lokakarya dan klinik penyusunan IDP. Lingkup pendampingan lanjutan dibahas bersama BinaHub.",
    en: "A workshop and IDP clinic. Discuss any follow-on support with BinaHub.",
  },
};
export const chatPrograms = SPIN_CATALOG.modules.map(module => ({
  id: module.code, name: module.name, area: module.area, specialProgram: module.specialProgram,
  summary: module.descriptor, service: module.serviceBrand, for: module.audience, format: module.format, duration: module.duration,
  core: module.core, supporting: module.secondary, objectives: module.objectives.map(item => item.text),
  topics: module.content, outputs: module.outputs, capacity: module.capacity, clarification: programClarifications[module.code],
  requiresDiscussion: requiresProgramDiscovery(module),
}));
