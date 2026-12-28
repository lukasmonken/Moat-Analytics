import { ColumnChart } from './ColumnChart';
import { annualObservation, annualRate, type Company } from './companyQualityData';
import { formatRate } from './QualityHistory';

/** Colunas com o retorno anual. A tabela ao lado traz os mesmos valores e os motivos das lacunas. */
export function AnnualChart({ companies, years }: { companies: Company[]; years: number[] }) {
  const series = companies.map((company) => ({
    name: company.name,
    points: years.map((year) => {
      const value = annualRate(annualObservation(company, year));
      return { label: `${year}`, value, text: formatRate(value) };
    }),
  }));
  const known = series.flatMap(({ points }) => points.filter(({ value }) => value !== null));
  if (known.length < 2) return null;

  return (
    <div className="annual-charts" aria-hidden="true">
      {series.map(({ name, points }) => (
        <ColumnChart
          key={name}
          title={series.length > 1 ? name : undefined}
          points={points}
          scale={known}
        />
      ))}
    </div>
  );
}
