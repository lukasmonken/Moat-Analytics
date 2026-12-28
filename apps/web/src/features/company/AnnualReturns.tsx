import { Table } from '../../shared/ui';
import { AnnualChart } from './AnnualChart';
import {
  annualObservation,
  annualRate,
  type AnnualComparisonContext,
  type Company,
} from './companyQualityData';
import { formatRate } from './QualityHistory';

function AnnualReturn({ company, year }: { company: Company; year: number }) {
  const observation = annualObservation(company, year);
  const value = annualRate(observation);
  return (
    <td>
      {formatRate(value)}
      {value === null && (
        <small className="company-reason">
          {observation?.reason ?? 'Demonstrativo indisponível para este exercício.'}
        </small>
      )}
    </td>
  );
}

export function AnnualReturns({
  companies,
  years,
  label,
  colors,
}: {
  companies: Company[];
  years: number[];
  label: string;
  /** Cor de cada empresa quando elas aparecem lado a lado. */
  colors?: number[] | undefined;
}) {
  return (
    <>
      <AnnualChart companies={companies} years={years} colors={colors} />
      <div className="company-table-scroll" role="region" aria-label={label} tabIndex={0}>
        <Table className="company-history-table annual-returns-table" aria-label={label}>
          <thead>
            <tr>
              <th scope="col">Exercício</th>
              {companies.map(({ name }) => (
                <th key={name} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {years.map((year) => (
              <tr key={year}>
                <th scope="row">{year}</th>
                {companies.map((company) => (
                  <AnnualReturn key={company.name} company={company} year={year} />
                ))}
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
    </>
  );
}

export function ComparisonNote({
  context,
  company,
}: {
  context: AnnualComparisonContext;
  company?: string;
}) {
  return (
    <p className="company-source-links">
      <span>
        {company && <strong>{company} · </strong>}
        {context.note}
      </span>
      <a href={context.sourceUrl} target="_blank" rel="noreferrer">
        Fato relevante na CVM
      </a>
    </p>
  );
}
