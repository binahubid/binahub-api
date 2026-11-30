import { z } from 'zod';
import source from '@/data/spin-catalog-v7.json';

export const SIGNATURE_DICTIONARY_VERSION = '5.1-pilot';
export const SIGNATURE_COMPETENCY_FRAMEWORK = 'signature-2026-competency-v5-1-pilot';

const names = z.array(z.string().min(1)).min(1);
const moduleSchema = z.object({
  code: z.string().regex(/^SS-\d{2}$/),
  name: z.string().min(1),
  area: z.enum(['self', 'team', 'organization']),
  specialProgram: z.boolean(),
  descriptor: z.string().min(1),
  serviceBrand: z.string().min(1),
  audience: z.string().nullable(),
  format: z.string().nullable(),
  duration: z.string().min(1),
  capacity: z.string().min(1),
  objectives: z.array(z.object({ id: z.string(), text: z.string().min(1) }).strict()).min(1),
  content: names,
  outputs: names,
  core: names,
  secondary: names,
  note: z.string().nullable(),
  pricingModel: z.string(),
  dailyRateIdr: z.number().int().positive().nullable(),
  allowedDays: z.array(z.number().int().positive()),
}).strict();

const catalogSchema = z.object({
  schemaVersion: z.literal(2),
  catalogVersion: z.literal('7.0-SS32'),
  scopeVersion: z.literal('spin-ss01-32-v2'),
  sourceFile: z.literal('BinaHub_Signature_Solutions_Catalog_2026_V7.docx'),
  sourceSha256: z.literal('7430afcec2bfeb91ed7c4f3372411689f9ec8fca5e055d4c26792df503d7a25f'),
  dictionaryVersion: z.literal(SIGNATURE_DICTIONARY_VERSION),
  dictionarySourceSha256: z.literal('e62ce889dc05f453b9c3f21a20760b4af1016b439072c667e9b69e4d53e8ecc7'),
  scopeCodes: z.array(z.string()).length(32),
  excludedCodes: z.tuple([]),
  modules: z.array(moduleSchema).length(32),
}).strict();

export type SpinCatalogModule = z.infer<typeof moduleSchema>;

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
  return value;
}

export function validateSpinCatalog(value: unknown) {
  const catalog = catalogSchema.parse(value);
  const expected = Array.from({ length: 32 }, (_, i) => 'SS-' + String(i + 1).padStart(2, '0'));
  if (catalog.scopeCodes.some((code, i) => code !== expected[i])
    || catalog.modules.some((module, i) => module.code !== expected[i])) throw new Error('SPIN_CATALOG_SCOPE_INVALID');
  for (const product of catalog.modules) {
    if (product.objectives.some((item, i) => item.id !== product.code + '.LO' + String(i + 1).padStart(2, '0'))) {
      throw new Error('SPIN_CATALOG_OBJECTIVE_INVALID');
    }
    const competencies = [...product.core, ...product.secondary];
    if (new Set(competencies).size !== competencies.length || product.specialProgram !== (product.code === 'SS-27')) {
      throw new Error('SPIN_CATALOG_MAPPING_INVALID');
    }
    const daily = /^Tarif Harian (Standar|Khusus)$/.test(product.pricingModel);
    const rate = product.code === 'SS-22' ? 30_000_000 : 25_000_000;
    if ((daily && (product.dailyRateIdr !== rate || !product.allowedDays.length))
      || (!daily && (product.dailyRateIdr !== null || product.allowedDays.length))) {
      throw new Error('SPIN_CATALOG_PRICE_INVALID');
    }
  }
  return freeze(catalog);
}

export const SPIN_CATALOG = validateSpinCatalog(source);

export function spinCatalogCandidates(spiritualOptIn: 'yes' | 'no' | 'unknown') {
  return SPIN_CATALOG.modules.filter(module => !module.specialProgram || spiritualOptIn === 'yes');
}

export function requiresProgramDiscovery(program: SpinCatalogModule) {
  return program.area === 'organization' || program.code === 'SS-32';
}

export function spinMatchingCards(spiritualOptIn: 'yes' | 'no' | 'unknown') {
  return spinCatalogCandidates(spiritualOptIn).map(({ code, name, area, objectives, audience, core, secondary }) => ({
    code, name, area, objectives, audience, core, secondary,
  }));
}
