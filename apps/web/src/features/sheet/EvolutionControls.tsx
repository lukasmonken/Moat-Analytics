import type { EvolutionMeasure, EvolutionPeriod } from '../../shared/analytics/evolutionRows';
import { Button } from '../../shared/ui';
import type { MeasureOption } from './evolutionMeasures';

const periods: { key: EvolutionPeriod; label: string }[] = [
  { key: 'quarter', label: 'Trimestral' },
  { key: 'year', label: 'Anual' },
];

/** Período e conta do gráfico. As contas menos usadas aparecem com "Outros". */
export function EvolutionControls({
  options,
  measure,
  period,
  othersOpen,
  annual,
  onMeasure,
  onPeriod,
  onOthers,
}: {
  options: readonly MeasureOption[];
  measure: EvolutionMeasure;
  period: EvolutionPeriod;
  othersOpen: boolean;
  /** Há série anual para mostrar. */
  annual: boolean;
  onMeasure: (measure: EvolutionMeasure) => void;
  onPeriod: (period: EvolutionPeriod) => void;
  onOthers: () => void;
}) {
  const choice = ({ key, label }: MeasureOption) => (
    <Button
      key={key}
      variant={key === measure ? 'primary' : 'secondary'}
      aria-pressed={key === measure}
      onClick={() => onMeasure(key)}
    >
      {label}
    </Button>
  );
  const others = options.filter(({ other }) => other);
  return (
    <div className="quarterly__controls">
      {annual && (
        <div className="quarterly__measures" role="group" aria-label="Período do gráfico">
          {periods.map(({ key, label }) => (
            <Button
              key={key}
              variant={key === period ? 'primary' : 'secondary'}
              aria-pressed={key === period}
              onClick={() => onPeriod(key)}
            >
              {label}
            </Button>
          ))}
        </div>
      )}
      {options.length > 1 && (
        <div className="quarterly__measures" role="group" aria-label="Conta do gráfico">
          {options.filter(({ other }) => !other).map(choice)}
          {othersOpen && others.map(choice)}
          {others.length > 0 && (
            <Button variant="secondary" aria-expanded={othersOpen} onClick={onOthers}>
              {othersOpen ? 'Menos' : 'Outros'}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
