import { spinCatalogCandidates } from './catalog';
import { spinArray, spinLabel, type SpinAnswers } from './form';
import { SPIN_DEFINITION } from './intake';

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

const clusterPrograms: Readonly<Record<string, string>> = {
  C1: 'SS-17', C2: 'SS-13', C3: 'SS-03', C4: 'SS-05', C5: 'SS-28',
  C6: 'SS-06', C7: 'SS-09', C8: 'SS-22', C9: 'SS-19', C10: 'SS-31', C11: 'SS-26',
};
const benefitPrograms: Readonly<Record<string, string>> = {
  I1: 'SS-23', I2: 'SS-03', I3: 'SS-05', I4: 'SS-17', I5: 'SS-12',
  I6: 'SS-31', I7: 'SS-19', I8: 'SS-08', investment: 'SS-26',
};
const effectPrograms: Readonly<Record<string, string>> = {
  E4: 'SS-13', E5: 'SS-17', E6: 'SS-05', E7: 'SS-08',
};

type Revisions = Partial<Record<'situation' | 'problem' | 'impact' | 'outcome', string>>;

export function spinQuestionnairePrograms(answers: SpinAnswers, revisions: Revisions = {}) {
  if (!revisions.problem) {
    const symptoms = spinSymptomPrograms(answers);
    if (symptoms.length) return symptoms.map(({ program, symptom }) => ({
      program, field: 'symptoms',
      focus: spinLabel(SPIN_DEFINITION, { ...answers, symptoms: [symptom] }, 'symptoms'),
    }));
  }

  const candidates = spinCatalogCandidates(answers.spiritualOptIn === 'yes' ? 'yes' : 'unknown');
  const fromCodes = (field: string, codes: string[], mapping: Readonly<Record<string, string>>) => {
    const used = new Set<string>();
    return codes.flatMap(answer => {
      const program = candidates.find(item => item.code === mapping[answer]);
      if (!program || used.has(program.code)) return [];
      used.add(program.code);
      return [{ program, field, focus: spinLabel(SPIN_DEFINITION, { ...answers,
        [field]: field === 'problemCluster' ? answer : [answer],
      }, field) }];
    }).slice(0, 3);
  };
  const cluster = revisions.problem ? [] : fromCodes('problemCluster', [String(answers.problemCluster)], clusterPrograms);
  if (cluster.length) return cluster;
  const benefits = revisions.outcome ? [] : fromCodes('benefits', spinArray(answers, 'benefits'), benefitPrograms);
  if (benefits.length) return benefits;
  return revisions.impact ? [] : fromCodes('effects', spinArray(answers, 'effects'), effectPrograms);
}
