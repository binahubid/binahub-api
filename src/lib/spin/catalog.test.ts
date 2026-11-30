import { describe, expect, it } from 'vitest';
import source from '@/data/spin-catalog-v7.json';
import { SPIN_CATALOG, spinCatalogCandidates, spinMatchingCards, validateSpinCatalog } from './catalog';

describe('SPIN catalog source and scope', () => {
  it('preserves V7 and V5.1 provenance and supports the 32 approved Solutions', () => {
    expect(SPIN_CATALOG.catalogVersion).toBe('7.0-SS32');
    expect(SPIN_CATALOG.scopeCodes).toEqual(Array.from({ length: 32 }, (_, i) => `SS-${String(i + 1).padStart(2, '0')}`));
    expect(SPIN_CATALOG.excludedCodes).toEqual([]);
    expect(SPIN_CATALOG.sourceSha256).toHaveLength(64);
  });
  it('places the 32 solutions in three areas and identifies the special program', () => {
    expect(SPIN_CATALOG.modules.filter(item => item.area === 'self')).toHaveLength(12);
    expect(SPIN_CATALOG.modules.filter(item => item.area === 'team')).toHaveLength(11);
    expect(SPIN_CATALOG.modules.filter(item => item.area === 'organization')).toHaveLength(9);
    expect(SPIN_CATALOG.modules.filter(item => item.specialProgram).map(item => item.code)).toEqual(['SS-27']);
    expect(SPIN_CATALOG.modules[9]).toMatchObject({ name: 'Coaching Skills for Leaders', area: 'team', serviceBrand: 'BinaLab' });
    expect(SPIN_CATALOG.modules[9].note).toContain('bukan layanan coaching individual');
  });
  it.each(['no', 'unknown'] as const)('does not offer spiritual content for %s consent', consent => {
    expect(spinCatalogCandidates(consent)).toHaveLength(31);
    expect(spinCatalogCandidates(consent).some(item => item.code === 'SS-27')).toBe(false);
  });
  it('permits the special candidate only after explicit yes', () => {
    expect(spinCatalogCandidates('yes')).toHaveLength(32);
  });
  it('retains source objectives without declaring an instrument score', () => {
    for (const product of SPIN_CATALOG.modules) {
      expect(product.objectives.length).toBeGreaterThan(0);
      for (const [index, item] of product.objectives.entries()) {
        expect(item.id).toBe(product.code + '.LO' + String(index + 1).padStart(2, '0'));
      }
    }
  });
  it('only sends program-matching fields to the model', () => {
    for (const item of spinMatchingCards('no')) expect(Object.keys(item).sort()).toEqual(['area', 'audience', 'code', 'core', 'name', 'objectives', 'secondary']);
  });
  it('separates mapped core and secondary competencies', () => {
    const cards = spinMatchingCards('no');
    expect(cards.find(item => item.code === 'SS-04')).toMatchObject({
      core: ['Communication', 'Presentation & Public Speaking', 'Professional Presence'],
      secondary: ['Influencing'],
    });
    expect(cards.find(item => item.code === 'SS-31')?.core).toEqual(['Risk Management', 'Risk Taking']);
    expect(cards.find(item => item.code === 'SS-32')?.secondary).toContain('Information Literacy & Critical Evaluation');
    expect(SPIN_CATALOG.modules.flatMap(item => item.core)).toHaveLength(77);
    expect(SPIN_CATALOG.modules.flatMap(item => item.secondary)).toHaveLength(97);
  });
  it('keeps package/custom models separate from fixed daily tariffs', () => {
    expect(SPIN_CATALOG.modules.find(item => item.code === 'SS-11')).toMatchObject({ dailyRateIdr: null, allowedDays: [] });
    expect(SPIN_CATALOG.modules.find(item => item.code === 'SS-18')).toMatchObject({ dailyRateIdr: null });
    expect(SPIN_CATALOG.modules.find(item => item.code === 'SS-32')).toMatchObject({ dailyRateIdr: null, allowedDays: [] });
    expect(SPIN_CATALOG.modules.find(item => item.code === 'SS-22')).toMatchObject({ dailyRateIdr: 30_000_000, allowedDays: [2, 3, 4, 5] });
  });
  it('freezes nested catalog values', () => {
    expect(Object.isFrozen(SPIN_CATALOG.modules[0].objectives[0])).toBe(true);
    expect(() => { SPIN_CATALOG.modules[0].name = 'Changed'; }).toThrow();
  });
  it.each(['missing', 'duplicate', 'wrong_objective', 'invented_price', 'wrong_hash'])('rejects %s source corruption', kind => {
    const broken = structuredClone(source);
    if (kind === 'missing') broken.modules.pop();
    if (kind === 'duplicate') broken.modules[1].code = 'SS-01';
    if (kind === 'wrong_objective') broken.modules[0].objectives[0].id = 'SS-29.LO01';
    if (kind === 'invented_price') broken.modules[0].dailyRateIdr = 1;
    if (kind === 'wrong_hash') broken.sourceSha256 = '0'.repeat(64);
    expect(() => validateSpinCatalog(broken)).toThrow();
  });
});
