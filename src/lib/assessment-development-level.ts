export const MATURITY_LEVELS = [
  { label: 'Beginner', min: 0, max: 39 },
  { label: 'Intermediate', min: 40, max: 60 },
  { label: 'Advanced', min: 61, max: 80 },
  { label: 'Expert', min: 81, max: 100 },
] as const;

export function getDevelopmentLevel(score: number) {
  return MATURITY_LEVELS.find(level => score >= level.min && score <= level.max) ?? MATURITY_LEVELS[0];
}
