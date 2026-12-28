import type {
  LatestBalance,
  LatestCompany,
  LatestField,
} from '../../../../../packages/data-contracts/src/latest-results.ts';
import type { QuarterlyCompany } from '../../../../../packages/data-contracts/src/quarterly-results.ts';
import { quarterLabel, quarterlyRows } from './quarterlyRows.ts';

interface BeforeAfter {
  before: number | null;
  after: number | null;
  /** Fração no lucro e diferença nos outros. Null com prejuízo ou lacuna em um dos lados. */
  change: number | null;
  reason: string | null;
}
export interface LatestRow {
  name: string;
  metric: LatestCompany['metric'];
  current: LatestBalance;
  /** 3T26 */
  label: string;
  previousLabel: string | null;
  /** Lucro só do trimestre, com o mesmo trimestre do ano anterior em `before`. */
  quarter: BeforeAfter & { beforeLabel: string };
  measures: Record<LatestField, BeforeAfter>;
}

const growth = (before: number | null, after: number | null) =>
  before !== null && after !== null && before > 0 && after > 0 ? after / before - 1 : null;

/** Último balanço de cada empresa ao lado do anterior, do mais novo ao mais antigo. */
export function latestRows(companies: LatestCompany[], quarterly: QuarterlyCompany[]): LatestRow[] {
  const series = new Map(quarterly.map((company) => [company.name, company]));
  return companies
    .flatMap(({ name, metric, current, previous }): LatestRow[] => {
      if (!current) return [];
      const { referenceDate } = current;
      const year = Number(referenceDate.slice(0, 4));
      const yearAgo = `${year - 1}${referenceDate.slice(4)}`;
      const quarters = quarterlyRows(
        series.get(name) ?? { quarters: [] },
        current.restated ? year - 1 : null,
      );
      const income = (date: string) =>
        quarters.find(({ endDate }) => endDate === date)?.measures.netIncomeBrl;
      const latest = income(referenceDate);
      const measure = (field: LatestField): BeforeAfter => {
        const before = previous?.[field] ?? null;
        const after = current[field];
        const difference = before !== null && after !== null ? after - before : null;
        return {
          before,
          after,
          change: field === 'netIncomeBrl' ? growth(before, after) : difference,
          reason: current.gaps[field] ?? previous?.gaps[field] ?? null,
        };
      };
      return [
        {
          name,
          metric,
          current,
          label: quarterLabel(referenceDate),
          previousLabel: previous && quarterLabel(previous.referenceDate),
          quarter: {
            before: current.restated ? null : (income(yearAgo)?.value ?? null),
            beforeLabel: quarterLabel(yearAgo),
            after: latest?.value ?? null,
            change: latest?.change ?? null,
            reason: latest ? latest.reason : 'Resultado do trimestre ainda não disponível.',
          },
          measures: {
            netIncomeBrl: measure('netIncomeBrl'),
            returnRate: measure('returnRate'),
            leverage: measure('leverage'),
          },
        },
      ];
    })
    .sort(
      (left, right) =>
        right.current.firstReceivedAt.localeCompare(left.current.firstReceivedAt) ||
        left.name.localeCompare(right.name, 'pt-BR'),
    );
}
