import { z } from 'zod';

export const ReferralCodeSchema = z.string().trim().toUpperCase()
  .regex(/^(?:BH-[A-F0-9]{10}|[2-9A-HJ-NP-Z]{6})$/);
