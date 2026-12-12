import { getDevelopmentLevel } from './assessment-development-level';
import { calculateAssessmentScores } from './assessment-scoring';
import { DIMENSIONS, type AssessmentData } from './validations';

type Area = typeof DIMENSIONS[number];
const guidance = {
  Insights: ['Mengenali kebutuhan pengembangan', 'Gunakan hasil penilaian dan masukan tim untuk menentukan keterampilan yang perlu dikembangkan.', 'Identify development needs', 'Use assessment results and team feedback to agree which skills to develop.'],
  Lab: ['Latih keterampilan dengan contoh pekerjaan', 'Pilih satu situasi kerja yang sering muncul. Latih cara menanganinya, lalu beri umpan balik.', 'Practise with work examples', 'Choose a recurring work situation. Practise responding to it and give feedback.'],
  Coach: ['Bahas perkembangan secara rutin', 'Minta leader membahas kemajuan, kendala, dan tindakan berikutnya bersama anggota tim.', 'Review progress regularly', 'Ask each leader to review progress, obstacles, and next steps with their team members.'],
  Play: ['Perjelas cara tim bekerja sama', 'Ajak tim membahas pembagian peran dan cara menyelesaikan tugas bersama melalui satu latihan.', 'Clarify how the team works together', 'Use one team exercise to review roles and how the team completes shared work.'],
  Academy: ['Susun urutan kegiatan belajar', 'Tentukan keterampilan yang perlu dipelajari lebih dulu dan cara mempraktikkannya di pekerjaan.', 'Sequence learning activities', 'Agree which skills to learn first and where staff will practise them at work.'],
  Works: ['Tetapkan penanggung jawab untuk setiap tindakan', 'Pastikan setiap keputusan rapat memiliki penanggung jawab yang jelas. Catat batas waktu dan tinjau hasilnya.', 'Assign responsibility for each action', 'Assign a person to each meeting decision. Record the due date and review what was completed.'],
  Impact: ['Ukur perubahan setelah kegiatan', 'Tentukan satu ukuran keberhasilan dan bandingkan hasil sebelum dan sesudah penerapan.', 'Measure the change after delivery', 'Choose one measure of success and compare results before and after implementation.'],
} satisfies Record<Area, [string, string, string, string]>;

const areaDetail = {
  Insights: {
    id: [
      "Jawaban menunjukkan bahwa tim relatif kuat dalam mengenali kebutuhan pengembangan. Tinjau bagaimana masukan dari tim dan hasil penilaian digunakan untuk memilih prioritas. Cara yang sudah membantu pengambilan keputusan bisa dijadikan contoh bagi unit lain.",
      "Tinjau bagaimana tim membedakan kebutuhan pengembangan dari kendala proses atau alat kerja. Mulai dari satu peran yang terdampak, lalu bandingkan masukan atasan dengan contoh pekerjaan sehari-hari. Gunakan hasilnya untuk memilih satu kebutuhan yang perlu ditangani lebih dulu.",
    ],
    en: [
      "The responses suggest a relative strength in identifying development needs. Review how team feedback and assessment findings inform priorities. Share practices that have helped teams make decisions with other units.",
      "Review how the team separates development needs from problems with processes or tools. Start with one role and compare managers’ feedback with examples from daily work. Use the findings to agree which need to address first.",
    ],
  },
  Lab: {
    id: [
      "Latihan dan simulasi menjadi salah satu area yang dinilai paling baik. Identifikasi latihan yang paling dekat dengan pekerjaan peserta dan cara fasilitator memberi umpan balik. Gunakan temuan itu saat merancang latihan untuk kebutuhan lain.",
      "Ada peluang untuk membuat latihan lebih dekat dengan situasi kerja yang dihadapi peserta. Pilih satu tugas yang sering menimbulkan kendala, lalu latih cara menanganinya melalui simulasi singkat dan umpan balik. Amati apakah peserta bisa menerapkan cara baru saat kembali bekerja.",
    ],
    en: [
      "Practice and simulation were among the highest-rated areas. Identify which exercises best reflect participants’ work and how facilitators give feedback. Use those examples when designing practice for other skills.",
      "Exercises could better reflect the situations participants face at work. Pick one task that often causes problems, then practise it through a short simulation with feedback. Check whether participants use the new approach back at work.",
    ],
  },
  Coach: {
    id: [
      "Pendampingan menjadi salah satu area yang dinilai paling baik. Cari contoh percakapan yang membantu anggota tim memahami kendala dan menyepakati tindakan. Gunakan contoh itu untuk melatih pimpinan lain memberi umpan balik yang lebih spesifik.",
      "Tinjau apakah percakapan pengembangan berujung pada tindakan yang jelas. Mulai dari pertemuan singkat antara atasan dan anggota tim, lalu catat satu tindakan dan tanggal peninjauan. Gunakan pertemuan berikutnya untuk membahas kemajuan dan kendala.",
    ],
    en: [
      "Coaching was among the highest-rated areas. Look for conversations that helped team members clarify obstacles and agree on actions. Use those examples to help other leaders give more specific feedback.",
      "Check whether development conversations lead to clear actions. Start with a short check-in between a manager and a team member, then record one action and its review date. Use the next check-in to discuss progress and obstacles.",
    ],
  },
  Play: {
    id: [
      "Pengalaman belajar bersama menjadi salah satu area yang dinilai paling baik. Tinjau kegiatan yang membantu peserta memahami peran rekan dan memperbaiki koordinasi. Pertahankan kegiatan yang menghasilkan kesepakatan kerja yang bisa dipakai setelah sesi.",
      "Ada peluang untuk menghubungkan pengalaman tim dengan kendala kerja sehari-hari. Gunakan satu latihan kolaboratif untuk membahas pembagian peran atau serah terima pekerjaan. Akhiri dengan satu kesepakatan yang dapat diterapkan dan ditinjau bersama.",
    ],
    en: [
      "Learning through shared experiences was among the highest-rated areas. Review activities that helped participants understand colleagues’ roles and improve coordination. Retain the activities that lead to practical agreements the team can use afterwards.",
      "Connect team experiences to a difficulty people face in daily work. Use one collaborative exercise to discuss roles or work handovers. Finish with one agreement that the team can put into practice and review together.",
    ],
  },
  Academy: {
    id: [
      "Program belajar terstruktur menjadi salah satu area yang dinilai paling baik. Tinjau cara tim menyusun urutan materi dan memilih latihan untuk setiap tahap. Pola yang membantu peserta menerapkan keterampilan dapat digunakan untuk program lain.",
      "Periksa apakah urutan belajar sudah sesuai dengan kemampuan yang dibutuhkan di pekerjaan. Pilih satu keterampilan dasar, susun latihan bertahap, dan gunakan tugas kerja untuk mengecek penerapannya. Perbarui urutan belajar berdasarkan hasil latihan tersebut.",
    ],
    en: [
      "Structured learning was among the highest-rated areas. Review how the team sequences content and chooses exercises for each stage. Reuse the approach where it helps participants apply skills at work.",
      "Check whether the learning sequence reflects the skills people need at work. Pick one foundational skill, design practice in stages, and use a work task to check how it is applied. Adjust the sequence using what participants demonstrate.",
    ],
  },
  Works: {
    id: [
      "Penerapan hasil pengembangan dalam cara kerja menjadi salah satu area yang dinilai paling baik. Cari contoh perubahan yang bertahan setelah kegiatan berakhir, seperti tindak lanjut rapat yang tercatat. Pelajari bagaimana penanggung jawab dan waktu peninjauan membantu menjaga perubahan itu.",
      "Periksa bagaimana hasil pengembangan diterapkan setelah kegiatan selesai. Pilih satu kebiasaan kerja yang perlu diperbaiki, lalu tetapkan penanggung jawab, tenggat, dan waktu peninjauan. Cek penerapannya dari contoh kerja atau catatan tim.",
    ],
    en: [
      "Applying development in daily work was among the highest-rated areas. Look for changes that lasted after an activity ended, such as documented meeting follow-up. Review how clear responsibility and review dates helped sustain the change.",
      "Review what happens after development activities end. Pick one habit to improve, assign responsibility, and agree on a deadline and a review date. Check adoption using work examples or team records.",
    ],
  },
  Impact: {
    id: [
      "Pengukuran dampak menjadi salah satu area yang dinilai paling baik. Tinjau indikator yang membantu tim melihat perubahan setelah pengembangan, termasuk sumber data dan jadwal pengukuran. Gunakan cara ukur yang paling mudah dipahami sebagai contoh bagi tim lain.",
      "Tetapkan satu perubahan yang ingin terlihat setelah program dan cara memeriksanya. Catat kondisi awal dari data kerja atau pengamatan yang sudah tersedia. Gunakan ukuran yang sama saat meninjau hasil agar perbandingannya jelas.",
    ],
    en: [
      "Measuring outcomes was among the highest-rated areas. Review the measures that help the team see changes after development, including where the data comes from and when it is collected. Share measures that are easy to understand with other teams.",
      "Agree on one change you want to see after the programme and how to check it. Record a baseline using existing work data or observations. Use the same measure at follow-up so that the comparison is clear.",
    ],
  },
} satisfies Record<Area, Record<'id' | 'en', [string, string]>>;

export function assessmentAreaExplanation(area: Area, kind: 'strength' | 'opportunity', locale: 'id' | 'en') {
  return areaDetail[area][locale][kind === 'strength' ? 0 : 1];
}

const profiles = {
  Beginner: ['Early Builder', 'Tim dapat mulai dengan menyepakati kebutuhan pengembangan dan menetapkan satu langkah yang bisa segera dilakukan.', 'The team can start by agreeing on development needs and identifying one action it can take now.'],
  Intermediate: ['Developing Operator', 'Tim sudah memulai kegiatan pengembangan. Tentukan sasaran dan pantau penerapannya dalam pekerjaan sehari-hari.', 'The team has started development activities. Set objectives and track how learning is applied at work.'],
  Advanced: ['Strategic Builder', 'Tim sudah memahami kebutuhan pengembangannya dan perlu meningkatkan penerapan rencana pengembangan.', 'The team understands its development needs and can improve how it puts the plan into practice.'],
  Expert: ['Development Leader', 'Tim memiliki dasar pengembangan yang kuat. Tinjau dampaknya secara berkala dan terapkan praktik yang berhasil di tim lain.', 'The team has a strong foundation. Review outcomes regularly and extend proven practices to other teams.'],
} as const;

export function assessmentReportCopy(scores: Record<string, number> & { overall: number }, locale: 'id' | 'en') {
  const en = locale === 'en';
  const level = getDevelopmentLevel(scores.overall);
  const [archetype, idProfile, enProfile] = profiles[level.label];
  const ranked = [...DIMENSIONS].sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0));
  const strongest = ranked[0];
  const lowest = [...ranked].reverse();
  const priority = lowest[0];
  const profile = en ? enProfile : idProfile;
  const difference = (scores[strongest] ?? 0) - (scores[priority] ?? 0);
  const strong = en ? `${strongest} scored highest at ${scores[strongest]}%.` : `Area ${strongest} memperoleh skor tertinggi, yaitu ${scores[strongest]}%.`;
  const opportunity = en
    ? `Review ${priority} first. Its score is ${scores[priority]}%.`
    : `Skor ${priority} ${scores[priority]}% menunjukkan area yang dapat ditinjau lebih dulu.`;
  const works = priority === 'Works' && level.min >= 40 && (scores.Works ?? 0) < 61;
  const secondInsight = works
    ? en ? `A Works score of ${scores.Works}% suggests that follow-through on the plan is still uneven.` : `Skor Works ${scores.Works}% menunjukkan tindak lanjut penerapannya belum konsisten.`
    : opportunity;
  return {
    archetype,
    analysis: difference === 0 ? profile : `${strong} ${opportunity} ${profile}`,
    scoreInterpretation: (en ? `The overall score of ${scores.overall}% is at the ${level.label} level.` : `Skor keseluruhan ${scores.overall}% berada di level ${level.label}.`) + ' ' + profile,
    crossDimensionalInsights: difference === 0
      ? [en ? 'All areas scored equally. Use work priorities to decide where to start.' : 'Semua area memperoleh skor yang sama. Gunakan kebutuhan pekerjaan untuk menentukan langkah awal.']
      : [strong, secondInsight],
    riskProjection: difference === 0
      ? en ? 'Without a shared priority, work may spread across too many activities.' : 'Tanpa sasaran yang disepakati, waktu tim dapat terbagi ke terlalu banyak kegiatan.'
      : en
      ? `If improvements in ${priority} are delayed, the team may find it harder to apply the development plan consistently.`
      : `Jika perbaikan ${priority} tertunda, tim dapat mengalami kesulitan menerapkan rencana pengembangan secara konsisten.`,
    strategicKey: difference === 0 ? profile : en
      ? `Start with one action in ${priority}, assign responsibility, and agree when to review the result.`
      : `Mulai dengan satu tindakan di area ${priority}. Tetapkan penanggung jawab dan sepakati waktu untuk meninjau hasilnya.`,
    recommendations: lowest.slice(0, 6).map(area => ({
      service: area,
      title: guidance[area][en ? 2 : 0],
      description: guidance[area][en ? 3 : 1],
      diagnosis: en ? `${area} scored ${scores[area]}%.` : `Skor ${area} mencapai ${scores[area]}%.`,
      priority: area === priority ? 'high' : 'medium',
    })),
  };
}

export function buildAssessmentReport(form: AssessmentData) {
  const scores = calculateAssessmentScores(form.answers);
  return {
    scores,
    category: getDevelopmentLevel(scores.overall).label,
    ...assessmentReportCopy(scores, form.locale === 'en' ? 'en' : 'id'),
  };
}
