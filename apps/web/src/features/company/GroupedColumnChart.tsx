import type { GroupedImage } from '../../shared/export/chartImage';
import './annual-chart.css';

/** Colunas de duas ou três empresas por período. Fica ao lado de uma tabela com os mesmos valores. */
export function GroupedColumnChart({ series, groups }: Pick<GroupedImage, 'series' | 'groups'>) {
  const known = groups.flatMap(({ values }) =>
    values.flatMap(({ value }) => (value === null ? [] : [value])),
  );
  const minimum = Math.min(0, ...known);
  const span = Math.max(0, ...known) - minimum || 1;
  const height = (value: number) => (Math.abs(value) / span) * 100;
  const baseline = height(minimum);

  return (
    <figure className="grouped-chart">
      <figcaption className="grouped-chart__legend">
        {series.map(({ name, color }) => (
          <span key={name} data-series={color}>
            {name}
          </span>
        ))}
      </figcaption>
      <div className="annual-chart__plot">
        <span className="annual-chart__baseline" style={{ bottom: `${baseline}%` }} />
        {groups.map(({ label, values }) => (
          <div className="grouped-chart__group" key={label}>
            {values.map(({ value, text }, index) => {
              const { name = '', color } = series[index] ?? {};
              const negative = value !== null && value < 0;
              const size = value === null ? 0 : height(value);
              return (
                <div
                  className="annual-chart__column"
                  key={name}
                  data-series={color}
                  title={`${name}, ${label}: ${text}`}
                >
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
                    {value === null ? '–' : text}
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="annual-chart__years">
        {groups.map(({ label }) => (
          <span key={label}>{label}</span>
        ))}
      </div>
    </figure>
  );
}
