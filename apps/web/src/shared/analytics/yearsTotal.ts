import type { AnnualMeasure, EvolutionRow } from './evolutionRows';

/** Soma de dois valores em todos os anos. Falta em um ano deixa a soma sem valor. */
export function yearsTotal(
  rows: readonly EvolutionRow[],
  part: AnnualMeasure,
  whole: 'ebitdaBrl' | 'netIncomeBrl' | 'ebitdaCashBrl',
) {
  let [partTotal, wholeTotal] = [0, 0];
  for (const { label, measures } of rows)
    for (const key of [part, whole]) {
      const { value, reason } = measures[key];
      if (value === null)
        return {
          part: null,
          whole: null,
          share: null,
          reason: `${label}: ${reason ?? 'sem dado.'}`,
        };
      if (key === part) partTotal += value;
      else wholeTotal += value;
    }
  return {
    part: partTotal,
    whole: wholeTotal,
    share: wholeTotal > 0 ? partTotal / wholeTotal : null,
    reason: null,
  };
}
