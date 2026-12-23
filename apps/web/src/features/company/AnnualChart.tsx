import { annualObservation, annualRate, type Company } from './companyQualityData';
import { formatRate } from './QualityHistory';
import './annual-chart.css';

/** Colunas com o retorno anual. A tabela ao lado traz os mesmos valores e os motivos das lacunas. */
export function AnnualChart({ companies, years }: { companies: Company[]; years: number[] }) {
  const series = companies.map((company) => ({
    name: company.name,
    values: years.map((year) => ({ year, value: annualRate(annualObservation(company, year)) })),
  }));
  const known = series.flatMap(({ values }) =>
    values.flatMap(({ value }) => (value === null ? [] : [value])),
  );
  if (known.length < 2) return null;
  const minimum = Math.min(0, ...known);
  const span = Math.max(0, ...known) - minimum || 1;
  const height = (value: number) => (value / span) * 100;
  const baseline = height(-minimum);

  return (
    <div className="annual-charts" aria-hidden="true">
      {series.map(({ name, values }) => (
        <figure className="annual-chart" key={name}>
          {series.length > 1 && <figcaption>{name}</figcaption>}
          <div className="annual-chart__plot">
            <span className="annual-chart__baseline" style={{ bottom: `${baseline}%` }} />
            {values.map(({ year, value }) => {
              if (value === null) {
                return (
                  <div className="annual-chart__column" key={year}>
                    <span className="annual-chart__value" style={{ bottom: `${baseline}%` }}>
                      sem dado
                    </span>
                  </div>
                );
              }
              const negative = value < 0;
              const size = Math.abs(height(value));
              return (
                <div className="annual-chart__column" key={year}>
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
                    {formatRate(value)}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="annual-chart__years">
            {values.map(({ year }) => (
              <span key={year}>{year}</span>
            ))}
          </div>
        </figure>
      ))}
    </div>
  );
}
