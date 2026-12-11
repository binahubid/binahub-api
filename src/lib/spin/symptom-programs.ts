import { spinCatalogCandidates } from './catalog';
import { spinArray, type SpinAnswers } from './form';

// Q05 codes are scoped to the Q04 problem cluster. Each mapping describes a
// specific catalog focus and is used only to surface options for human review.
const symptomPrograms: Record<string, Record<string, string>> = {
  C1: { S1: "SS-17", S2: "SS-17", S3: "SS-10", S4: "SS-07" },
  C2: { S1: "SS-04", S2: "SS-13", S3: "SS-12", S4: "SS-13" },
  C3: { S1: "SS-03", S2: "SS-03", S3: "SS-02", S4: "SS-03" },
  C4: { S1: "SS-05", S2: "SS-05", S3: "SS-05", S4: "SS-05" },
  C5: { S1: "SS-28", S2: "SS-28" },
  C6: { S1: "SS-06", S2: "SS-06", S3: "SS-06", S4: "SS-06" },
  C7: { S1: "SS-09", S2: "SS-24", S3: "SS-09", S4: "SS-09" },
  C8: { S1: "SS-22", S2: "SS-22", S3: "SS-29", S4: "SS-22" },
  C9: { S1: "SS-18", S2: "SS-19", S3: "SS-23", S4: "SS-23" },
  C10: { S1: "SS-31", S2: "SS-31", S3: "SS-31" },
  C11: { S1: "SS-26", S2: "SS-26", S3: "SS-26", S4: "SS-26" },
};

export function spinSymptomPrograms(answers: SpinAnswers) {
  const options = symptomPrograms[String(answers.problemCluster)] ?? {};
  const candidates = spinCatalogCandidates(answers.spiritualOptIn === 'yes' ? 'yes' : 'unknown');
  const audiences = spinArray(answers, 'audienceGroups');
  const leadership = audiences.length === 1 && ['new_leader', 'manager', 'senior_leader'].includes(audiences[0]);
  const codes = new Set<string>();
  return spinArray(answers, 'symptoms').flatMap(symptom => {
    const code = options[symptom];
    if (!code || codes.has(code) || (code === 'SS-10' && !leadership)) return [];
    const program = candidates.find(item => item.code === code);
    if (!program) return [];
    codes.add(code);
    return [{ program, symptom }];
  }).slice(0, 3);
}
