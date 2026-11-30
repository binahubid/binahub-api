import 'server-only';
import { z } from 'zod';
import { SpinError, spinChallenge } from './intake';

const action = 'spin_submit';
const siteverify = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const resultSchema = z.object({
  success: z.boolean(),
  hostname: z.string().optional(),
  action: z.string().optional(),
  cdata: z.string().optional(),
  'error-codes': z.array(z.string()).optional(),
});

function turnstileConfig() {
  const siteKey = process.env.SPIN_TURNSTILE_SITE_KEY?.trim();
  const secret = process.env.SPIN_TURNSTILE_SECRET_KEY?.trim();
  if (!siteKey && !secret) return null;
  if (!siteKey || !secret) throw new SpinError('SPIN_VERIFICATION_UNAVAILABLE');
  return { siteKey, secret };
}

export function spinVerification(id: string) {
  const config = turnstileConfig();
  if (config) return { turnstile: { siteKey: config.siteKey, action } };
  return { challenge: spinChallenge(id).label };
}

export async function verifySpinSubmission(id: string, proof: { turnstileToken?: string; challengeAnswer?: number }) {
  const config = turnstileConfig();
  if (!config) {
    if (proof.challengeAnswer !== spinChallenge(id).answer) throw new SpinError('SPIN_CHALLENGE_INVALID');
    return;
  }
  if (!proof.turnstileToken) throw new SpinError('SPIN_TURNSTILE_REQUIRED');

  let result: z.infer<typeof resultSchema>;
  let hostname: string;
  try {
    hostname = new URL(process.env.APP_PUBLIC_URL || 'https://app.binahub.id').hostname;
    const response = await fetch(siteverify, {
      method: 'POST',
      body: new URLSearchParams({ secret: config.secret, response: proof.turnstileToken }),
      signal: AbortSignal.timeout(6000),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('Turnstile validation request failed');
    result = resultSchema.parse(await response.json());
  } catch {
    throw new SpinError('SPIN_VERIFICATION_UNAVAILABLE');
  }

  if (result['error-codes']?.some((code) => ['internal-error', 'invalid-input-secret', 'missing-input-secret'].includes(code))) {
    throw new SpinError('SPIN_VERIFICATION_UNAVAILABLE');
  }
  if (!result.success || result.hostname !== hostname || result.action !== action || result.cdata !== id) {
    throw new SpinError('SPIN_TURNSTILE_INVALID');
  }
}
