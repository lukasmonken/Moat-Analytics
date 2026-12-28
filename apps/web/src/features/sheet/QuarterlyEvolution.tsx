import type { QuarterlyCompany } from '@moat/data-contracts';
import { useState } from 'react';
import {
  quarterlyRows,
  type QuarterlyMeasure,
  type QuarterlyRow,
} from '../../shared/analytics/quarterlyRows';
import { Button, Panel, Table } from '../../shared/ui';
import { ColumnChart } from '../company/ColumnChart';
import { formatPoints, formatRate } from '../company/QualityHistory';
import { formatCompactCurrency } from '../company/financialPresentation';

const measures: { key: QuarterlyMeasure; label: string }[] = [
  { key: 'revenueBrl', label: 'Receita' },
  { key: 'ebitBrl', label: 'EBIT' },
  { key: 'operatingMargin', label: 'Margem EBIT' },
  { key: 'netIncomeBrl', label: 'Lucro' },
];
const variation = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});

export const quarterlyMeasures = (metric: QuarterlyCompany['metric']) =>
  measures.filter(({ key }) => metric === 'ROIC' || key === 'netIncomeBrl');

export function quarterlyText({ measures: values }: QuarterlyRow, key: QuarterlyMeasure) {
  const { value, reason, change } = values[key];
  const isMargin = key === 'operatingMargin';
  let text = 'Indisponível';
  if (value !== null) text = isMargin ? formatRate(value) : formatCompactCurrency(value);
  let difference = null;
  if (change !== null)
    difference = isMargin ? formatPoints(change * 100, true) : variation.format(change);
  return { text, reason, change: difference };
}

export function QuarterlyEvolution({
  company,
  restatedYear,
}: {
  company: QuarterlyCompany;
  restatedYear: number | null;
}) {
  const shown = quarterlyMeasures(company.metric);
  const [selected, setSelected] = useState(shown[0]?.key ?? 'netIncomeBrl');
  const rows = quarterlyRows(company, restatedYear);
  const label = shown.find(({ key }) => key === selected)?.label;

  return (
    <Panel className="quarterly" aria-labelledby="company-sheet-quarters">
      <div className="quarterly__header">
        <h2 id="company-sheet-quarters">
          {shown.length > 1 ? 'Evolução trimestral' : 'Lucro por trimestre'}
        </h2>
        {rows.length > 0 && shown.length > 1 && (
          <div className="quarterly__measures" role="group" aria-label="Conta do gráfico">
            {shown.map((measure) => (
              <Button
                key={measure.key}
                variant={measure.key === selected ? 'primary' : 'secondary'}
                aria-pressed={measure.key === selected}
                onClick={() => setSelected(measure.key)}
              >
                {measure.label}
              </Button>
            ))}
          </div>
        )}
      </div>
      {rows.length === 0 ? (
        <p>{company.gap}</p>
      ) : (
        <>
          <div className="quarterly__chart" aria-hidden="true">
            <ColumnChart
              title={label}
              points={rows.map((row) => ({
                label: row.label,
                value: row.measures[selected].value,
                text: quarterlyText(row, selected).text,
              }))}
            />
          </div>
          <div
            className="company-table-scroll"
            role="region"
            aria-label={`Resultados trimestrais de ${company.name}`}
            tabIndex={0}
          >
            <Table
              className="company-sheet__table quarterly__table"
              aria-label={`Resultados trimestrais de ${company.name}`}
            >
              <thead>
                <tr>
                  <th scope="col">Trimestre</th>
                  {shown.map((measure) => (
                    <th key={measure.key} scope="col">
                      {measure.label}
                    </th>
                  ))}
                  <th scope="col">Fonte</th>
                </tr>
              </thead>
              <tbody>
                {[...rows].reverse().map((row) => (
                  <tr key={row.endDate}>
                    <th scope="row">{row.label}</th>
                    {shown.map(({ key }) => {
                      const { text, reason, change } = quarterlyText(row, key);
                      return (
                        <td key={key}>
                          {text}
                          {(reason ?? change) && <small>{reason ?? change}</small>}
                        </td>
                      );
                    })}
                    <td>
                      {row.filingUrl && (
                        <a
                          href={row.filingUrl}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`${row.form} do ${row.label} na CVM`}
                        >
                          {row.form}
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
          <p className="quarterly__note">
            O número menor compara com o mesmo trimestre do ano anterior. O lucro é o dos
            controladores. A CVM não publica o 4º trimestre: ele é o ano menos os nove meses.
            {restatedYear !== null &&
              ` A empresa mudou depois os números de ${restatedYear}, por isso ${restatedYear + 1} aparece sem comparação.`}
          </p>
        </>
      )}
    </Panel>
  );
}
