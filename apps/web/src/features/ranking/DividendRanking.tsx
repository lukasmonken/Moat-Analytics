import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  dividendRows,
  orderDividends,
  type DividendList,
} from '../../shared/analytics/dividendLists';
import { useMarketYields } from '../../shared/data-client/useMarketYields';
import { DownloadListImage } from '../../shared/export/DownloadListImage';
import { companySheetPath } from '../../shared/navigation/companySheet';
import { CompanySearchField } from '../../shared/search/CompanySearchField';
import { matchCompanies } from '../../shared/search/companySearch';
import { EmptyState, Select, Table } from '../../shared/ui';
import { formatCompactCurrency } from '../company/financialPresentation';
import { compareNames, formatCompanyCount } from '../screener/presentation';
import { ScreenerExport } from '../screener/ScreenerExport';
import { ScreenerPages } from '../screener/ScreenerPages';
import {
  dividendImage,
  dividendReport,
  dividendTexts,
  formatDividend,
  lossNote,
} from './dividendPresentation';
import { HistoryPanel, MissingCompanies, type HistoryCompanies } from './HistoryPanel';
import './ranking.css';

const pageSize = 20;
const initial = {
  list: 'payout' as DividendList,
  steady: false,
  sector: '',
  search: '',
};

function Dividends({ companies, baseYear }: HistoryCompanies) {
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
  const { list, steady, sector, search } = filters;
  const all = useMemo(() => dividendRows(companies, baseYear, list), [companies, baseYear, list]);
  const period = `${baseYear - 4} a ${baseYear} somados`;
  const inSector = all.filter((row) => !sector || row.sector === sector);
  const eligible = inSector.filter(({ paidYears }) => !steady || paidYears === 5);
  const ranked = orderDividends(eligible, list);
  const compared = eligible.filter(({ value }) => value !== null);
  const missing = inSector.filter(({ value }) => value === null);
  const names = inSector.map(({ name }) => name);
  const found = matchCompanies(names, search);
  // A busca não muda a posição.
  const matches = ranked.filter(({ name }) => found.has(name));
  const totalPages = Math.max(1, Math.ceil(matches.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const { title, value: valueLabel, base: baseLabel, definition } = dividendTexts[list];
  const sectors = [...new Set(companies.map((company) => company.sector))].sort(compareNames);

  function change(next: Partial<typeof initial>) {
    setFilters({ ...filters, ...next });
    setPage(1);
  }

  return (
    <>
      <div className="roic-ranking-filters">
        <Select
          id="dividends-list"
          label="Mostrar"
          value={list}
          onChange={(event) =>
            change({ list: event.currentTarget.value === 'cash' ? 'cash' : 'payout' })
          }
        >
          <option value="payout">{dividendTexts.payout.title}</option>
          <option value="cash">Quem pagou além do caixa</option>
        </Select>
        <Select
          id="dividends-steady"
          label="Frequência"
          value={steady ? 'steady' : 'any'}
          onChange={(event) => change({ steady: event.currentTarget.value === 'steady' })}
        >
          <option value="any">Qualquer frequência</option>
          <option value="steady">Pagou em todos os cinco anos</option>
        </Select>
        <Select
          id="dividends-sector"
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
          id="dividends-search"
          label="Buscar empresa"
          names={names}
          value={search}
          onChange={(text) => change({ search: text })}
        />
      </div>
      <p>
        {definition} Soma de {baseYear - 4} a {baseYear}.{' '}
        {list === 'payout'
          ? 'O pagamento pode vir do lucro de anos anteriores e passar de 100%. Anos de prejuízo diminuem a soma do lucro e aumentam o percentual.'
          : 'A lista ordena pela parte do pagamento que o caixa não cobriu. Quem aparece aqui pagou mais do que gerou mesmo sem contar o imposto, e precisou de outra fonte, como caixa guardado, dívida ou venda de bens. Bancos e seguradoras ficam fora.'}
      </p>
      <div className="screener-exports">
        <ScreenerExport
          filename="moat-dividendos.xlsx"
          filteredCount={matches.length}
          build={(scope) =>
            dividendReport({ ranked: matches, all, list, period }, scope, [
              ...(steady ? [['Frequência', 'Pagou em todos os cinco anos'] as const] : []),
              ...(sector ? [['Setor filtrado', sector] as const] : []),
              ...(search.trim() ? [['Busca aplicada', search.trim()] as const] : []),
            ])
          }
        />
        <DownloadListImage
          count={matches.length}
          build={(size) =>
            dividendImage({
              rows: matches,
              compared: compared.length,
              list,
              steady,
              period,
              sector,
              tickers,
              size,
            })
          }
          filename={[title, period, ...(steady ? ['todo ano'] : []), sector]}
        />
      </div>
      {matches.length === 0 ? (
        <EmptyState
          icon="search"
          title="Nenhuma empresa nesta lista"
          description="Troque o setor, a frequência ou a busca. Quem ficou sem a conta aparece abaixo."
        />
      ) : (
        <div className="screener-results roic-ranking-results">
          <ScreenerPages
            count={formatCompanyCount(matches.length, inSector.length)}
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={setPage}
            paginationLabel="Paginação dos dividendos"
          >
            <div
              className="screener-results__scroll"
              role="region"
              aria-label="Tabela de dividendos"
              tabIndex={0}
            >
              <Table aria-label={title}>
                <thead>
                  <tr>
                    <th scope="col" className="ranking-position">
                      Posição
                    </th>
                    <th scope="col">Companhia</th>
                    <th scope="col">{valueLabel}</th>
                    <th scope="col">Dividendos e JCP</th>
                    <th scope="col">{baseLabel}</th>
                    <th scope="col">Anos com pagamento</th>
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
                          <strong>{formatDividend(list, row.value)}</strong>
                        </td>
                        <td>{formatCompactCurrency(row.paid)}</td>
                        <td>
                          {formatCompactCurrency(row.base)}
                          {list === 'payout' && row.lossYears > 0 && (
                            <small>{lossNote(row.lossYears)}</small>
                          )}
                        </td>
                        <td>{row.paidYears} de 5</td>
                      </tr>
                    ))}
                </tbody>
              </Table>
            </div>
          </ScreenerPages>
        </div>
      )}
      <MissingCompanies label="Sem a conta completa" rows={missing} />
    </>
  );
}

export function DividendRanking() {
  return (
    <HistoryPanel id="dividends-title" title="Dividendos em cinco anos">
      {(data) => <Dividends {...data} />}
    </HistoryPanel>
  );
}
