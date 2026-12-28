import { appliesTo, evolutionRows } from '../../shared/analytics/evolutionRows';
import { DownloadImageButton } from '../../shared/export/DownloadChartButton';
import { chartFilename, downloadGroupedImage } from '../../shared/export/chartImage';
import { Panel, Table } from '../../shared/ui';
import { GroupedColumnChart } from '../company/GroupedColumnChart';
import { EvolutionControls } from './EvolutionControls';
import { isMixed, shortName, type ComparedCompany } from './companyComparison';
import {
  comparedMeasures,
  comparedPeriods,
  comparisonChart,
  measureText,
} from './evolutionMeasures';
import { useEvolutionChoice } from './useEvolutionChoice';

/** A mesma conta de duas ou três empresas, uma cor para cada, na mesma escala. */
export function ComparisonEvolution({
  companies,
  colors,
  baseYear,
}: {
  companies: ComparedCompany[];
  colors: number[];
  baseYear: number | undefined;
}) {
  const corporate = companies.some(({ company }) => company.metric === 'ROIC');
  const hasHistory = companies.some(({ history }) => history !== null);
  const choice = useEvolutionChoice(
    (span) => comparedMeasures(corporate ? 'ROIC' : 'ROE', hasHistory, span),
    false,
    // O lucro existe em todas, por trimestre e por ano.
    isMixed(companies) ? 'netIncomeBrl' : 'revenueBrl',
  );
  const { options, measure, period, othersOpen } = choice;
  const available = companies.map((entry, index) => {
    const { quarterly, history, row, company } = entry;
    const restatedYear = (row.accounts.restated && baseYear) || null;
    return {
      name: shortName(entry),
      color: colors[index] ?? index,
      restatedYear,
      metric: company.metric,
      gap: history?.gap ?? quarterly?.gap ?? null,
      rows: evolutionRows(quarterly, history, period, restatedYear),
    };
  });
  const applies = ({ metric }: { metric: 'ROIC' | 'ROE' }) => appliesTo(metric, measure.key);
  const series = available.filter((entry) => applies(entry) && entry.rows.length > 0);
  const image = comparisonChart(series, measure, period);
  const periods = comparedPeriods(series, period);
  const isYear = period === 'year';
  const drawable = image.groups.some(({ values }) => values.some(({ value }) => value !== null));
  const tableLabel = `${measure.label} das empresas comparadas`;

  return (
    <Panel className="quarterly" aria-labelledby="company-comparison-evolution">
      <h2 id="company-comparison-evolution">Evolução lado a lado</h2>
      <EvolutionControls
        options={options}
        measure={measure.key}
        period={period}
        othersOpen={othersOpen}
        annual={companies.some(({ history }) => history !== null && history.years.length > 0)}
        onMeasure={choice.setMeasure}
        onPeriod={choice.setPeriod}
        onOthers={choice.toggleOthers}
      />
      {available
        .filter((entry) => !series.includes(entry))
        .map((entry) => (
          <p className="ui-notice" key={entry.name}>
            <strong>{entry.name}: </strong>
            {applies(entry)
              ? (entry.gap ?? 'Sem dados neste período.')
              : 'esta conta não se aplica a bancos e seguradoras. Compare pelo lucro.'}
          </p>
        ))}
      {drawable && (
        <>
          <p className="quarterly__unit">{image.subtitle}</p>
          <div className="quarterly__chart" data-period={period} aria-hidden="true">
            <GroupedColumnChart series={image.series} groups={image.groups} />
          </div>
          <DownloadImageButton
            label="Baixar gráfico para vídeo"
            subject={`${measure.label} de ${image.title}`}
            download={() =>
              downloadGroupedImage(
                image,
                chartFilename(
                  ...series.map(({ name }) => name),
                  measure.label,
                  periods.at(-1)?.label ?? '',
                ),
              )
            }
          />
        </>
      )}
      {series.length > 0 && (
        <div className="company-table-scroll" role="region" aria-label={tableLabel} tabIndex={0}>
          <Table className="company-sheet__table" aria-label={tableLabel}>
            <thead>
              <tr>
                <th scope="col">{isYear ? 'Ano' : 'Trimestre'}</th>
                {series.map(({ name, color }) => (
                  <th key={name} scope="col">
                    <span className="series-mark" data-series={color}>
                      {name}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...periods].reverse().map(({ endDate, label }) => (
                <tr key={endDate}>
                  <th scope="row">{label}</th>
                  {series.map(({ name, rows }) => {
                    const row = rows.find((entry) => entry.endDate === endDate);
                    const { text, reason, change } = row
                      ? measureText(row, measure.key)
                      : {
                          text: 'Indisponível',
                          reason: 'Período ainda não entregue.',
                          change: null,
                        };
                    return (
                      <td key={name}>
                        {text}
                        {(reason ?? change) && <small>{reason ?? change}</small>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
      <p className="quarterly__note">
        As empresas usam a mesma escala. O número menor da tabela compara com{' '}
        {isYear ? 'o ano anterior' : 'o mesmo trimestre do ano anterior'}.{' '}
        {image.notes.slice(1).join(' ')}
      </p>
    </Panel>
  );
}
