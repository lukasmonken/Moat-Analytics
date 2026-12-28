import type { CompanyHistory, QuarterlyCompany } from '@moat/data-contracts';
import { evolutionRows } from '../../shared/analytics/evolutionRows';
import { DownloadChartButton } from '../../shared/export/DownloadChartButton';
import { chartFilename } from '../../shared/export/chartImage';
import { Panel, Table } from '../../shared/ui';
import { ColumnChart } from '../company/ColumnChart';
import { EvolutionControls } from './EvolutionControls';
import {
  definitionOf,
  derivesFourth,
  evolutionImage,
  measuresFor,
  measureText,
  periodName,
} from './evolutionMeasures';
import { useEvolutionChoice } from './useEvolutionChoice';

/** Trimestres ou anos de uma empresa, com gráfico, imagem para vídeo e tabela. */
export function CompanyEvolution({
  title,
  company,
  history,
  restatedYear,
}: {
  /** Nome com o código, para a imagem. */
  title: string;
  company: QuarterlyCompany;
  history: CompanyHistory | null;
  restatedYear: number | null;
}) {
  const hasYears = history !== null && history.years.length > 0;
  const choice = useEvolutionChoice(
    () => measuresFor(company.metric, history !== null),
    company.quarters.length === 0 && hasYears,
  );
  const { options, measure, period, othersOpen } = choice;
  const rows = evolutionRows(company, history, period, restatedYear);
  const isYear = period === 'year';
  const columns = options.filter(({ other }) => !other || othersOpen);
  const heading =
    options.length > 1
      ? `Evolução ${isYear ? 'anual' : 'trimestral'}`
      : `Lucro por ${isYear ? 'ano' : 'trimestre'}`;
  const tableLabel = `Resultados ${isYear ? 'anuais' : 'trimestrais'} de ${company.name}`;
  const subject = `${measure.label} ${periodName(measure.key, period)}`;
  const definition = definitionOf(measure.key);

  return (
    <Panel className="quarterly" aria-labelledby="company-sheet-quarters">
      <h2 id="company-sheet-quarters">{heading}</h2>
      {rows.length === 0 ? (
        <p>{company.gap}</p>
      ) : (
        <>
          <EvolutionControls
            options={options}
            measure={measure.key}
            period={period}
            othersOpen={othersOpen}
            annual={hasYears}
            onMeasure={choice.setMeasure}
            onPeriod={choice.setPeriod}
            onOthers={choice.toggleOthers}
          />
          <div className="quarterly__chart" data-period={period} aria-hidden="true">
            <ColumnChart
              title={subject}
              points={rows.map((row) => ({
                label: row.label,
                value: row.measures[measure.key].value,
                text: measureText(row, measure.key).text,
              }))}
            />
          </div>
          <DownloadChartButton
            subject={subject}
            image={evolutionImage(title, rows, measure, period, restatedYear)}
            filename={chartFilename(title, measure.label, rows.at(-1)?.label ?? '')}
          />
          <div className="company-table-scroll" role="region" aria-label={tableLabel} tabIndex={0}>
            <Table
              className="company-sheet__table quarterly__table"
              data-wide={columns.length > 5}
              aria-label={tableLabel}
            >
              <thead>
                <tr>
                  <th scope="col">{isYear ? 'Ano' : 'Trimestre'}</th>
                  {columns.map((column) => (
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
                    {columns.map(({ key }) => {
                      const { text, reason, change } = measureText(row, key);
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
                          aria-label={`${row.form} ${isYear ? 'de' : 'do'} ${row.label} na CVM`}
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
            O número menor compara com{' '}
            {isYear ? 'o ano anterior' : 'o mesmo trimestre do ano anterior'}.
            {definition && ` ${definition}`}
            {derivesFourth(rows, measure.key, period) &&
              ' A CVM não publica o 4º trimestre: ele é o ano menos os nove meses.'}
            {isYear && ' Cada ano aparece como foi entregue na época.'}
            {restatedYear !== null &&
              ` A empresa mudou depois os números de ${restatedYear}, por isso ${restatedYear + 1} aparece sem comparação.`}
          </p>
        </>
      )}
    </Panel>
  );
}
