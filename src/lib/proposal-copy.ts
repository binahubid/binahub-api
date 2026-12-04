import type { ProposalResult } from './pdf-service';
// Presentation-only cleanup for previously stored proposal narratives.
// Never changes proposal classification, prices, quantities, dates, or approval rules.
export function clientProposalText(value: string): string {
  return value
    .replace(/\bproposal\s+(?:standar(?:d)?|custom)(?:\s+(?:atau|or)\s+(?:standar(?:d)?|custom))?/gi, "Proposal")
    .replace(/\b(?:standard|custom)\s+(?:solution\s+)?proposal\b/gi, "Proposal")
    .replace(/\b(?:harga dasar katalog|harga katalog dasar|harga dasar ini)\b/gi, "Investasi program")
    .replace(/\b(?:standard\s+)?catalog\s+base\s+price\b/gi, "Program investment")
    .replace(/\b(?:cakupan standar katalog|ruang lingkup standar katalog)\b/gi, "Cakupan program")
    .replace(/\bstandard catalog scope\b/gi, "Program scope")
    .replace(/\bsnapshot katalog(?: resmi| mock)?\b/gi, "rincian program")
    .replace(/\bcatalog snapshot\b/gi, "program details")
    .replace(/\b(?:katalog resmi|katalog dasar)\b/gi, "program BinaHub")
    .replace(/\b(?:selected\s+)?catalog solutions\b/gi, "selected solutions")
    .replace(/\bDurasi katalog\b/gi, "Durasi program")
    .replace(/\bCatalog duration\b/gi, "Program duration")
    .replace(/\bHari pelaksanaan yang dihargai\b/gi, "Rencana pelaksanaan")
    .replace(/\bPriced delivery days\b/gi, "Planned delivery")
    .replace(/\b(?:scope|cakupan|ruang lingkup) standar\b/gi, "ruang lingkup program")
    .replace(/\bstandard scope\b/gi, "program scope")
    .replace(/\b(?:solusi|program|modul) (?:standar|custom)\b/gi, "program")
    .replace(/\b(?:standard|custom) solution\b/gi, "solution")
    .replace(/\b(?:konfirmasi|persetujuan|peninjauan) manusia\b/gi, "konfirmasi bersama")
    .replace(/\bhuman (?:confirmation|approval|review)\b/gi, "confirmation")
    .trim();
}

const narrativeFields = new Set(["subject", "opening", "proposedProgram", "timeline", "investmentNote", "nextStep", "name", "nameEn", "focus", "focusEn", "bestFor", "duration"]);
const listFields = new Set(["scope", "deliverables", "learningObjectives"]);

export function clientProposalCopy<T extends object>(proposal: T): T {
  const visit = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(visit);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [
      key,
      narrativeFields.has(key) && typeof child === "string" ? clientProposalText(child)
        : listFields.has(key) && Array.isArray(child) ? child.map((item) => typeof item === "string" ? clientProposalText(item) : item)
        : visit(child),
    ]));
  };
  return visit(proposal) as T;
}

const monetaryText = /(?:\bRp\.?\s*\d|\bIDR\s*\d|\brupiah\b|\bribu\b|\bjuta\b|\bmiliar\b|\b(?:estimasi )?investasi\b|\btarif\b|\bharga\b|\bfee\b|[$€£]\s*\d)/i;

export function publicSolutionProposal(value: ProposalResult, locale: 'id' | 'en'): ProposalResult {
  const en = locale === 'en';
  const list = (items: string[] | undefined) => items?.filter(item => !monetaryText.test(item));
  const originals: ProposalResult['selectedSolutions'] = value.selectedSolutions?.length ? value.selectedSolutions : value.commercialSnapshot?.items.map(item => ({
    code: '', name: item.name, focus: '',
  }));
  const booking = value.consultationUrl;
  const consultationUrl = booking && /^(?:https:\/\/(?:app\.)?cal\.com\/|mailto:admin@binahub\.id(?:\?|$))/.test(booking)
    ? booking : 'mailto:admin@binahub.id?subject=Diskusi%20program%20BinaHub';
  return clientProposalCopy({
    documentKind: 'preliminary',
    proposedProgram: en ? 'Recommended development programs' : 'Program pengembangan yang diusulkan',
    opening: en
      ? 'These programs respond to the needs identified in your diagnostic. Review their scope and discuss what to develop with your team.'
      : 'Program berikut disusun berdasarkan hasil diagnosis. Tinjau ruang lingkupnya, lalu diskusikan keterampilan yang ingin dikembangkan bersama tim Anda.',
    scope: list(value.scope),
    deliverables: list(value.deliverables),
    learningObjectives: list(value.learningObjectives),
    selectedSolutions: originals?.map(item => ({
      code: item.code, name: item.name, nameEn: item.nameEn,
      focus: monetaryText.test(item.focus) ? '' : item.focus,
      focusEn: item.focusEn && !monetaryText.test(item.focusEn) ? item.focusEn : undefined,
      benefits: list(item.benefits),
    })),
    consultationUrl,
    nextStep: en
      ? 'Discuss your objectives, participants, and delivery dates with a BinaHub consultant.'
      : 'Diskusikan tujuan, peserta, dan jadwal pelaksanaan dengan konsultan BinaHub.',
    isSimulation: value.isSimulation === true,
  } satisfies ProposalResult);
}
