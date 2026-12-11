import 'server-only';
import { callRoutedAI } from '@/lib/ai-provider';
import {
  buildSpinMatchingRequest, buildSpinRecommendationResult, fallbackSpinMatches, spinHasRequiredEvidence, validateSpinMatches,
} from './recommendation';

/** Validated provider adapter; persistence and delivery belong to the worker. */
export async function prepareSpinRecommendation(input: unknown, fallbackOnEmpty = false) {
  const request = buildSpinMatchingRequest(input);
  if (request.needs.summaryStatus !== 'confirmed' || !spinHasRequiredEvidence(request.needs)) {
    return buildSpinRecommendationResult(request.needs, { matches: [] });
  }
  const parse = (content: string) => {
    // JSON mode is a transport convenience. Both shape and source references are rechecked.
    if (content.length > 16_384) throw new Error('SPIN_AI_OUTPUT_INVALID');
    const trimmed=content.trim(),fenced=/^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
    const value: unknown = JSON.parse(fenced?fenced[1]:trimmed);
    validateSpinMatches(value, request.needs);
    return value;
  };
  try {
    const response = await callRoutedAI({
      purpose: 'reasoning', jsonMode: true, messages: request.messages,
      validateContent: content => { parse(content); },
      budget: { maxTokens: 2400, perAttemptTimeoutMs: 20_000, totalTimeoutMs: 40_000 },
    });
    const result = buildSpinRecommendationResult(request.needs, parse(response.content));
    if (!fallbackOnEmpty || result.publicReportDraft.recommendations.length) return result;
    const fallback = fallbackSpinMatches(request.needs);
    return fallback.matches.length ? buildSpinRecommendationResult(request.needs, fallback, undefined, true) : result;
  } catch {
    console.warn('[SPIN] AI_MATCH_UNAVAILABLE');
    const fallback = fallbackSpinMatches(request.needs);
    return buildSpinRecommendationResult(request.needs, fallback, 'AI_MATCH_UNAVAILABLE', fallback.matches.length > 0);
  }
}
