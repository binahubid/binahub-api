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
