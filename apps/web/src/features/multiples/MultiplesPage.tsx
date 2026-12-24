import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { readStoredMarketYields } from '../../shared/data-client/marketYields';
import { loadSectorMultiples } from '../../shared/data-client/sectorMultiples';
import { useMarketYields } from '../../shared/data-client/useMarketYields';
import { privateHostEnabled } from '../../shared/privateHost';
import {
  Button,
  EmptyState,
  FilterGroup,
  Input,
  PageHeader,
  Panel,
  Select,
  Table,
} from '../../shared/ui';
import {
  compareNames,
  formatCompanyCount,
  formatDate,
  normalizeSearch,
  pageSizes,
} from '../screener/presentation';
import '../screener/screener.css';
import { ScreenerExport } from '../screener/ScreenerExport';
import { ScreenerPages } from '../screener/ScreenerPages';
import { MarketValue } from './MarketValue';
import './multiples.css';
import { maxCompared, MultiplesComparison } from './MultiplesComparison';
import { multiplesReport } from './multiplesReport';
import {
  accountingColumns,
  awaitsEntry,
  buildMultiplesRows,
  commonAccountsDate,
  formatMeasure,
  hasMarketCaps,
  multipleColumns,
  readEntries,
  sortMultiplesRows,
  storeEntries,
  type AccountsBatch,
  type Entries,
  type EntryUnit,
  type MarketSource,
  type MeasureColumn,
  type MultiplesRow,
  type MultiplesSort,
} from './multiplesRows';

type LoadState = { status: 'loading' | 'error' } | { status: 'ready'; accounts: AccountsBatch };

const marketGaps: Record<string, string> = {
  empty: 'A coleta diária ainda não entregou um lote.',
  error: 'Os valores de mercado não puderam ser carregados.',
  expired: 'A sessão expirou. Entre de novo para ver os valores de mercado.',
  ready: 'O lote atual não traz valores de mercado para esta seleção.',
};

function MeasureCell({ row, column }: { row: MultiplesRow; column: MeasureColumn }) {
  const measure = row.measures[column.key];
  if (awaitsEntry(row, measure)) return <span title="Aguarda o preço">—</span>;
  return (
    <span title={measure.reason ?? undefined} className={measure.reason ? 'multiples-gap' : ''}>
      {formatMeasure(measure, column.kind)}
    </span>
  );
}

function MultiplesResults({ accounts }: { accounts: AccountsBatch }) {
  const { manifest, companies } = accounts.annual;
  const accountsDate = commonAccountsDate(accounts.trailing);
  const [searchParams] = useSearchParams();
  const accounting = searchParams.get('visao') === 'contabil';
  const { batch: automaticBatch, status: marketStatus } = useMarketYields();
  const [storedBatch] = useState(() => (privateHostEnabled ? null : readStoredMarketYields()));
  const [entries, setEntries] = useState<Entries>(readEntries);
  const [unit, setUnit] = useState<EntryUnit>('price');
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('');
  const [sector, setSector] = useState('');
  const [pageSize, setPageSize] = useState('20');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<MultiplesSort>({ column: 'name', direction: 'ascending' });
  const [selected, setSelected] = useState<string[]>([]);

  const batch = [automaticBatch, storedBatch]
    .filter((candidate) => candidate !== null && hasMarketCaps(candidate, manifest.asOf))
    .sort((left, right) => (right?.tradeDate ?? '').localeCompare(left?.tradeDate ?? ''))[0];
  const source: MarketSource = useMemo(
    () => (batch ? { mode: 'automatic', batch } : { mode: 'manual', unit }),
    [batch, unit],
  );
  const rows = useMemo(
    () => buildMultiplesRows(accounts, source, entries),
    [accounts, source, entries],
  );

  const columns = accounting ? accountingColumns : multipleColumns;
  const sortVisible =
    sort.column === 'name' ||
    (sort.column === 'marketCap' ? !accounting : columns.some(({ key }) => key === sort.column));
  const activeSort: MultiplesSort = sortVisible ? sort : { column: 'name', direction: 'ascending' };
  const query = normalizeSearch(search);
  const matches = sortMultiplesRows(
    rows.filter(
      ({ name, company }) =>
        normalizeSearch(name).includes(query) &&
        (!group || company.metric === group) &&
        (!sector || company.sector === sector),
    ),
    activeSort,
  );
  const sectors = [...new Set(companies.map((company) => company.sector))].sort(compareNames);
  const size = Number(pageSize);
  const totalPages = Math.max(1, Math.ceil(matches.length / size));
  const currentPage = Math.min(page, totalPages);
  const full = selected.length === maxCompared;

  function onEntry({ name, entryUnit }: MultiplesRow, value: string) {
    if (!entryUnit) return;
    const next = { ...entries, [name]: { ...entries[name], [entryUnit]: value } };
    setEntries(next);
    storeEntries(next);
  }

  function clearEntries() {
    setEntries({});
    storeEntries({});
  }

  function toggle(name: string) {
    if (!name) return;
    setSelected((current) =>
      current.includes(name)
        ? current.filter((entry) => entry !== name)
        : current.length < maxCompared
          ? [...current, name]
          : current,
    );
  }

  function sortBy(column: MultiplesSort['column']) {
    setSort({
      column,
      direction:
        activeSort.column === column && activeSort.direction === 'ascending'
          ? 'descending'
          : 'ascending',
    });
    setPage(1);
  }

  function header(column: MultiplesSort['column'], label: string, hint?: string) {
    const active = activeSort.column === column;
    return (
      <th
        key={column}
        scope="col"
        aria-sort={active ? activeSort.direction : undefined}
        title={hint}
      >
        <button type="button" className="screener-sort" onClick={() => sortBy(column)}>
          {label}
          <span aria-hidden="true">
            {active ? (activeSort.direction === 'ascending' ? '↑' : '↓') : '↕'}
          </span>
        </button>
      </th>
    );
  }

  const marketNote = batch
    ? `Pregão de ${formatDate(batch.tradeDate)}`
    : 'Informado por quem usou a página';
  const hasEntries = Object.values(entries).some((entry) => entry.price || entry.cap);

  return (
    <>
      <MultiplesComparison
        rows={rows}
        selected={selected}
        year={manifest.year}
        manual={!batch}
        onToggle={toggle}
        onClear={() => setSelected([])}
        onEntry={onEntry}
      />

      <Panel className="multiples-table" aria-labelledby="multiples-table-title">
        <h2 id="multiples-table-title">Todas as empresas</h2>
        <nav className="screener-views" aria-label="Colunas da tabela">
          <Link to="/multiplos" aria-current={accounting ? undefined : 'page'}>
            Múltiplos de preço
          </Link>
          <Link to="/multiplos?visao=contabil" aria-current={accounting ? 'page' : undefined}>
            Indicadores sem preço
          </Link>
        </nav>

        {accounting ? (
          <p>Contas do balanço anual de {manifest.year}.</p>
        ) : batch ? (
          <p>
            Valor de mercado do pregão de{' '}
            <time dateTime={batch.tradeDate}>{formatDate(batch.tradeDate)}</time>
            {accountsDate && `, com as contas de 12 meses até ${formatDate(accountsDate)}`}.
          </p>
        ) : marketStatus === 'loading' ? (
          <p role="status">Carregando valores de mercado…</p>
        ) : (
          <div className="multiples-manual">
            <p>
              {marketStatus !== 'inactive' && `${marketGaps[marketStatus]} `}
              Digite o preço da ação e os múltiplos aparecem na linha. Os valores ficam só neste
              navegador.
            </p>
            <Select
              id="multiples-unit"
              label="Você informa"
              value={unit}
              onChange={(event) => setUnit(event.currentTarget.value === 'cap' ? 'cap' : 'price')}
            >
              <option value="price">Preço da ação (R$)</option>
              <option value="cap">Valor de mercado (R$ milhões)</option>
            </Select>
            {hasEntries && (
              <Button variant="quiet" onClick={clearEntries}>
                Apagar valores digitados
              </Button>
            )}
          </div>
        )}

        <div className="multiples-filters">
          <Input
            id="multiples-search"
            label="Buscar empresa"
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.currentTarget.value);
              setPage(1);
            }}
          />
          <FilterGroup active={[group, sector].filter(Boolean).length}>
            <Select
              id="multiples-group"
              label="Grupo"
              value={group}
              onChange={(event) => {
                setGroup(event.currentTarget.value);
                setPage(1);
              }}
            >
              <option value="">Todos os grupos</option>
              <option value="ROIC">Empresas</option>
              <option value="ROE">Bancos e seguradoras</option>
            </Select>
            <Select
              id="multiples-sector"
              label="Setor"
              value={sector}
              onChange={(event) => {
                setSector(event.currentTarget.value);
                setPage(1);
              }}
            >
              <option value="">Todos os setores</option>
              {sectors.map((candidate) => (
                <option key={candidate} value={candidate}>
                  {candidate}
                </option>
              ))}
            </Select>
            <Select
              id="multiples-page-size"
              label="Linhas por página"
              value={pageSize}
              onChange={(event) => {
                setPageSize(event.currentTarget.value);
                setPage(1);
              }}
            >
              {pageSizes.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </Select>
          </FilterGroup>
        </div>
        <ScreenerExport
          filename="moat-multiplos.xlsx"
          filteredCount={matches.length}
          build={(scope) =>
            multiplesReport(scope === 'filtered' ? matches : rows, accounts, marketNote, [
              ['Linhas', scope === 'filtered' ? 'Companhias filtradas' : 'Todas as companhias'],
              ...(scope === 'filtered' && search.trim()
                ? [['Busca aplicada', search.trim()] as const]
                : []),
              ...(scope === 'filtered' && group ? [['Grupo filtrado', group] as const] : []),
              ...(scope === 'filtered' && sector ? [['Setor filtrado', sector] as const] : []),
            ])
          }
        />

        {matches.length === 0 ? (
          <EmptyState
            icon="search"
            title="Nenhuma empresa encontrada"
            description="Ajuste a busca ou os filtros."
          />
        ) : (
          <div className="multiples-results">
            <ScreenerPages
              count={formatCompanyCount(matches.length, rows.length)}
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={setPage}
              paginationLabel="Paginação dos múltiplos"
            >
              <div
                className="screener-results__scroll"
                role="region"
                aria-label="Tabela de múltiplos"
                tabIndex={0}
              >
                <Table
                  aria-label={
                    accounting ? 'Indicadores sem preço por empresa' : 'Múltiplos por empresa'
                  }
                >
                  <thead>
                    <tr>
                      <th scope="col">Comparar</th>
                      {header('name', 'Companhia')}
                      {!accounting && header('marketCap', batch ? 'Valor de mercado' : 'Preço')}
                      {columns.map(({ key, label, hint }) => header(key, label, hint))}
                    </tr>
                  </thead>
                  <tbody>
                    {matches.slice((currentPage - 1) * size, currentPage * size).map((row) => {
                      const checked = selected.includes(row.name);
                      return (
                        <tr key={row.name}>
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`Comparar ${row.name}`}
                              checked={checked}
                              disabled={full && !checked}
                              onChange={() => toggle(row.name)}
                            />
                          </td>
                          <th scope="row">
                            {row.name}
                            <small>
                              {row.company.sector}
                              {row.notice && ' · Há dívida fora das contas'}
                              {!accounting && row.alerts.map(({ short }) => short && ` · ${short}`)}
                            </small>
                          </th>
                          {!accounting && (
                            <td>
                              <MarketValue row={row} onEntry={onEntry} />
                            </td>
                          )}
                          {columns.map((column) => (
                            <td key={column.key}>
                              <MeasureCell row={row} column={column} />
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </div>
            </ScreenerPages>
          </div>
        )}
      </Panel>

      <Panel className="multiples-notes" aria-labelledby="multiples-notes-title">
        <h2 id="multiples-notes-title">Como ler</h2>
        <ul>
          <li>
            Os múltiplos usam lucro, receita, EBITDA e dividendos dos últimos 12 meses, e patrimônio
            e dívida do balanço mais recente. Os indicadores sem preço são do balanço anual de{' '}
            {manifest.year}.
          </li>
          <li>
            Uma compra ou venda de empresa recente ainda não aparece inteira nos 12 meses. Ganhos e
            perdas que não se repetem também entram no lucro.
          </li>
          <li>
            Com lucro, EBITDA ou patrimônio negativo, o múltiplo não se aplica. Bancos e seguradoras
            têm só P/L, P/VP e dividend yield. Marque a empresa em Comparar para ver os motivos.
          </li>
          <li>
            O valor da firma soma a dívida líquida ao valor de mercado, sem descontar a participação
            dos minoritários.
          </li>
          {!batch && (
            <li>
              O preço digitado vale para todas as ações em circulação em 31/12/{manifest.year},
              ordinárias e preferenciais. Para units (código com final 11) ou empresas que
              desdobraram ou emitiram ações depois disso, informe o valor de mercado.
            </li>
          )}
          <li>
            Dados da CVM em arquivo:{' '}
            <a href={`${import.meta.env.BASE_URL}dados/empresas.json`}>JSON</a> ou{' '}
            <a href={`${import.meta.env.BASE_URL}dados/empresas.csv`}>CSV</a>, com uma linha por
            empresa e sem preços.
          </li>
          {batch && (
            <li>
              O valor de mercado soma, por classe, o preço de fechamento vezes as ações do último
              balanço, sem tesouraria. Emissões e recompras depois do balanço ficam fora. A classe
              sem negociação usa o preço da outra.
            </li>
          )}
          {!privateHostEnabled && batch && (
            <li>
              Preços do Yahoo Finance, atualizados após o fechamento. Preços e múltiplos em arquivo:{' '}
              <a href={`${import.meta.env.BASE_URL}dados/multiplos.json`}>JSON</a> ou{' '}
              <a href={`${import.meta.env.BASE_URL}dados/multiplos.csv`}>CSV</a>.
            </li>
          )}
        </ul>
      </Panel>
    </>
  );
}

export function MultiplesPage() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void loadSectorMultiples(signal).then(
      (accounts) => {
        if (!signal.aborted) setState({ status: 'ready', accounts });
      },
      () => {
        if (!signal.aborted) setState({ status: 'error' });
      },
    );
    return () => controller.abort();
  }, [attempt]);

  return (
    <div className="feature-page module-page">
      <PageHeader
        title="Múltiplos"
        description="Compare o preço das empresas com o lucro, o patrimônio, a receita e o caixa que elas geram."
      />
      {state.status === 'loading' && <p role="status">Carregando contas da CVM…</p>}
      {state.status === 'error' && (
        <EmptyState
          icon="database"
          title="Múltiplos indisponíveis"
          description="Houve um problema ao carregar as contas da CVM."
        >
          <Button
            onClick={() => {
              setState({ status: 'loading' });
              setAttempt((current) => current + 1);
            }}
          >
            Tentar novamente
          </Button>
        </EmptyState>
      )}
      {state.status === 'ready' && <MultiplesResults accounts={state.accounts} />}
    </div>
  );
}
