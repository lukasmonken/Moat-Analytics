import type { CompanyHistory } from '@moat/data-contracts';
import { evolutionRows, noEbitda } from './evolutionRows';
import { yearsTotal } from './yearsTotal';

export type CashSpan = 'years' | 'year';
export type CashOrder = 'least' | 'most';
export interface CashConversion {
  name: string;
  sector: string;
  ebitda: number | null;
  cash: number | null;
  /** Caixa dividido pelo EBITDA. */
  share: number | null;
  reason: string | null;
}

/** Quanto do EBITDA virou caixa em cinco anos somados ou no último. Bancos e seguradoras ficam fora. */
export function cashConversions(
  companies: readonly { name: string; sector: string; history: CompanyHistory | null }[],
  baseYear: number,
  span: CashSpan,
): CashConversion[] {
  const count = span === 'year' ? 1 : 5;
  return companies.map(({ name, sector, history }) => {
    const first = `${baseYear - count + 1}-12-31`;
    const rows = evolutionRows(null, history, 'year', null).filter(
      ({ endDate }) => endDate >= first && endDate <= `${baseYear}-12-31`,
    );
    if (rows.length < count)
      return {
        name,
        sector,
        ebitda: null,
        cash: null,
        share: null,
        reason: history?.gap ?? 'Sem balanço de todos os anos na nossa base.',
      };
    const { part, whole, share, reason } = yearsTotal(rows, 'ebitdaCashBrl', 'ebitdaBrl');
    return {
      name,
      sector,
      ebitda: whole,
      cash: part,
      share,
      reason: share === null ? (reason ?? noEbitda) : null,
    };
  });
}

/** Do menor para o maior percentual, ou o contrário, com a posição de cada empresa. */
export function orderConversions(rows: readonly CashConversion[], order: CashOrder) {
  const sign = order === 'least' ? 1 : -1;
  const ordered = rows
    .flatMap((row) => (row.share === null ? [] : [{ ...row, share: row.share }]))
    .sort(
      (left, right) =>
        sign * (left.share - right.share) || left.name.localeCompare(right.name, 'pt-BR'),
    );
  return ordered.map((row) => ({
    ...row,
    place: ordered.findIndex(({ share }) => share === row.share) + 1,
  }));
}
export type RankedConversion = ReturnType<typeof orderConversions>[number];
