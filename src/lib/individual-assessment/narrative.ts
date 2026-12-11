import 'server-only';
import { z } from 'zod';
import { callRoutedAI } from '@/lib/ai-provider';
import type { PEReportSnapshot } from './report';

const copy = z.string().trim().min(24).max(330).refine(value =>
  !/[;@%<>\n]|\b\d+\b|https?:|\b(?:diagnosis klinis|gangguan|pasti|dijamin)\b/i.test(value));
const item = z.object({ code: z.string(), text: copy }).strict();
const output = z.object({
  personalSummary: copy,
  scoreInterpretation: copy,
  developmentRationale: z.array(item).max(3),
  programRationale: z.array(item).max(3),
}).strict();
export type PENarrative = z.infer<typeof output>;

export async function generatePENarrative(report: PEReportSnapshot): Promise<PENarrative | undefined> {
  if (!report.priorities.length) return;
  const priorities = report.priorities.map(({ code, name, reason }) => ({ code, name, reason }));
  const programs = report.solutions?.items.map(({ code, title, reason }) => ({ code, title, reason })) ?? [];
  const comparison = report.areas.map(area => ({
    area: area.name,
    result: area.selfReport.score === null || area.sjt.score === null ? 'bukti belum cukup'
      : area.selfReport.score === area.sjt.score ? 'skor sama'
        : area.selfReport.score > area.sjt.score ? 'pengalaman nyata lebih tinggi' : 'studi kasus lebih tinggi',
  }));
  const parse = (content: string) => {
    const parsed = output.parse(JSON.parse(content.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, '')));
    for (const [items, allowed] of [[parsed.developmentRationale, priorities], [parsed.programRationale, programs]] as const) {
      if (new Set(items.map(item => item.code)).size !== items.length
        || items.some(item => !allowed.some(known => known.code === item.code))) throw new Error('PE_NARRATIVE_INVALID');
    }
    return parsed;
  };
  try {
    const response = await callRoutedAI({
      purpose: 'reasoning', jsonMode: true,
      budget: { maxTokens: 1150, perAttemptTimeoutMs: 6500, totalTimeoutMs: 10000 },
      messages: [
        { role: 'system', content: 'Jelaskan hasil refleksi kerja dengan bahasa Indonesia yang sederhana dan profesional. Pakai fakta input saja. Jangan menentukan atau menyebut angka skor, menyimpulkan kepribadian, mengarang konteks, atau menjanjikan hasil. Perbandingan adalah petunjuk refleksi, bukan bukti kemampuan. personalSummary mengantar fokus yang sudah ditetapkan, scoreInterpretation menjelaskan cara membaca pola perbandingan, developmentRationale menjelaskan alasan area latihan, programRationale menjelaskan kaitan program dengan area. Pertahankan alasan kecocokan, termasuk inti atau pendukung. Masing-masing maksimal dua kalimat, tanpa titik koma. JSON dengan empat field tersebut. Dua field pertama string. Dua field terakhir array objek dengan field code dan text, pakai kode input saja.' },
        { role: 'user', content: JSON.stringify({ priorities, programs, comparison }) },
      ],
      validateContent: content => { parse(content); },
    });
    return parse(response.content);
  } catch {
    return undefined;
  }
}
