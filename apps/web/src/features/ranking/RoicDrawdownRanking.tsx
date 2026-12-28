import type { SectorLeverageSnapshot, SectorRoicSnapshot } from '@moat/data-contracts';
import { useEffect, useState } from 'react';
import {
  formatRatio,
  matchesRatioRange,
  ratioRangeOptions,
  type RatioRange,
} from '../../shared/analytics/ratios';
import { loadSectorLeverage } from '../../shared/data-client/sectorLeverage';
import { loadSectorRoicComparison } from '../../shared/data-client/sectorRoicComparison';
import { CompanySearchField } from '../../shared/search/CompanySearchField';
import { matchCompanies } from '../../shared/search/companySearch';
import {
  Button,
  EmptyState,
  FilterGroup,
  Panel,
  RatioRangeSelect,
  Select,
  Table,
} from '../../shared/ui';
import { formatPoints } from '../company/QualityHistory';
import { compareNames, defaultPageSize, formatCompanyCount } from '../screener/presentation';
import { ScreenerExport } from '../screener/ScreenerExport';
import { ScreenerPages } from '../screener/ScreenerPages';
import { RankingDataFilters } from './RankingDataFilters';
import { ratioGap } from './fundamentalRanks';
import { gapLabels } from './rankingPresentation';
import { drawdownReport } from './rankingReport';
import { historyGapLabel, rankRoicDrawdown } from './roicDrawdown';
import './ranking.css';

type LoadState =
  | { status: 'loading' | 'error' }
  | {
      status: 'ready';
      ranking: ReturnType<typeof rankRoicDrawdown>;
      source: SectorRoicSnapshot['manifest']['source'];
      asOf: string;
    };

type LeverageState =
  { status: 'loading' | 'error' } | { status: 'ready'; snapshot: SectorLeverageSnapshot };

function RankingResults({
  ranking: { rows, years },
  source,
  asOf,
  leverageState,
}: Extract<LoadState, { status: 'ready' }> & { leverageState: LeverageState }) {
  const [search, setSearch] = useState('');
  const [sector, setSector] = useState('');
  const [leverageRange, setLeverageRange] = useState<RatioRange>('all');
  const [requireHistory, setRequireHistory] = useState(false);
  const [hideUnavailable, setHideUnavailable] = useState(false);
  const [page, setPage] = useState(1);
  const names = rows.map(({ name }) => name);
  const found = matchCompanies(names, search);
  const lastYear = years.at(-1);
  const leverage =
    leverageState.status === 'ready' &&
    leverageState.snapshot.manifest.asOf === asOf &&
    leverageState.snapshot.manifest.year === lastYear
      ? leverageState.snapshot
      : null;
  const leverageByName = new Map(leverage?.companies.map((company) => [company.name, company]));
  const hasLeverage = rows.some(({ name }) => leverageByName.get(name)?.value != null);
  const activeLeverageRange = leverage ? leverageRange : 'all';
  const sectors = [...new Set(rows.map((row) => row.sector))].sort(compareNames);
  const matches = rows.filter((row) => {
    const ratio = leverageByName.get(row.name)?.value;
    return (
      (!sector || row.sector === sector) &&
      found.has(row.name) &&
      (!requireHistory || row.validYears === years.length) &&
      (!hideUnavailable || (row.drawdownPp !== null && ratio != null)) &&
      matchesRatioRange(ratio, activeLeverageRange)
    );
  });
  const pageSize = Number(defaultPageSize);
  const first = (page - 1) * pageSize;
  const complete = rows.filter((row) => row.drawdownPp !== null).length;

  function buildReport(scope: 'filtered' | 'all') {
    const filters: [string, string][] = [];
    if (search.trim()) filters.push(['Busca aplicada', search.trim()]);
    if (sector) filters.push(['Setor filtrado', sector]);
    if (activeLeverageRange !== 'all') {
      const range = ratioRangeOptions.find(({ value }) => value === activeLeverageRange);
      filters.push(['Faixa de dívida líquida/EBITDA', range?.label ?? activeLeverageRange]);
    }
    if (requireHistory) filters.push(['Filtro de histórico', 'Somente 5 anos de histórico']);
    if (hideUnavailable) filters.push(['Filtro de dados', 'Sem indicadores indisponíveis']);
    return drawdownReport(
      { years, rows: scope === 'filtered' ? matches : rows, source, asOf, leverageByName },
      scope,
      filters,
    );
  }

  return (
    <>
      <p>
        {formatCompanyCount(complete, rows.length)} com cinco exercícios disponíveis, de {years[0]}{' '}
        a {lastYear}. <a href={source.datasetUrl}>Demonstrações da CVM</a>.
      </p>
      <div className="roic-ranking-filters">
        <CompanySearchField
          id="roic-ranking-search"
          label="Buscar companhia no ranking"
          names={names}
          value={search}
          onChange={(text) => {
            setSearch(text);
            setPage(1);
          }}
        />
        <FilterGroup active={[sector, leverageRange !== 'all'].filter(Boolean).length}>
          <Select
            id="roic-ranking-sector"
            label="Setor do ranking"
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
          <RatioRangeSelect
            id="roic-ranking-leverage-range"
            label="Faixa de dívida líquida/EBITDA"
            disabled={!leverage}
            value={leverageRange}
            onChange={(next) => {
              setLeverageRange(next);
              setPage(1);
            }}
          />
        </FilterGroup>
      </div>
      <RankingDataFilters
        requireHistory={requireHistory}
        hideUnavailable={hideUnavailable}
        onHistoryChange={(checked) => {
          setRequireHistory(checked);
          setPage(1);
        }}
        onUnavailableChange={(checked) => {
          setHideUnavailable(checked);
          setPage(1);
        }}
      />
      {!hasLeverage && (
        <p role="status">
          {leverageState.status === 'loading'
            ? 'Carregando alavancagem…'
            : 'Alavancagem indisponível para esta seleção.'}
        </p>
      )}
      <ScreenerExport
        filename="moat-ranking-drawdown-roic.xlsx"
        filteredCount={matches.length}
        build={buildReport}
      />
      {matches.length === 0 ? (
        <EmptyState
          icon="search"
          title="Nenhuma companhia encontrada no ranking"
          description="Ajuste os filtros para consultar outras companhias."
        />
      ) : (
        <div className="screener-results roic-ranking-results">
          <ScreenerPages
            count={formatCompanyCount(matches.length, rows.length)}
            currentPage={page}
            totalPages={Math.ceil(matches.length / pageSize)}
            onPageChange={setPage}
            paginationLabel="Paginação do ranking de ROIC"
          >
            <div
              className="screener-results__scroll"
              role="region"
              aria-label="Resultados do ranking"
              tabIndex={0}
            >
              <Table aria-label="Drawdown do ROIC em cinco exercícios">
                <thead>
                  <tr>
                    <th scope="col">Companhia</th>
                    <th scope="col" aria-sort="descending">
                      Maior queda
                    </th>
                    <th scope="col">Pico → vale</th>
                    <th scope="col">
                      Dívida líquida/EBITDA{hasLeverage && <small>{lastYear}</small>}
                    </th>
                    <th scope="col">Exercícios disponíveis</th>
                  </tr>
                </thead>
                <tbody>
                  {matches.slice(first, first + pageSize).map((row) => {
                    const leverageRow = leverageByName.get(row.name);
                    const leverageGap = leverageRow && ratioGap(leverageRow);
                    return (
                      <tr key={row.name}>
                        <th scope="row">
                          {row.name}
                          <small>{row.sector}</small>
                        </th>
                        <td>
                          {row.drawdownPp === null
                            ? historyGapLabel(row.gap)
                            : formatPoints(row.drawdownPp)}
                          {row.gap && (
                            <small>
                              {row.validYears} de {years.length} exercícios. {row.gap.reason}
                            </small>
                          )}
                        </td>
                        <td>
                          {row.peakYear === null ? '—' : `${row.peakYear} → ${row.troughYear}`}
                        </td>
                        <td>
                          {leverageGap
                            ? gapLabels[leverageGap.status]
                            : formatRatio(leverageRow?.value ?? null)}
                          {leverageGap && <small>{leverageGap.reason}</small>}
                        </td>
                        <td>
                          {row.validYears}/{years.length}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>
          </ScreenerPages>
        </div>
      )}
      <p>
        “Histórico incompleto” indica que faltam exercícios na base. “Indisponível” indica que uma
        conta da DFP está ausente, diverge ou está em revisão.
      </p>
    </>
  );
}

export function RoicDrawdownRanking() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [leverageState, setLeverageState] = useState<LeverageState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void loadSectorRoicComparison(signal)
      .then((snapshot) => {
        if (signal.aborted) return;
        setState({
          status: 'ready',
          ranking: rankRoicDrawdown(snapshot),
          source: snapshot.manifest.source,
          asOf: snapshot.manifest.asOf,
        });
      })
      .catch(() => {
        if (!signal.aborted) setState({ status: 'error' });
      });
    void loadSectorLeverage(signal).then(
      (snapshot) => {
        if (!signal.aborted) setLeverageState({ status: 'ready', snapshot });
      },
      () => {
        if (!signal.aborted) setLeverageState({ status: 'error' });
      },
    );
    return () => controller.abort();
  }, [attempt]);

  return (
    <Panel className="roic-ranking" aria-labelledby="roic-ranking-title">
      <h2 id="roic-ranking-title">Maiores quedas do ROIC</h2>
      <p>Maior queda de um ROIC anual para um exercício posterior, em pontos percentuais.</p>
      {state.status === 'loading' && <p role="status">Carregando ranking de ROIC…</p>}
      {state.status === 'error' && (
        <EmptyState
          icon="database"
          title="Ranking de ROIC indisponível"
          description="Houve um problema ao carregar os demonstrativos da CVM."
        >
          <Button
            onClick={() => {
              setState({ status: 'loading' });
              setAttempt((current) => current + 1);
            }}
          >
            Recarregar ranking
          </Button>
        </EmptyState>
      )}
      {state.status === 'ready' && <RankingResults {...state} leverageState={leverageState} />}
    </Panel>
  );
}
