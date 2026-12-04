/** Presentation only: preserve submitted words; do not invent an AI summary. */
export function spinSummaryPoints(text:string):string[]{
 return [...new Set(text.split(/\s*·\s*|;\s*|\n+/).map(value=>value.trim().replace(/^[.;\s]+|[;\s]+$/g,'')).filter(Boolean))];
}

export function spinSummaryParagraph(value: string): string {
  return value.split(/\s*·\s*/).map(part => part.trim()).filter(Boolean)
    .map(part => /[.!?]$/.test(part) ? part : part + '.').join(' ');
}
