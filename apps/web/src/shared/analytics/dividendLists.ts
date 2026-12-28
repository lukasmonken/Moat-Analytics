import type { CompanyHistory } from '@moat/data-contracts';
import { evolutionRows, noProfit } from './evolutionRows';
import { yearsTotal } from './yearsTotal';

/**
 * Parte do lucro distribuída, ou quanto do pagamento o caixa antes do imposto não cobriu. Com o imposto
 * estimado de 34%, entrariam empresas que pagam menos imposto e geraram o bastante.
 */
export type DividendList = 'payout' | 'cash';
export interface DividendRow {
  name: string;
  sector: string;
  paid: number | null;
  /** Lucro ou caixa, somados nos cinco anos. */
  base: number | null;
  /** Fração do lucro em `payout`; reais que o caixa não cobriu em `cash`. */
  value: number | null;
  paidYears: number;
  lossYears: number;
  reason: string | null;
}

const span = 5;

/** Cinco exercícios somados. Bancos e seguradoras não têm EBITDA e ficam fora da lista de caixa. */
export function dividendRows(
  companies: readonly {
    name: string;
    sector: string;
    metric: 'ROIC' | 'ROE';
    history: CompanyHistory | null;
  }[],
  baseYear: number,
  list: DividendList,
): DividendRow[] {
  return companies
    .filter(({ metric }) => list === 'payout' || metric === 'ROIC')
    .map(({ name, sector, history }) => {
      const rows = evolutionRows(null, history, 'year', null).filter(
        ({ endDate }) => endDate > `${baseYear - span}-12-31` && endDate <= `${baseYear}-12-31`,
      );
      const total = yearsTotal(
        rows,
        'dividendsJcpBrl',
        list === 'payout' ? 'netIncomeBrl' : 'ebitdaCashBrl',
      );
      const count = (key: 'dividendsJcpBrl' | 'netIncomeBrl', sign: number) =>
        rows.filter(({ measures }) => (measures[key].value ?? 0) * sign > 0).length;
      const result = {
        name,
        sector,
        paid: total.part,
        base: total.whole,
        value: null,
        paidYears: count('dividendsJcpBrl', 1),
        lossYears: count('netIncomeBrl', -1),
      };
      if (rows.length < span)
        return {
          ...result,
          paid: null,
          base: null,
          reason: history?.gap ?? 'Sem balanço de todos os anos na nossa base.',
        };
      if (total.part === null || total.whole === null) return { ...result, reason: total.reason };
      if (list === 'cash') {
        const base = rows.reduce(
          (sum, { measures }) => sum + (measures.estimatedTaxBrl.value ?? 0),
          total.whole,
        );
        // Caixa negativo não aumenta o que foi pago aos sócios.
        return {
          ...result,
          base,
          value: Math.max(0, total.part - Math.max(0, base)),
          reason: null,
        };
      }
      return { ...result, value: total.share, reason: total.share === null ? noProfit : null };
    });
}

/** Do maior para o menor, com a posição. Na lista de caixa, só quem pagou mais do que gerou. */
export function orderDividends(rows: readonly DividendRow[], list: DividendList) {
  const ordered = rows
    .flatMap((row) =>
      row.value === null ||
      row.paid === null ||
      row.base === null ||
      (list === 'cash' && row.value === 0)
        ? []
        : [{ ...row, value: row.value, paid: row.paid, base: row.base }],
    )
    .sort(
      (left, right) => right.value - left.value || left.name.localeCompare(right.name, 'pt-BR'),
    );
  return ordered.map((row) => ({
    ...row,
    place: ordered.findIndex(({ value }) => value === row.value) + 1,
  }));
}
export type RankedDividend = ReturnType<typeof orderDividends>[number];
