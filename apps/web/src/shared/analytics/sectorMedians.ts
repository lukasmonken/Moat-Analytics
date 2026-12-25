import type { Measure, MultipleKey } from './multiples';

/** Com menos empresas, a mediana não aparece. */
export const minimumPeers = 3;
/** Abaixo disso, a mediana aparece como comparação fraca. */
export const solidPeers = 5;

export const multipleKeys = [
  'priceEarnings',
  'priceBook',
  'priceSales',
  'evEbitda',
  'evEbit',
  'evSales',
  'dividendYield',
] as const satisfies readonly MultipleKey[];

const holding = 'Emp. Adm. Part. - ';
// A CVM abrevia estes dois setores quando a companhia é holding.
const holdingNames: Record<string, string> = {
  'Const. Civil, Mat. Const. e Decoração': 'Construção Civil, Mat. Constr. e Decoração',
  'Máqs., Equip., Veíc. e Peças': 'Máquinas, Equipamentos, Veículos e Peças',
};

/** Setor da CVM sem a marca de holding, que separa empresas do mesmo ramo. */
export function sectorGroup(sector: string) {
  if (!sector.startsWith(holding)) return sector;
  const name = sector.slice(holding.length);
  return holdingNames[name] ?? name;
}

export interface SectorMedian {
  /** Null com menos de três empresas com o múltiplo. */
  value: number | null;
  /** Empresas com o múltiplo, incluída a própria. */
  count: number;
}

export interface SectorSummary {
  sector: string;
  companies: number;
  medians: Record<MultipleKey, SectorMedian>;
}

function median(values: number[]): SectorMedian {
  const count = values.length;
  if (count < minimumPeers) return { value: null, count };
  const sorted = [...values].sort((left, right) => left - right);
  const middle = sorted.slice(Math.ceil(count / 2) - 1, Math.floor(count / 2) + 1);
  return { value: middle.reduce((sum, value) => sum + value, 0) / middle.length, count };
}

/** Mediana de cada múltiplo por setor, só com as empresas em que ele se aplica. */
export function sectorMedians(
  companies: readonly { sector: string; measures: Record<MultipleKey, Measure> }[],
): Map<string, SectorSummary> {
  const groups = new Map<string, Record<MultipleKey, Measure>[]>();
  for (const { sector, measures } of companies) {
    const name = sectorGroup(sector);
    groups.set(name, [...(groups.get(name) ?? []), measures]);
  }
  return new Map(
    [...groups].map(([sector, members]) => [
      sector,
      {
        sector,
        companies: members.length,
        medians: Object.fromEntries(
          multipleKeys.map((key) => [
            key,
            median(members.flatMap((measures) => measures[key].value ?? [])),
          ]),
        ) as Record<MultipleKey, SectorMedian>,
      },
    ]),
  );
}
