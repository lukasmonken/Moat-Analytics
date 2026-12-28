import type { CompanyHistory } from '@moat/data-contracts';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  cashConversions,
  orderConversions,
  type CashOrder,
  type CashSpan,
} from '../../shared/analytics/cashConversion';
import { loadCompanyHistory } from '../../shared/data-client/companyHistory';
import { loadSectorMultiples } from '../../shared/data-client/sectorMultiples';
import { useMarketYields } from '../../shared/data-client/useMarketYields';
import { DownloadListImage } from '../../shared/export/DownloadListImage';
import { companySheetPath } from '../../shared/navigation/companySheet';
import { CompanySearchField } from '../../shared/search/CompanySearchField';
import { matchCompanies } from '../../shared/search/companySearch';
import { Button, EmptyState, Panel, Select, Table } from '../../shared/ui';
import { formatRate } from '../company/QualityHistory';
import { formatCompactCurrency } from '../company/financialPresentation';
import { compareNames, formatCompanyCount } from '../screener/presentation';
import { ScreenerExport } from '../screener/ScreenerExport';
import { ScreenerPages } from '../screener/ScreenerPages';
import { cashDefinition, cashImage, cashReport, cashTitles } from './cashPresentation';
import './ranking.css';

type LoadState =
  | { status: 'loading' | 'error' }
  | {
      status: 'ready';
      companies: { name: string; sector: string; history: CompanyHistory | null }[];
      baseYear: number;
    };

const pageSize = 20;
const initial = {
  order: 'least' as CashOrder,
  span: 'years' as CashSpan,
  sector: '',
  search: '',
};

function Conversions({ companies, baseYear }: Extract<LoadState, { status: 'ready' }>) {
  const [filters, setFilters] = useState(initial);
  const [page, setPage] = useState(1);
  const { batch } = useMarketYields();
  const tickers = useMemo(
    () =>
      new Map(
        batch?.companies.flatMap(({ name, ticker }) => (ticker ? [[name, ticker] as const] : [])),
      ),
    [batch],
  );
  const { order, span, sector, search } = filters;
  const all = useMemo(
    () => cashConversions(companies, baseYear, span),
    [companies, baseYear, span],
  );
  const periods: Record<CashSpan, string> = {
    years: `${baseYear - 4} a ${baseYear} somados`,
    year: `${baseYear}`,
  };
  const inSector = all.filter((row) => !sector || row.sector === sector);
  const ranked = orderConversions(inSector, order);
  const missing = inSector.filter(({ share }) => share === null);
  const names = inSector.map(({ name }) => name);
  const found = matchCompanies(names, search);
  // A busca não muda a posição.
  const matches = ranked.filter(({ name }) => found.has(name));
  const totalPages = Math.max(1, Math.ceil(matches.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const title = cashTitles[order];
  const sectors = [...new Set(companies.map((company) => company.sector))].sort(compareNames);

  function change(next: Partial<typeof initial>) {
    setFilters({ ...filters, ...next });
    setPage(1);
  }

  return (
    <>
      <div className="roic-ranking-filters">
        <Select
          id="cash-order"
          label="Mostrar"
          value={order}
          onChange={(event) =>
            change({ order: event.currentTarget.value === 'most' ? 'most' : 'least' })
          }
        >
          <option value="least">Quem menos transforma</option>
          <option value="most">Quem mais transforma</option>
        </Select>
        <Select
          id="cash-span"
          label="Período"
          value={span}
          onChange={(event) =>
            change({ span: event.currentTarget.value === 'year' ? 'year' : 'years' })
          }
        >
          <option value="years">Cinco anos: {periods.years}</option>
          <option value="year">Último ano fechado: {periods.year}</option>
        </Select>
        <Select
          id="cash-sector"
          label="Setor"
          value={sector}
          onChange={(event) => change({ sector: event.currentTarget.value })}
        >
          <option value="">Todos os setores</option>
          {sectors.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
        <CompanySearchField
          id="cash-search"
          label="Buscar empresa"
          names={names}
          value={search}
          onChange={(text) => change({ search: text })}
        />
      </div>
      <p>
        {cashDefinition} O capital de giro soma clientes e estoques e desconta fornecedores. Quem
        vende a prazo ou forma estoque, como construtoras, costuma transformar menos. Acima de 100%,
        o capital de giro liberou caixa. Bancos e seguradoras ficam fora.
      </p>
      <div className="screener-exports">
        <ScreenerExport
          filename="moat-caixa-do-ebitda.xlsx"
          filteredCount={matches.length}
          build={(scope) =>
            cashReport({ ranked: matches, all, order, period: periods[span] }, scope, [
              ...(sector ? [['Setor filtrado', sector] as const] : []),
              ...(search.trim() ? [['Busca aplicada', search.trim()] as const] : []),
            ])
          }
        />
        <DownloadListImage
          count={matches.length}
          build={(size) =>
            cashImage({
              rows: matches,
              compared: ranked.length,
              order,
              period: periods[span],
              sector,
              tickers,
              size,
            })
          }
          filename={[title, periods[span], sector]}
        />
      </div>
      {matches.length === 0 ? (
        <EmptyState
          icon="search"
          title="Nenhuma empresa nesta lista"
          description="Troque o setor, o período ou a busca. Quem ficou sem a conta aparece abaixo."
        />
      ) : (
        <div className="screener-results roic-ranking-results">
          <ScreenerPages
            count={formatCompanyCount(matches.length, inSector.length)}
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={setPage}
            paginationLabel="Paginação do caixa do EBITDA"
          >
            <div
              className="screener-results__scroll"
              role="region"
              aria-label="Tabela do caixa do EBITDA"
              tabIndex={0}
            >
              <Table aria-label={title}>
                <thead>
                  <tr>
                    <th scope="col" className="ranking-position">
                      Posição
                    </th>
                    <th scope="col">Companhia</th>
                    <th scope="col">Caixa ÷ EBITDA</th>
                    <th scope="col">EBITDA</th>
                    <th scope="col">Caixa</th>
                  </tr>
                </thead>
                <tbody>
                  {matches
                    .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                    .map((row) => (
                      <tr key={row.name}>
                        <td className="ranking-position">{row.place}ª</td>
                        <th scope="row">
                          <Link className="ranking-company-link" to={companySheetPath(row.name)}>
                            {row.name}
                          </Link>
                          <small>{row.sector}</small>
                        </th>
                        <td>
                          <strong>{formatRate(row.share)}</strong>
                        </td>
                        <td>{formatCompactCurrency(row.ebitda ?? 0)}</td>
                        <td>{formatCompactCurrency(row.cash ?? 0)}</td>
                      </tr>
                    ))}
                </tbody>
              </Table>
            </div>
          </ScreenerPages>
        </div>
      )}
      {missing.length > 0 && (
        <details>
          <summary>Sem a conta completa: {missing.length}</summary>
          <ul className="changes-missing">
            {missing.map(({ name, reason }) => (
              <li key={name}>
                <Link className="ranking-company-link" to={companySheetPath(name)}>
                  {name}
                </Link>
                <br />
                {reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

export function CashRanking() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.all([loadCompanyHistory(signal), loadSectorMultiples(signal)]).then(
      ([history, { annual }]) => {
        if (signal.aborted) return;
        const histories = new Map(history.companies.map((company) => [company.name, company]));
        setState({
          status: 'ready',
          baseYear: history.manifest.baseYear,
          companies: annual.companies
            .filter(({ metric }) => metric === 'ROIC')
            .map(({ name, sector }) => ({ name, sector, history: histories.get(name) ?? null })),
        });
      },
      () => {
        if (!signal.aborted) setState({ status: 'error' });
      },
    );
    return () => controller.abort();
  }, [attempt]);

  return (
    <Panel className="roic-ranking" aria-labelledby="cash-title">
      <h2 id="cash-title">Quanto do EBITDA vira caixa</h2>
      {state.status === 'loading' && <p role="status">Carregando os balanços…</p>}
      {state.status === 'error' && (
        <EmptyState
          icon="database"
          title="Lista indisponível"
          description="Houve um problema ao carregar os balanços da CVM."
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
      {state.status === 'ready' && <Conversions {...state} />}
    </Panel>
  );
}
