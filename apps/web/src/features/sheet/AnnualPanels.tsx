import type { CompanyHistory } from '@moat/data-contracts';
import { useState } from 'react';
import {
  evolutionRows,
  type AnnualMeasure,
  type EvolutionMeasure,
} from '../../shared/analytics/evolutionRows';
import { yearsTotal } from '../../shared/analytics/yearsTotal';
import { DownloadChartButton } from '../../shared/export/DownloadChartButton';
import { chartFilename } from '../../shared/export/chartImage';
import { Button, Panel, Table } from '../../shared/ui';
import { formatRate } from '../company/QualityHistory';
import { formatCompactCurrency } from '../company/financialPresentation';
import { ColumnChart } from '../company/ColumnChart';
import {
  cashShare,
  dividendsMeasure,
  ebitdaCashMeasure,
  evolutionImage,
  measureText,
  payoutMeasure,
  type MeasureOption,
} from './evolutionMeasures';

interface PanelProps {
  /** Nome com o código, para a imagem. */
  title: string;
  history: CompanyHistory;
  restatedYear: number | null;
}

/** Contas por ano com a soma do período, gráfico e imagem para vídeo. */
function AnnualPanel({
  id,
  heading,
  options,
  columns,
  part,
  whole,
  note,
  title,
  history,
  restatedYear,
}: PanelProps & {
  id: string;
  heading: string;
  /** Contas do gráfico. A primeira abre escolhida. */
  options: readonly [MeasureOption, MeasureOption];
  columns: readonly { key: EvolutionMeasure; label: string }[];
  /** A última coluna é `part` dividido por `whole`. */
  part: AnnualMeasure;
  whole: 'ebitdaBrl' | 'netIncomeBrl';
  note: string;
}) {
  const [chosen, setChosen] = useState(options[0]);
  const rows = evolutionRows(null, history, 'year', restatedYear);
  const total = yearsTotal(rows, part, whole);
  const range = `${rows[0]?.label} a ${rows.at(-1)?.label}`;
  const { key, label } = chosen;

  return (
    <Panel className="quarterly" aria-labelledby={id}>
      <h2 id={id}>{heading}</h2>
      <p className="quarterly__note">{note}</p>
      <div className="quarterly__measures" role="group" aria-label={`Gráfico: ${heading}`}>
        {options.map((option) => (
          <Button
            key={option.key}
            variant={option.key === key ? 'primary' : 'secondary'}
            aria-pressed={option.key === key}
            onClick={() => setChosen(option)}
          >
            {option.key.endsWith('Share') ? 'Percentual' : 'Reais'}
          </Button>
        ))}
      </div>
      <div className="quarterly__chart" data-period="year" aria-hidden="true">
        <ColumnChart
          title={`${label} por ano`}
          points={rows.map((row) => ({
            label: row.label,
            value: row.measures[key].value,
            text: measureText(row, key).text,
          }))}
        />
      </div>
      <DownloadChartButton
        subject={`${label} por ano`}
        image={evolutionImage(title, rows, chosen, 'year', restatedYear)}
        filename={chartFilename(title, label, rows.at(-1)?.label ?? '')}
      />
      <div
        className="company-table-scroll"
        role="region"
        aria-label={`${heading}, tabela`}
        tabIndex={0}
      >
        <Table className="company-sheet__table quarterly__table" aria-label={heading}>
          <thead>
            <tr>
              <th scope="col">Ano</th>
              {columns.map((column) => (
                <th key={column.key} scope="col">
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...rows].reverse().map((row) => (
              <tr key={row.endDate}>
                <th scope="row">{row.label}</th>
                {columns.map((column) => {
                  const { text, reason } = measureText(row, column.key);
                  return (
                    <td key={column.key}>
                      {text}
                      {reason && <small>{reason}</small>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
      <p>
        <strong>Soma de {range}: </strong>
        {total.part === null || total.whole === null
          ? total.reason
          : `${formatCompactCurrency(total.part)} sobre ${formatCompactCurrency(total.whole)} de ${whole === 'ebitdaBrl' ? 'EBITDA' : 'lucro'}${total.share === null ? '. O percentual não se aplica.' : `, ou ${formatRate(total.share)}.`}`}
      </p>
    </Panel>
  );
}

/** A conta do EBITDA ao caixa, linha por linha. */
export const AnnualCash = (props: PanelProps) => (
  <AnnualPanel
    {...props}
    id="company-sheet-cash"
    heading="Quanto do EBITDA vira caixa"
    options={[cashShare, ebitdaCashMeasure]}
    columns={[
      { key: 'ebitdaBrl', label: 'EBITDA' },
      { key: 'estimatedTaxBrl', label: 'Menos imposto estimado' },
      { key: 'workingCapitalChangeBrl', label: 'Menos aumento do capital de giro' },
      { key: 'ebitdaCashBrl', label: 'Caixa' },
      { key: 'ebitdaCashShare', label: 'Caixa ÷ EBITDA' },
    ]}
    part="ebitdaCashBrl"
    whole="ebitdaBrl"
    note="Imposto de 34% sobre o EBIT. Capital de giro: clientes mais estoques menos fornecedores. Quando ele diminui, o valor fica negativo e soma ao caixa. A conta é antes de juros e investimentos."
  />
);

export const AnnualDividends = (props: PanelProps) => (
  <AnnualPanel
    {...props}
    id="company-sheet-dividends"
    heading="Dividendos por ano"
    options={[dividendsMeasure, payoutMeasure]}
    columns={[
      { key: 'dividendsJcpBrl', label: 'Dividendos e JCP pagos' },
      { key: 'netIncomeBrl', label: 'Lucro dos controladores' },
      { key: 'payoutShare', label: 'Parte do lucro' },
    ]}
    part="dividendsJcpBrl"
    whole="netIncomeBrl"
    note="Valores que saíram do caixa em cada ano. O pagamento pode vir do lucro de anos anteriores, por isso a parte do lucro pode passar de 100%."
  />
);
