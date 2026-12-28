import './annual-chart.css';

export interface ChartPoint {
  label: string;
  value: number | null;
  text: string;
}

/** Colunas de uma série no tempo. Fica ao lado de uma tabela com os mesmos valores. */
export function ColumnChart({
  title,
  points,
  scale = points,
  series,
}: {
  title?: string | undefined;
  points: ChartPoint[];
  /** Pontos que definem a escala. Gráficos lado a lado usam os de todas as empresas. */
  scale?: ChartPoint[];
  /** Posição da cor da empresa na comparação. */
  series?: number | undefined;
}) {
  const known = scale.flatMap(({ value }) => (value === null ? [] : [value]));
  const minimum = Math.min(0, ...known);
  const span = Math.max(0, ...known) - minimum || 1;
  const height = (value: number) => (value / span) * 100;
  const baseline = height(-minimum);

  return (
    <figure className="annual-chart" data-series={series}>
      {title && <figcaption>{title}</figcaption>}
      <div className="annual-chart__plot">
        <span className="annual-chart__baseline" style={{ bottom: `${baseline}%` }} />
        {points.map(({ label, value, text }) => {
          if (value === null) {
            return (
              <div className="annual-chart__column" key={label}>
                <span className="annual-chart__value" style={{ bottom: `${baseline}%` }}>
                  sem dado
                </span>
              </div>
            );
          }
          const negative = value < 0;
          const size = Math.abs(height(value));
          return (
            <div className="annual-chart__column" key={label}>
              <span
                className="annual-chart__bar"
                data-negative={negative}
                style={{
                  bottom: `${negative ? baseline - size : baseline}%`,
                  height: `${size}%`,
                }}
              />
              <span
                className="annual-chart__value"
                data-negative={negative}
                style={{ bottom: `${negative ? baseline - size : baseline + size}%` }}
              >
                {text}
              </span>
            </div>
          );
        })}
      </div>
      <div className="annual-chart__years">
        {points.map(({ label }) => (
          <span key={label}>{label}</span>
        ))}
      </div>
    </figure>
  );
}
