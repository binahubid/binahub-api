import type { ProposalSnapshot } from "./proposal";
import { SPIN_DEFINITION } from "../spin/intake";
import { spinArray, spinLabel, spinOptions, type SpinAnswers } from "../spin/form";

const pending = "Belum disepakati";
const measureLabels = SPIN_DEFINITION.fields.find(field => field.key === "successMeasures")?.options ?? [];

export function proposalClientNeeds(answers: SpinAnswers) {
  const label = (key: string) => answers[key] == null ? "" : spinLabel(SPIN_DEFINITION, answers, key);
  const challenge = answers.problemCluster === "other" ? label("problemOther")
    : answers.problemCluster === "C0" ? "" : label("problemCluster");
  return {
    challenge,
    example: label("example"),
    goal: answers.outcomeHelp === "own" ? label("desiredOutcome") : "",
    measures: spinArray(answers, "successMeasures"),
    measureDetail: label("measureDetail"),
  };
}

const displayText = (value: string) => value.trim().replace(/(?:\.\s*)?;\s*/g, ". ").replace(/\s*·\s*/g, " ").trim();
const sentence = (value: string) => /[.!?]$/.test(value) ? value : value + ".";

export function proposalMeasurementDefaults(answers: SpinAnswers) {
  const { challenge, example, goal } = proposalClientNeeds(answers);
  const selectedText = (key: "symptoms" | "benefits", otherKey: "symptomOther" | "benefitOther") => {
    const field = SPIN_DEFINITION.fields.find(field => field.key === key);
    if (!field) return "";
    const selected = spinArray(answers, key);
    return spinOptions(field, answers)
      .filter(option => selected.includes(option.value) && option.value !== "unknown")
      .map(option => option.value === "other" ? String(answers[otherKey] ?? "") : option.label)
      .map(displayText)
      .filter(Boolean)
      .map(sentence)
      .join(" ");
  };
  return {
    baseline: displayText(example || selectedText("symptoms", "symptomOther") || challenge).slice(0, 500).trimEnd(),
    successTarget: displayText(goal || selectedText("benefits", "benefitOther")).slice(0, 500).trimEnd(),
  };
}

type TableRow = [string, string, string];

const followUp = "30 hari setelah program.";
const lastAndAfter = "Hari terakhir program dan " + followUp;
const measures: Record<string, TableRow> = {
  M1: ["Penerapan keterampilan", "Peserta mencatat contoh penerapan keterampilan yang dipelajari dalam pekerjaan.", followUp],
  M2: ["Perubahan perilaku kerja", "Atasan atau rekan kerja mencatat contoh perilaku yang disepakati bersama.", followUp],
  M3: ["Umpan balik peserta dan pihak terkait", "Kumpulkan umpan balik singkat tentang hasil pembelajaran dan penerapannya.", lastAndAfter],
  M4: ["Perubahan hasil evaluasi", "Bandingkan hasil evaluasi atau asesmen dengan kriteria yang sama.", "Sebelum dan pada hari terakhir program."],
  M5: ["Kemajuan indikator kerja klien", "Tinjau data indikator kerja yang telah dipantau klien sebelum dan setelah program.", "Sebelum program dan " + followUp],
};

const teamRows: { design: TableRow; measure: TableRow }[] = [
  {
    design: ["Kepercayaan antardivisi", "Simulasi dan refleksi tim untuk mengenali perilaku yang membangun kepercayaan.",
      "Tim mengenali perilaku yang memperkuat atau menghambat kepercayaan antardivisi."],
    measure: ["Kepercayaan dan keterbukaan",
      "Bandingkan survei singkat tentang kenyamanan menyampaikan kendala dan meminta bantuan kepada divisi lain.",
      "Sebelum program dan " + followUp],
  },
  {
    design: ["Koordinasi kerja", "Peserta membagi peran dan berkolaborasi untuk mencapai satu tujuan bersama.",
      "Tim menyepakati cara berkoordinasi lintas divisi dan menentukan tindak lanjut."],
    measure: ["Koordinasi antardivisi",
      "Tinjau kesepakatan tim. Catat tindakan yang memiliki penanggung jawab dan tenggat, lalu periksa penerapannya.",
      lastAndAfter],
  },
  {
    design: ["Perbedaan sudut pandang", "Peserta berlatih mendengarkan dan menanggapi pandangan yang berbeda secara konstruktif.",
      "Tim menyepakati cara membahas perbedaan saat bekerja lintas divisi."],
    measure: ["Komunikasi saat berbeda pendapat",
      "Fasilitator mengamati latihan. Saat tindak lanjut, atasan atau rekan kerja mencatat contoh penerapan.",
      lastAndAfter],
  },
];

export function deliveryProposalContent(proposal: ProposalSnapshot) {
  const { summary, clientNeeds, programs } = proposal;
  const oldProblem = summary.problem.split(" · ");
  const challenge = displayText(clientNeeds?.challenge || oldProblem[0] || "");
  const example = displayText(clientNeeds?.example || "");
  const goal = displayText(proposal.successTarget || clientNeeds?.goal || (clientNeeds ? "" : summary.outcome.split(" · ")[0] || ""));
  const selectedMeasures = clientNeeds?.measures ?? measureLabels.filter(option =>
    summary.outcome.includes(option.label)).map(option => option.value);
  const clientProblem = [summary.problem, challenge, example].join(" ");
  const teamCase = programs.some(program => program.code === "SS-11") &&
    /\b(?:antardivisi|antar\s+(?:divisi|bagian|unit|fungsi)|lintas\s+(?:divisi|fungsi))\b/i.test(clientProblem) &&
    /percaya|konflik|tidak harmonis/i.test(clientProblem);
  const displayChallenge = teamCase
    ? "Koordinasi dan kepercayaan antardivisi perlu diperkuat."
    : challenge && challenge !== "Belum ditentukan" ? sentence(challenge) : "Prioritas pengembangan akan diselaraskan bersama klien.";
  const exampleText = example && example !== challenge && !teamCase ? sentence(example) : "";
  const firstOutput = programs[0]?.outputs?.[0] || programs[0]?.objectives?.[0];
  const agreedGoal = goal && !/^(?:belum ditentukan|sasaran awal perlu dibahas)/i.test(goal) ? sentence(goal) : "";
  const design = programs.flatMap(program => {
    if (teamCase && program.code === "SS-11") {
      return teamRows.map(({ design: [need, activity, outcome] }) => ({
        need, program: program.name, activities: [activity], outcomes: [outcome],
      }));
    }
    return [{
      need: displayChallenge,
      program: program.name,
      activities: (program.components?.length ? program.components : program.objectives).map(displayText).filter(Boolean),
      outcomes: (program.outputs ?? []).map(displayText).filter(Boolean),
    }];
  });
  const measurement = teamCase ? teamRows.map(row => row.measure) : selectedMeasures.flatMap(code => {
    const row = measures[code];
    if (!row) return [];
    if (code === "M5" && clientNeeds?.measureDetail) {
      return [[displayText(clientNeeds.measureDetail), row[1], row[2]] satisfies TableRow];
    }
    return [row];
  });
  return {
    executive: [displayChallenge, exampleText, teamCase
      ? "BinaHub mengusulkan Team Building agar peserta dapat berlatih bekerja sama dan memahami sudut pandang divisi lain."
      : ""].filter(Boolean).join(" "),
    scopeSummary: teamCase
      ? "Simulasi dan tantangan kolaboratif, latihan komunikasi, refleksi tim, serta perumusan kesepakatan dan tindak lanjut."
      : undefined,
    outcome: agreedGoal || (teamCase ? teamRows[1].design[2] : firstOutput) || pending,
    design,
    measurement: measurement.length ? measurement : [measures.M2],
  };
}
