import type { QuarterlyCompany } from '@moat/data-contracts';
import { useState } from 'react';
import {
  quarterlyRows,
  type QuarterlyMeasure,
  type QuarterlyRow,
} from '../../shared/analytics/quarterlyRows';
import { DownloadChartButton } from '../../shared/export/DownloadChartButton';
import {
  chartFilename,
  currencyPoints,
  missing,
  type ChartImage,
} from '../../shared/export/chartImage';
import { Button, Panel, Table } from '../../shared/ui';
import { ColumnChart } from '../company/ColumnChart';
import { formatPoints, formatRate } from '../company/QualityHistory';
import { formatCompactCurrency } from '../company/financialPresentation';
import { formatDate } from '../screener/presentation';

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

/** Conteúdo da imagem para vídeo, com os mesmos valores da tabela. */
export function quarterlyImage(
  title: string,
  rows: QuarterlyRow[],
  { key, label }: (typeof measures)[number],
  restatedYear: number | null,
): ChartImage {
  const series = rows.map((row) => ({ label: row.label, value: row.measures[key].value }));
  const isMargin = key === 'operatingMargin';
  const { unit, points } = isMargin
    ? {
        unit: 'sobre a receita',
        points: series.map((point) => ({
          ...point,
          text: point.value === null ? missing : formatRate(point.value),
        })),
      }
    : currencyPoints(series);
  const last = rows.at(-1);
  const latest = last && last.measures[key].value !== null ? quarterlyText(last, key) : null;
  const yearAgo =
    last &&
    `${last.label.slice(0, 2)}${String(Number(last.endDate.slice(2, 4)) - 1).padStart(2, '0')}`;
  const fourth = rows.some((row) => row.form === 'DFP' && row.measures[key].value !== null);
  return {
    title,
    subtitle: `${label} por trimestre, ${unit}`,
    highlight: latest
      ? `${last?.label}: ${latest.text}${latest.change ? ` (${latest.change} sobre o ${yearAgo})` : ''}`
      : '',
    points,
    notes: [
      `Fonte: CVM. Dados até ${last ? formatDate(last.endDate) : ''}.`,
      ...(key === 'netIncomeBrl' ? ['Lucro dos controladores.'] : []),
      ...(fourth ? ['4º trimestre calculado: ano menos nove meses.'] : []),
      ...(restatedYear === null ? [] : [`A empresa mudou depois os números de ${restatedYear}.`]),
    ],
  };
}

export function QuarterlyEvolution({
  title,
  company,
  restatedYear,
}: {
  /** Nome com o código, para a imagem. */
  title: string;
  company: QuarterlyCompany;
  restatedYear: number | null;
}) {
  const shown = quarterlyMeasures(company.metric);
  const [selected, setSelected] = useState(shown[0]?.key ?? 'netIncomeBrl');
  const rows = quarterlyRows(company, restatedYear);
  const measure = shown.find(({ key }) => key === selected);
  const label = measure?.label;

  return (
    <Panel className="quarterly" aria-labelledby="company-sheet-quarters">
      <div className="quarterly__header">
        <h2 id="company-sheet-quarters">
          {shown.length > 1 ? 'Evolução trimestral' : 'Lucro por trimestre'}
        </h2>
        {rows.length > 0 && shown.length > 1 && (
          <div className="quarterly__measures" role="group" aria-label="Conta do gráfico">
            {shown.map((option) => (
              <Button
                key={option.key}
                variant={option.key === selected ? 'primary' : 'secondary'}
                aria-pressed={option.key === selected}
                onClick={() => setSelected(option.key)}
              >
                {option.label}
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
          {measure && (
            <DownloadChartButton
              subject={`${measure.label} por trimestre`}
              image={quarterlyImage(title, rows, measure, restatedYear)}
              filename={chartFilename(title, measure.label, rows.at(-1)?.label ?? '')}
            />
          )}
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
                  {shown.map((column) => (
                    <th key={column.key} scope="col">
                      {column.label}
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
