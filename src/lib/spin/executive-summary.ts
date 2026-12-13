import 'server-only';
import { z } from 'zod';
import { callRoutedAI } from '@/lib/ai-provider';
import { SPIN_DEFINITION } from './intake';
import { spinLabel, spinOptions, type SpinAnswers } from './form';
import { isSpinEvidenceSafe } from './recommendation';
import { cleanSpinPunctuation } from './report';

const output = z.object({ paragraph: z.string().trim().min(45).max(460) }).strict();
const fields = ['problemCluster', 'effects', 'benefits'] as const;

export async function generateSpinExecutiveSummary(answers: SpinAnswers): Promise<string | undefined> {
  // Only selected option labels go to the writer. Free-form examples and corrections remain in the report.
  const facts = fields.flatMap(key => {
    const field = SPIN_DEFINITION.fields.find(item => item.key === key);
    const answer = answers[key];
    const allowed = new Set(field ? spinOptions(field, answers).map(option => option.value) : []);
    if (Array.isArray(answer) ? !answer.length || answer.some(value => typeof value !== 'string' || !allowed.has(value))
      : typeof answer !== 'string' || !allowed.has(answer)) return [];
    const label = spinLabel(SPIN_DEFINITION, answers, key);
    return label && isSpinEvidenceSafe(label) ? [[key, label]] : [];
  });
  if (facts.length !== fields.length) return;
  const parse = (content: string) => {
    const paragraph = output.parse(JSON.parse(content.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ''))).paragraph;
    if (!isSpinEvidenceSafe(paragraph) || /[;\d%\n]|\b(?:Rp|pasti|diagnosis|dijamin)\b/i.test(paragraph)) throw new Error('SPIN_SUMMARY_INVALID');
    return cleanSpinPunctuation(paragraph);
  };
  const budget = { maxTokens: 550, perAttemptTimeoutMs: 4_000, totalTimeoutMs: 7_000 };
  const format = 'Balas JSON dengan satu field paragraph, paling banyak 460 karakter. Gunakan satu paragraf pendek dengan bahasa Indonesia yang lazim. Sampaikan tantangan, dampak yang dilaporkan, dan hasil yang diharapkan. Tulis kalimat utuh dan susun pilihan menjadi frasa dengan tanda baca yang benar. Jangan tambahkan data, skor, rekomendasi program, penilaian, atau janji.';
  const source = JSON.stringify(Object.fromEntries(facts));
  try {
    const draft = await callRoutedAI({ purpose: 'reasoning', jsonMode: true, budget, messages: [
      { role: 'system', content: format }, { role: 'user', content: source },
    ], validateContent: content => { parse(content); } });
    const reviewed = await callRoutedAI({ purpose: 'reasoning', jsonMode: true, budget, messages: [
      { role: 'system', content: format + ' Periksa draf dengan fakta. Buang klaim yang tidak didukung, lalu tulis ulang bagian yang kaku.' },
      { role: 'user', content: JSON.stringify({ facts: Object.fromEntries(facts), draft: parse(draft.content) }) },
    ], validateContent: content => { parse(content); } });
    return parse(reviewed.content);
  } catch {
    return undefined;
  }
}
