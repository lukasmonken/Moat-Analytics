import type { LatestResultsSnapshot, QuarterlyResultsSnapshot } from '@moat/data-contracts';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { latestRows, type LatestRow } from '../../shared/analytics/latestRows';
import { debtNotice, adjustedDebtLabel } from '../../shared/analytics/debtNotes';
import { loadLatestResults } from '../../shared/data-client/latestResults';
import { loadQuarterlyResults } from '../../shared/data-client/quarterlyResults';
import { companySheetPath } from '../../shared/navigation/companySheet';
import { CompanySearchField } from '../../shared/search/CompanySearchField';
import {
  Button,
  CopyButton,
  EmptyState,
  InfoNote,
  PageHeader,
  Panel,
  Select,
  Table,
} from '../../shared/ui';
import { formatCompanyCount, formatDate } from '../screener/presentation';
import '../screener/screener.css';
import { ScreenerPages } from '../screener/ScreenerPages';
import {
  filingsText,
  measureText,
  orders,
  quarterText,
  rowNotes,
  selectRows,
  windows,
  type Filters,
} from './filings';
import './filings.css';

const pageSize = 20;
type LoadState =
  | { status: 'loading' | 'error' }
  | { status: 'ready'; latest: LatestResultsSnapshot; quarterly: QuarterlyResultsSnapshot | null };

function Cell({ after, before, change, reason }: ReturnType<typeof measureText>) {
  return (
    <td title={reason ?? undefined}>
      <span className={after === 'Indisponível' || after === 'Não se aplica' ? 'filings-gap' : ''}>
        {after}
      </span>
      {(before || change) && <small>{[before, change].filter(Boolean).join(' · ')}</small>}
    </td>
  );
}

function FilingRow({ row }: { row: LatestRow }) {
  const notice = row.metric === 'ROIC' ? debtNotice(row.name) : null;
  return (
    <tr>
      <th scope="row">
        <Link to={companySheetPath(row.name)}>{row.name}</Link>
        {rowNotes(row).map((note) => (
          <small key={note}>{note}</small>
        ))}
        {notice && <InfoNote label={adjustedDebtLabel} text={notice} subject={row.name} />}
      </th>
      <td>
        <time dateTime={row.current.firstReceivedAt}>
          {formatDate(row.current.firstReceivedAt)}
        </time>
        <small>
          <a href={row.current.filingUrl} target="_blank" rel="noreferrer">
            {row.label} na CVM
          </a>
        </small>
      </td>
      <Cell {...quarterText(row)} />
      <Cell {...measureText(row, 'netIncomeBrl')} />
      <Cell {...measureText(row, 'returnRate')} />
      <Cell {...measureText(row, 'leverage')} />
    </tr>
  );
}

const initial: Filters = { search: '', metric: '', days: '', order: 'recent' };

function Filings({ latest, quarterly }: Extract<LoadState, { status: 'ready' }>) {
  const [filters, setFilters] = useState(initial);
  const [page, setPage] = useState(1);
  const { cutoffDate } = latest.manifest;
  const rows = useMemo(
    () => latestRows(latest.companies, quarterly?.companies ?? []),
    [latest, quarterly],
  );
  const matches = selectRows(rows, filters, cutoffDate);
  const names = rows.map(({ name }) => name);
  const missing = latest.companies.filter(({ gap }) => gap !== null);
  const totalPages = Math.max(1, Math.ceil(matches.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const newest = rows[0]?.current.firstReceivedAt;

  function change(next: Partial<Filters>) {
    setFilters({ ...filters, ...next });
    setPage(1);
  }

  return (
    <>
      <Panel className="filings" aria-labelledby="filings-title">
        <h2 id="filings-title">Últimos balanços entregues</h2>
        <p>
          {newest && `Entrega mais recente em ${formatDate(newest)}. `}
          Balanços recebidos pela CVM até {formatDate(cutoffDate)}.
          {!quarterly && ' O lucro do trimestre não pôde ser carregado agora.'}
        </p>
        <div className="filings-filters">
          <CompanySearchField
            id="filings-search"
            label="Buscar empresa"
            names={names}
            value={filters.search}
            onChange={(search) => change({ search })}
          />
          <Select
            id="filings-days"
            label="Entrega"
            value={filters.days}
            onChange={(event) => change({ days: event.currentTarget.value })}
          >
            <option value="">Qualquer data</option>
            {windows.map((days) => (
              <option key={days} value={days}>
                Últimos {days} dias
              </option>
            ))}
          </Select>
          <Select
            id="filings-group"
            label="Grupo"
            value={filters.metric}
            onChange={(event) => change({ metric: event.currentTarget.value })}
          >
            <option value="">Todos os grupos</option>
            <option value="ROIC">Empresas</option>
            <option value="ROE">Bancos e seguradoras</option>
          </Select>
          <Select
            id="filings-order"
            label="Ordenar por"
            value={filters.order}
            onChange={(event) => {
              const { value } = event.currentTarget;
              change({ order: orders.find(({ key }) => key === value)?.key ?? 'recent' });
            }}
          >
            {orders.map(({ key, label }) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        {matches.length === 0 ? (
          <EmptyState
            icon="search"
            title="Nenhum balanço encontrado"
            description="Aumente o prazo de entrega ou ajuste a busca."
          />
        ) : (
          <>
            <div className="filings-copy">
              <CopyButton
                key={JSON.stringify(filters)}
                label="Copiar lista"
                done="Lista copiada."
                text={() => filingsText(matches, cutoffDate, window.location.href)}
              />
            </div>
            <ScreenerPages
              count={formatCompanyCount(matches.length, rows.length)}
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={setPage}
              paginationLabel="Paginação dos balanços"
            >
              <div
                className="screener-results__scroll filings-results"
                role="region"
                aria-label="Tabela de balanços"
                tabIndex={0}
              >
                <Table aria-label="Últimos balanços, antes e depois">
                  <thead>
                    <tr>
                      <th scope="col">Companhia</th>
                      <th scope="col">Entrega</th>
                      <th scope="col">Lucro do trimestre</th>
                      <th scope="col">Lucro de 12 meses</th>
                      <th scope="col">ROIC ou ROE</th>
                      <th scope="col">Dívida líquida/EBITDA</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matches
                      .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                      .map((row) => (
                        <FilingRow key={row.name} row={row} />
                      ))}
                  </tbody>
                </Table>
              </div>
            </ScreenerPages>
          </>
        )}
        {missing.length > 0 && (
          <details>
            <summary>Sem balanço para comparar: {missing.length}</summary>
            <ul className="filings-missing">
              {missing.map(({ name, gap }) => (
                <li key={name}>
                  <Link to={companySheetPath(name)}>{name}</Link>
                  <br />
                  {gap}
                </li>
              ))}
            </ul>
          </details>
        )}
      </Panel>
      <Panel className="filings-notes" aria-labelledby="filings-notes-title">
        <h2 id="filings-notes-title">Como ler</h2>
        <ul>
          <li>
            O número maior é o do balanço novo. Abaixo dele vêm o valor anterior e a diferença.
          </li>
          <li>
            O lucro do trimestre é comparado com o mesmo trimestre do ano anterior. Os outros são de
            12 meses e comparados com o balanço anterior.
          </li>
          <li>Com prejuízo em um dos lados, a variação do lucro em percentual não aparece.</li>
          <li>
            O balanço anual entra aqui assim que a CVM o recebe. As outras páginas passam para o ano
            novo quando a maior parte das empresas já entregou.
          </li>
          <li>
            A data é a da primeira entrega. Uma reapresentação aparece com aviso e não volta ao topo
            da lista.
          </li>
          <li>
            Dados em arquivo: <a href={`${import.meta.env.BASE_URL}dados/balancos.json`}>JSON</a> ou{' '}
            <a href={`${import.meta.env.BASE_URL}dados/balancos.csv`}>CSV</a>.
          </li>
        </ul>
      </Panel>
    </>
  );
}

export function FilingsPage() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    // Sem os trimestres, a lista ainda mostra os indicadores de 12 meses.
    void Promise.all([
      loadLatestResults(signal),
      loadQuarterlyResults(signal).catch(() => null),
    ]).then(
      ([latest, quarterly]) => {
        if (!signal.aborted) setState({ status: 'ready', latest, quarterly });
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
        title="Balanços"
        description="Quem entregou resultado por último e o que mudou no lucro, na rentabilidade e na dívida."
      />
      {state.status === 'loading' && <p role="status">Carregando balanços…</p>}
      {state.status === 'error' && (
        <EmptyState
          icon="database"
          title="Balanços indisponíveis"
          description="Houve um problema ao carregar os últimos balanços da CVM."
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
      {state.status === 'ready' && <Filings {...state} />}
    </div>
  );
}
