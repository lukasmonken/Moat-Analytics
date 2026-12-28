import type { CompanyHistory, QuarterlyCompany } from '@moat/data-contracts';
import { evolutionRows, type EvolutionMeasure } from './evolutionRows';
import { quarterLabel } from './quarterlyRows';

export type ChangeSpan = 'quarter' | 'year' | 'years';
export type ChangeUnit = 'percent' | 'amount';
export type ChangeDirection = 'better' | 'worse';

export interface SpanDates {
  startDate: string;
  endDate: string;
  startLabel: string;
  endLabel: string;
}
export interface ChangeSource {
  name: string;
  sector: string;
  quarterly: QuarterlyCompany | null;
  history: CompanyHistory | null;
  /** Ano que a empresa mudou depois de entregar. */
  restatedYear: number | null;
}
export interface AccountChange {
  name: string;
  sector: string;
  before: number | null;
  after: number | null;
  /** Diferença nas margens e em reais; fração em percentual. */
  change: number | null;
  /** Por que não há comparação. */
  reason: string | null;
}

/** Abaixo disso, a conta parte de quase zero e o percentual fica enorme sem dizer nada. */
export const weakBaseShare = 0.02;

export const isMargin = (measure: EvolutionMeasure) => measure.endsWith('Margin');
const isDebt = (measure: EvolutionMeasure) =>
  measure === 'netDebtBrl' || measure === 'grossDebtBrl';

const yearBefore = (endDate: string, years: number) =>
  `${Number(endDate.slice(0, 4)) - years}${endDate.slice(4)}`;

/** O último trimestre que pelo menos metade das empresas já entregou, ou os anos do lote. */
export function spanDates(
  sources: readonly Pick<ChangeSource, 'quarterly'>[],
  baseYear: number,
  span: ChangeSpan,
): SpanDates | null {
  if (span !== 'quarter') {
    const endDate = `${baseYear}-12-31`;
    const startDate = yearBefore(endDate, span === 'year' ? 1 : 4);
    return {
      startDate,
      endDate,
      startLabel: startDate.slice(0, 4),
      endLabel: endDate.slice(0, 4),
    };
  }
  const latest = sources
    .flatMap(({ quarterly }) => quarterly?.quarters.at(-1)?.endDate ?? [])
    .sort()
    .reverse();
  const endDate = latest[Math.ceil(latest.length / 2) - 1];
  if (!endDate) return null;
  const startDate = yearBefore(endDate, 1);
  return {
    startDate,
    endDate,
    startLabel: quarterLabel(startDate),
    endLabel: quarterLabel(endDate),
  };
}

/** A mesma conta em duas datas. Bancos e seguradoras só entram no lucro. */
export function accountChanges(
  sources: readonly ChangeSource[],
  measure: EvolutionMeasure,
  span: ChangeSpan,
  dates: SpanDates,
  unit: ChangeUnit,
): AccountChange[] {
  return sources
    .filter(
      ({ quarterly, history }) =>
        measure === 'netIncomeBrl' || (history ?? quarterly)?.metric !== 'ROE',
    )
    .map(({ name, sector, quarterly, history, restatedYear }) => {
      const rows = evolutionRows(quarterly, history, span === 'quarter' ? 'quarter' : 'year', null);
      const at = (date: string) => rows.find(({ endDate }) => endDate === date);
      const [start, end] = [at(dates.startDate), at(dates.endDate)];
      const before = start?.measures[measure].value ?? null;
      const after = end?.measures[measure].value ?? null;
      const result = (change: number | null, reason: string | null = null) => ({
        name,
        sector,
        before,
        after,
        change,
        reason,
      });
      for (const [row, label] of [
        [end, dates.endLabel],
        [start, dates.startLabel],
      ] as const)
        if (row?.measures[measure].value == null)
          return result(
            null,
            `${label}: ${row?.measures[measure].reason ?? 'sem dado na nossa base.'}`,
          );
      if (before === null || after === null) return result(null, 'Sem dado.');
      if (span === 'quarter' && restatedYear === Number(dates.startDate.slice(0, 4)))
        return result(
          null,
          `A empresa mudou depois os números de ${restatedYear}, e os dois períodos têm critérios diferentes.`,
        );
      if (isMargin(measure) || unit === 'amount') return result(after - before);
      if (before <= 0 || after <= 0)
        return result(null, 'Valor negativo ou zero em um dos lados. Compare em reais.');
      const revenue = start?.measures.revenueBrl.value ?? null;
      if (revenue !== null && before < revenue * weakBaseShare)
        return result(
          null,
          `Em ${dates.startLabel}, o valor era menor que 2% da receita, e o percentual ficaria distorcido. Compare em reais.`,
        );
      return result(after / before - 1);
    });
}

/** Dívida menor é melhora. Nas outras contas, melhora é subir. */
export const improvement = (measure: EvolutionMeasure, change: number) =>
  (isDebt(measure) ? -change : change) + 0;

/** Só quem mudou na direção pedida, da maior mudança para a menor, com a posição de cada uma. */
export function orderChanges(
  rows: readonly AccountChange[],
  measure: EvolutionMeasure,
  direction: ChangeDirection,
) {
  const size = ({ change }: AccountChange) =>
    improvement(measure, change ?? 0) * (direction === 'better' ? 1 : -1);
  const ordered = rows
    .filter((row) => size(row) > 0)
    .sort(
      (left, right) => size(right) - size(left) || left.name.localeCompare(right.name, 'pt-BR'),
    );
  return ordered.map((row) => ({
    ...row,
    place: ordered.findIndex(({ change }) => change === row.change) + 1,
  }));
}
export type RankedChange = ReturnType<typeof orderChanges>[number];
