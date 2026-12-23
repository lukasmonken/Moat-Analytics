import type { ComparisonData } from '../company/companyQualityData';
import { compareNames } from '../screener/presentation';
import { positionWeightUnits, type PortfolioDraft } from './portfolio';

export interface SectorWeight {
  sector: string | null;
  count: number;
  weightUnits: number;
}

export function buildSectorWeights(
  draft: PortfolioDraft,
  companies: ComparisonData['companies'],
): SectorWeight[] | null {
  const sectors = new Map(companies.map(({ name, sector }) => [name, sector]));
  const groups = new Map<string | null, SectorWeight>();
  for (const [index, weightUnits] of positionWeightUnits(draft).entries()) {
    if (weightUnits === null) return null;
    const sector = sectors.get(draft.positions[index]?.name ?? '') ?? null;
    const group = groups.get(sector) ?? { sector, count: 0, weightUnits: 0 };
    group.count += 1;
    group.weightUnits += weightUnits;
    groups.set(sector, group);
  }
  return [...groups.values()].sort(
    (left, right) =>
      right.weightUnits - left.weightUnits || compareNames(left.sector ?? '', right.sector ?? ''),
  );
}
