import type { CompanyCostOfCapital } from '@moat/data-contracts';
import { unavailable, type Measure } from './multiples.ts';

export type CapitalKey = 'beta' | 'costOfCapital' | 'excessReturn';

/** Diferença menor do que a incerteza da conta: pequenas mudanças nas premissas trocam o sinal. */
export const narrowGap = 0.02;

export const capitalLabel = (metric: 'ROIC' | 'ROE') =>
  metric === 'ROIC' ? 'WACC' : 'Custo do capital próprio';

const measure = (value: number | null, gap: string | null): Measure =>
  value === null ? unavailable(gap ?? undefined) : { status: 'ok', value, reason: null };

/** Beta, custo do capital e o que o ROIC ou ROE de 12 meses rende acima dele. */
export function capitalMeasures(
  company: CompanyCostOfCapital | undefined,
  returnRate: Measure,
): Record<CapitalKey, Measure> {
  const missing = 'Custo do capital indisponível.';
  const cost = measure(company?.costOfCapital ?? null, company?.gap ?? missing);
  let excessReturn = cost;
  if (cost.value !== null)
    excessReturn =
      returnRate.value === null
        ? unavailable(returnRate.reason)
        : { status: 'ok', value: returnRate.value - cost.value, reason: null };
  return {
    beta: measure(company?.beta?.adjusted ?? null, company?.betaGap ?? missing),
    costOfCapital: cost,
    excessReturn,
  };
}
