import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  accountChanges,
  isMargin,
  orderChanges,
  spanDates,
  type ChangeDirection,
  type ChangeSource,
  type ChangeSpan,
  type ChangeUnit,
} from '../../shared/analytics/accountChanges';
import { adjustedDebtLabel, debtNotice } from '../../shared/analytics/debtNotes';
import { loadCompanyHistory } from '../../shared/data-client/companyHistory';
import { loadQuarterlyResults } from '../../shared/data-client/quarterlyResults';
import { loadSectorMultiples } from '../../shared/data-client/sectorMultiples';
import { useMarketYields } from '../../shared/data-client/useMarketYields';
import { DownloadListImage } from '../../shared/export/DownloadListImage';
import { companySheetPath } from '../../shared/navigation/companySheet';
import { CompanySearchField } from '../../shared/search/CompanySearchField';
import { matchCompanies } from '../../shared/search/companySearch';
import { Button, EmptyState, InfoNote, Panel, Select, Table } from '../../shared/ui';
import { compareNames, formatCompanyCount } from '../screener/presentation';
import { ScreenerExport } from '../screener/ScreenerExport';
import { ScreenerPages } from '../screener/ScreenerPages';
import { definitionOf, measures } from '../sheet/evolutionMeasures';
import {
  changesImage,
  changesReport,
  changeTitle,
  formatChange,
  formatValue,
  isDebtMeasure,
  spanNote,
  spanText,
} from './changesPresentation';
import './ranking.css';

type LoadState =
  { status: 'loading' | 'error' } | { status: 'ready'; sources: ChangeSource[]; baseYear: number };

const pageSize = 20;
const spans: readonly { key: ChangeSpan; label: string }[] = [
  { key: 'quarter', label: 'Último trimestre' },
  { key: 'year', label: 'Último ano fechado' },
  { key: 'years', label: 'Cinco anos' },
];
const initial = {
  measure: 'operatingMargin',
  direction: 'better' as ChangeDirection,
  span: 'quarter' as ChangeSpan,
  unit: 'percent' as ChangeUnit,
  sector: '',
  search: '',
};

function Changes({ sources, baseYear }: Extract<LoadState, { status: 'ready' }>) {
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
  const { direction, span, unit, sector, search } = filters;
  const measure = measures.find(({ key }) => key === filters.measure) ?? measures[0];
  const dates = useMemo(() => spanDates(sources, baseYear, span), [sources, baseYear, span]);
  const all = useMemo(
    () => (dates && measure ? accountChanges(sources, measure.key, span, dates, unit) : []),
    [sources, measure, span, dates, unit],
  );
  if (!measure || !dates) return <p>Nenhum trimestre disponível para comparar.</p>;

  const margin = isMargin(measure.key);
  const inSector = all.filter((row) => !sector || row.sector === sector);
  const compared = inSector.filter(({ change }) => change !== null);
  const missing = inSector.filter(({ change }) => change === null);
  const better = orderChanges(compared, measure.key, 'better');
  const worse = orderChanges(compared, measure.key, 'worse');
  const names = inSector.map(({ name }) => name);
  const found = matchCompanies(names, search);
  const ranked = direction === 'better' ? better : worse;
  // A busca não muda a posição.
  const matches = ranked.filter(({ name }) => found.has(name));
  const totalPages = Math.max(1, Math.ceil(matches.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const title = changeTitle(measure, direction);
  const definition = definitionOf(measure.key);
  const sectors = [...new Set(sources.map((source) => source.sector))].sort(compareNames);
  const unitName = unit === 'percent' ? 'percentual' : 'reais';

  function change(next: Partial<typeof initial>) {
    setFilters({ ...filters, ...next });
    setPage(1);
  }

  return (
    <>
      <div className="roic-ranking-filters changes-filters">
        <Select
          id="changes-measure"
          label="Conta"
          value={measure.key}
          onChange={(event) => change({ measure: event.currentTarget.value })}
        >
          {measures.map(({ key, label }) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </Select>
        <Select
          id="changes-direction"
          label="Mostrar"
          value={direction}
          onChange={(event) =>
            change({ direction: event.currentTarget.value === 'worse' ? 'worse' : 'better' })
          }
        >
          <option value="better">Quem mais melhorou</option>
          <option value="worse">Quem mais piorou</option>
        </Select>
        <Select
          id="changes-span"
          label="Período"
          value={span}
          onChange={(event) => {
            const { value } = event.currentTarget;
            change({ span: spans.find(({ key }) => key === value)?.key ?? 'quarter' });
          }}
        >
          {spans.map(({ key, label }) => {
            const range = spanDates(sources, baseYear, key);
            return (
              <option key={key} value={key}>
                {label}
                {range && `: ${spanText(range)}`}
              </option>
            );
          })}
        </Select>
        <Select
          id="changes-unit"
          label="Comparar em"
          disabled={margin}
          value={margin ? 'points' : unit}
          onChange={(event) =>
            change({ unit: event.currentTarget.value === 'amount' ? 'amount' : 'percent' })
          }
        >
          {margin ? (
            <option value="points">Pontos percentuais</option>
          ) : (
            <>
              <option value="percent">Percentual</option>
              <option value="amount">Reais</option>
            </>
          )}
        </Select>
        <Select
          id="changes-sector"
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
          id="changes-search"
          label="Buscar empresa"
          names={names}
          value={search}
          onChange={(text) => change({ search: text })}
        />
      </div>
      <p>
        <strong>
          {better.length} {better.length === 1 ? 'empresa melhorou' : 'empresas melhoraram'} e{' '}
          {worse.length} {worse.length === 1 ? 'piorou' : 'pioraram'}
        </strong>{' '}
        entre {dates.startLabel} e {dates.endLabel}.{' '}
        {isDebtMeasure(measure) && 'Dívida menor conta como melhora. '}
        {definition && `${definition} `}
        {spanNote(span)}
      </p>
      <div className="screener-exports">
        <ScreenerExport
          filename="moat-melhoras-e-pioras.xlsx"
          filteredCount={matches.length}
          build={(scope) =>
            changesReport({ ranked: matches, all, measure, direction, unit, dates, span }, scope, [
              ...(sector ? [['Setor filtrado', sector] as const] : []),
              ...(search.trim() ? [['Busca aplicada', search.trim()] as const] : []),
            ])
          }
        />
        <DownloadListImage
          count={matches.length}
          build={(size) =>
            changesImage({
              rows: matches,
              compared: compared.length,
              measure,
              direction,
              unit,
              span,
              dates,
              sector,
              tickers,
              size,
            })
          }
          filename={[title, spanText(dates), ...(margin ? [] : [unitName]), sector]}
        />
      </div>
      {matches.length === 0 ? (
        <EmptyState
          icon="search"
          title="Nenhuma empresa nesta lista"
          description="Troque a conta, o período ou a busca. Quem ficou sem comparação aparece abaixo."
        />
      ) : (
        <div className="screener-results roic-ranking-results">
          <ScreenerPages
            count={formatCompanyCount(matches.length, inSector.length)}
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={setPage}
            paginationLabel="Paginação de melhoras e pioras"
          >
            <div
              className="screener-results__scroll"
              role="region"
              aria-label="Tabela de melhoras e pioras"
              tabIndex={0}
            >
              <Table aria-label={title}>
                <thead>
                  <tr>
                    <th scope="col" className="ranking-position">
                      Posição
                    </th>
                    <th scope="col">Companhia</th>
                    <th scope="col">Variação</th>
                    <th scope="col">
                      {measure.label} em {dates.startLabel}
                    </th>
                    <th scope="col">
                      {measure.label} em {dates.endLabel}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {matches
                    .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                    .map((row) => {
                      const notice = isDebtMeasure(measure) ? debtNotice(row.name) : null;
                      return (
                        <tr key={row.name}>
                          <td className="ranking-position">{row.place}ª</td>
                          <th scope="row">
                            <Link className="ranking-company-link" to={companySheetPath(row.name)}>
                              {row.name}
                            </Link>
                            <small>{row.sector}</small>
                            {notice && (
                              <InfoNote
                                label={adjustedDebtLabel}
                                text={notice}
                                subject={row.name}
                              />
                            )}
                          </th>
                          <td>
                            <strong>{formatChange(measure, unit, row.change ?? 0)}</strong>
                          </td>
                          <td>{formatValue(measure, row.before ?? 0)}</td>
                          <td>{formatValue(measure, row.after ?? 0)}</td>
                        </tr>
                      );
                    })}
                </tbody>
              </Table>
            </div>
          </ScreenerPages>
        </div>
      )}
      {missing.length > 0 && (
        <details>
          <summary>Sem comparação: {missing.length}</summary>
          <ul className="changes-missing">
            {missing.map(({ name, reason, before, after }) => (
              <li key={name}>
                <Link className="ranking-company-link" to={companySheetPath(name)}>
                  {name}
                </Link>
                <br />
                {before !== null &&
                  after !== null &&
                  `De ${formatValue(measure, before)} para ${formatValue(measure, after)}. `}
                {reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

export function ChangesRanking() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.all([
      loadCompanyHistory(signal),
      loadQuarterlyResults(signal),
      loadSectorMultiples(signal),
    ]).then(
      ([history, quarterly, { annual, trailing }]) => {
        if (signal.aborted) return;
        const { baseYear } = history.manifest;
        const byName = <T extends { name: string }>(companies: readonly T[]) =>
          new Map(companies.map((company) => [company.name, company]));
        const [years, quarters, accounts] = [
          byName(history.companies),
          byName(quarterly.companies),
          byName(trailing.companies),
        ];
        setState({
          status: 'ready',
          baseYear,
          sources: annual.companies.map(({ name, sector }) => ({
            name,
            sector,
            history: years.get(name) ?? null,
            quarterly: quarters.get(name) ?? null,
            restatedYear: accounts.get(name)?.restated ? trailing.manifest.baseYear : null,
          })),
        });
      },
      () => {
        if (!signal.aborted) setState({ status: 'error' });
      },
    );
    return () => controller.abort();
  }, [attempt]);

  return (
    <Panel className="roic-ranking" aria-labelledby="changes-title">
      <h2 id="changes-title">Quem mais melhorou e quem mais piorou</h2>
      {state.status === 'loading' && <p role="status">Carregando os balanços…</p>}
      {state.status === 'error' && (
        <EmptyState
          icon="database"
          title="Comparação indisponível"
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
      {state.status === 'ready' && <Changes {...state} />}
    </Panel>
  );
}
