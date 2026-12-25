import { adjustedDebtLabel } from '../../shared/analytics/debtNotes';
import { Button, InfoNote, Panel, Select, Table } from '../../shared/ui';
import type { SectorSummary } from '../../shared/analytics/sectorMedians';
import { formatCompactCurrency } from '../company/financialPresentation';
import { compareNames } from '../screener/presentation';
import { MarketValue } from './MarketValue';
import {
  accountingColumns,
  accountingPeriod,
  accountsPeriod,
  awaitsEntry,
  formatMeasure,
  multipleColumns,
  peerMedian,
  type MeasureColumn,
  type MultiplesRow,
} from './multiplesRows';

export const maxCompared = 4;

const accounts = [
  ['Receita líquida', 'revenueBrl'],
  ['EBITDA', 'ebitdaBrl'],
  ['Lucro dos controladores', 'netIncomeBrl'],
  ['Patrimônio dos controladores', 'equityBrl'],
  ['Dívida líquida', 'netDebtBrl'],
  ['Dividendos e JCP pagos', 'dividendsJcpBrl'],
] as const;
const balances = new Set<string>(['equityBrl', 'netDebtBrl']);

function MeasureCell({
  row,
  column,
  medians,
}: {
  row: MultiplesRow;
  column: MeasureColumn;
  medians: Map<string, SectorSummary> | null;
}) {
  const measure = row.measures[column.key];
  const peers = peerMedian(medians, row, column);
  if (awaitsEntry(row, measure)) return <span title="Aguarda o preço">—</span>;
  return (
    <>
      {formatMeasure(measure, column.kind)}
      {measure.reason && <small>{measure.reason}</small>}
      {peers && (
        <small>
          Setor {peers.text} ({peers.solid ? '' : 'só '}
          {peers.count} empresas)
        </small>
      )}
    </>
  );
}

export function MultiplesComparison({
  rows,
  medians,
  selected,
  year,
  trailing,
  manual,
  onToggle,
  onClear,
  onEntry,
}: {
  rows: MultiplesRow[];
  medians: Map<string, SectorSummary> | null;
  selected: string[];
  year: number;
  trailing: boolean;
  manual: boolean;
  onToggle: (name: string) => void;
  onClear: () => void;
  onEntry: (row: MultiplesRow, value: string) => void;
}) {
  const byName = new Map(rows.map((row) => [row.name, row]));
  const compared = selected.flatMap((name) => byName.get(name) ?? []);
  const full = compared.length === maxCompared;
  const candidates = rows
    .map(({ name }) => name)
    .filter((name) => !selected.includes(name))
    .sort(compareNames);

  return (
    <Panel className="multiples-comparison" aria-labelledby="multiples-comparison-title">
      <h2 id="multiples-comparison-title">Comparativo</h2>
      <div className="multiples-comparison__add">
        <Select
          id="multiples-comparison-add"
          label={full ? 'Limite de quatro empresas' : 'Adicionar empresa'}
          value=""
          disabled={full}
          onChange={(event) => onToggle(event.currentTarget.value)}
        >
          <option value="">
            {full ? 'Remova uma para trocar' : 'Escolha até quatro empresas'}
          </option>
          {candidates.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
        {compared.length > 0 && (
          <Button variant="quiet" onClick={onClear}>
            Limpar comparativo
          </Button>
        )}
      </div>
      {compared.length > 0 && (
        <div
          className="screener-results__scroll"
          role="region"
          aria-label="Comparativo de empresas"
          tabIndex={0}
        >
          <Table aria-label="Múltiplos lado a lado" className="multiples-comparison__table">
            <thead>
              <tr>
                <th scope="col">Indicador</th>
                {compared.map(({ name, company, notice }) => (
                  <th scope="col" key={name}>
                    {name}
                    <small>{company.sector}</small>
                    {notice && <InfoNote label={adjustedDebtLabel} text={notice} subject={name} />}
                    <Button
                      variant="quiet"
                      aria-label={`Remover ${name}`}
                      onClick={() => onToggle(name)}
                    >
                      Remover
                    </Button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">{manual ? 'Preço ou valor de mercado' : 'Valor de mercado'}</th>
                {compared.map((row) => (
                  <td key={row.name}>
                    <MarketValue row={row} onEntry={onEntry} />
                  </td>
                ))}
              </tr>
              {[...multipleColumns, ...accountingColumns].map((column) => (
                <tr key={column.key}>
                  <th scope="row">
                    {column.label}
                    <small>
                      {column.hint}
                      {accountingColumns.includes(column) &&
                        ` · ${accountingPeriod(column, year, trailing)}`}
                    </small>
                  </th>
                  {compared.map((row) => (
                    <td key={row.name}>
                      <MeasureCell row={row} column={column} medians={medians} />
                    </td>
                  ))}
                </tr>
              ))}
              {accounts.map(([label, field]) => (
                <tr key={field}>
                  <th scope="row">
                    {label}
                    <small>{balances.has(field) ? 'Fim do período' : '12 meses'}</small>
                  </th>
                  {compared.map(({ name, accounts: used }) => {
                    const value = used[field];
                    return (
                      <td key={name}>
                        {value !== null
                          ? formatCompactCurrency(value)
                          : used.gaps[field]
                            ? 'Indisponível'
                            : 'Não se aplica'}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr>
                <th scope="row">
                  Período das contas
                  <small>Todos, menos os valores por ação</small>
                </th>
                {compared.map(({ name, accounts: used }) => (
                  <td key={name}>
                    {accountsPeriod(used) ?? 'Indisponível'}
                    {used.filing && (
                      <small>
                        <a
                          href={used.filing.filingUrl}
                          aria-label={`Balanço das contas de ${name}`}
                        >
                          {used.filing.form} na CVM
                        </a>
                      </small>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row">
                  Balanço anual
                  <small>Lucro e patrimônio por ação</small>
                </th>
                {compared.map(({ name, company }) => (
                  <td key={name}>
                    {company.filing ? (
                      <a href={company.filing.filingUrl} aria-label={`DFP de ${year} de ${name}`}>
                        DFP de {year}
                      </a>
                    ) : (
                      'Indisponível'
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </Table>
        </div>
      )}
      {compared.map(
        ({ name, alerts }) =>
          alerts.length > 0 && (
            <p className="ui-notice" key={name}>
              <strong>{name}:</strong> {alerts.map(({ text }) => text).join(' ')}
            </p>
          ),
      )}
    </Panel>
  );
}
