import { useState } from 'react';
import type { EvolutionMeasure, EvolutionPeriod } from '../../shared/analytics/evolutionRows';
import { measures, type MeasureOption } from './evolutionMeasures';

/** Escolhas do gráfico. Uma conta que a empresa nova não tem dá lugar à primeira disponível. */
export function useEvolutionChoice(
  options: readonly MeasureOption[],
  annualOnly: boolean,
  initial: EvolutionMeasure = 'revenueBrl',
) {
  const [choice, setChosen] = useState<EvolutionMeasure | null>(null);
  const chosen = choice ?? initial;
  const [chosenPeriod, setPeriod] = useState<EvolutionPeriod>('quarter');
  const [othersOpen, setOthersOpen] = useState(false);
  const measure =
    options.find(({ key }) => key === chosen) ?? options[0] ?? (measures[0] as MeasureOption);
  const period: EvolutionPeriod = annualOnly ? 'year' : chosenPeriod;
  return {
    measure,
    period,
    othersOpen,
    setMeasure: setChosen,
    setPeriod,
    toggleOthers() {
      // Fechar com uma conta de "Outros" escolhida deixaria o gráfico sem botão marcado.
      if (othersOpen && measure.other) setChosen(null);
      setOthersOpen(!othersOpen);
    },
  };
}
