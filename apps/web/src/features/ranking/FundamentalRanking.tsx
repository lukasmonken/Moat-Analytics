import type {
  MarketYieldsSnapshot,
  SectorLeverageSnapshot,
  SectorReinvestmentSnapshot,
  TrailingAccountsSnapshot,
} from '@moat/data-contracts';
import { adjustedDebtLabel } from '../../shared/analytics/debtNotes';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { worksOutsideCapexNotice } from '../../shared/analytics/capexCoverage';
import {
  matchesRatioRange,
  ratioRangeOptions,
  type RatioRange,
} from '../../shared/analytics/ratios';
import {
  readMarketYieldsFile,
  readStoredMarketYields,
  storeMarketYields,
} from '../../shared/data-client/marketYields';
import { loadSectorComparison } from '../../shared/data-client/sectorComparison';
import { loadTrailingAccounts } from '../../shared/data-client/sectorMultiples';
import { loadSectorLeverage } from '../../shared/data-client/sectorLeverage';
import { loadSectorReinvestment } from '../../shared/data-client/sectorReinvestment';
import { loadSectorRoicComparison } from '../../shared/data-client/sectorRoicComparison';
import { DownloadListImage } from '../../shared/export/DownloadListImage';
import { useMarketYields } from '../../shared/data-client/useMarketYields';
import { privateHostEnabled } from '../../shared/privateHost';
import { CompanySearchField } from '../../shared/search/CompanySearchField';
import { matchCompanies } from '../../shared/search/companySearch';
import {
  Button,
  EmptyState,
  FilterGroup,
  InfoNote,
  Input,
  Panel,
  RatioRangeSelect,
  Select,
  Table,
} from '../../shared/ui';
import { combineSnapshots, type ComparisonData } from '../company/companyQualityData';
import { formatCurrency } from '../company/financialPresentation';
import {
  rankingPortfolioLimit,
  type RankingPortfolioTransfer,
} from '../portfolio/portfolioRankingDraft';
import { ScreenerExport } from '../screener/ScreenerExport';
import { ScreenerPages } from '../screener/ScreenerPages';
import {
  compareNames,
  defaultPageSize,
  formatCompanyCount,
  formatDate,
} from '../screener/presentation';
import { FundamentalComparison } from './FundamentalComparison';
import { GrowthDetail } from './GrowthDetail';
import { RankingDataFilters } from './RankingDataFilters';
import { RankingDetail } from './RankingDetail';
import {
  availableFactorCount,
  buildFundamentalRanks,
  orderFundamentalRanks,
  rankPositions,
  signedDirection,
  type FundamentalFactor,
  type FundamentalRow,
} from './fundamentalRanks';
import {
  accountsNote,
  capexCoverageNotes,
  formatRankingScore,
  formatRankingValue,
  isAggregate,
  lowCapexNotice,
  priceYearNotice,
  rankingFactorLabels as labels,
  rankingGapReason,
  trailingNote,
} from './rankingPresentation';
import { inRankingImage, rankingImage } from './rankingImage';
import { fundamentalRankingReport } from './rankingReport';
import './ranking.css';

const factors = Object.keys(labels) as FundamentalFactor[];

const detailId = 'ranking-detail';
const otherGroupLimit = 3;

function ratioRangeLabel(range: RatioRange) {
  return ratioRangeOptions.find(({ value }) => value === range)?.label ?? range;
}

type RankingData = ReturnType<typeof buildFundamentalRanks>;
type RankingSource = {
  comparison: ComparisonData;
  leverage: SectorLeverageSnapshot | null;
  reinvestment: SectorReinvestmentSnapshot | null;
  trailing: TrailingAccountsSnapshot | null;
};
type LoadState = { status: 'loading' | 'error' } | { status: 'ready'; source: RankingSource };

function matchesMarketSelection(snapshot: MarketYieldsSnapshot, comparison: ComparisonData) {
  if (
    snapshot.selectionAsOf !== comparison.roic.asOf ||
    snapshot.companies.length !== comparison.companies.length
  ) {
    return false;
  }
  const groups = new Map(comparison.companies.map(({ name, metric }) => [name, metric]));
  return snapshot.companies.every(({ name, valuation }) => {
    const group = groups.get(name);
    return (
      group !== undefined &&
      (valuation.value === null ||
        valuation.metric === (group === 'ROIC' ? 'operatingYield' : 'earningsYield'))
    );
  });
}

function RankingShortcuts({
  rows,
  current,
  onSelect,
  hasPrice,
}: {
  rows: FundamentalRow[];
  current: FundamentalFactor;
  onSelect: (factor: FundamentalFactor) => void;
  hasPrice: boolean;
}) {
  const isRoic = rows[0]?.metric === 'ROIC';
  const views: FundamentalFactor[] = isRoic
    ? [rows.some(({ score }) => score !== null) ? 'score' : 'accountingScore', 'growth', 'risk']
    : ['profitability', 'growth', ...(hasPrice ? (['price'] as const) : [])];
  return (
    <div className="ranking-shortcuts" role="group" aria-label="Destaques dos rankings">
      {views.map((factor) => {
        // Sem queda no período, não há drawdown para destacar.
        const available = rows.filter(
          (row) => row[factor] !== null && (factor !== 'risk' || row.risk !== 0),
        );
        const leader = orderFundamentalRanks(available, factor).at(0);
        return (
          <button
            key={factor}
            type="button"
            className="ranking-shortcut"
            aria-pressed={current === factor}
            onClick={() => onSelect(factor)}
          >
            <span className="ranking-shortcut__label">
              {factor === 'risk' ? 'Menor drawdown do ROIC' : labels[factor]}
            </span>
            {leader && (
              <>
                <strong>{formatRankingValue(leader, factor)}</strong>
                <span className="ranking-shortcut__leader">{leader.name}</span>
              </>
            )}
            <small>
              {formatCompanyCount(available.length, rows.length)}{' '}
              {factor === 'risk' ? 'com queda no período' : 'com dados'}
            </small>
          </button>
        );
      })}
    </div>
  );
}

function RankingResults({
  data,
  tickers,
  priceOrigin,
}: {
  data: RankingData;
  tickers: ReadonlyMap<string, string>;
  priceOrigin: string;
}) {
  const navigate = useNavigate();
  const [group, setGroup] = useState<FundamentalRow['metric']>('ROIC');
  const [selectedFactor, setSelectedFactor] = useState<FundamentalFactor | null>(null);
  const [search, setSearch] = useState('');
  const [sector, setSector] = useState('');
  const [leverageRange, setLeverageRange] = useState<RatioRange>('all');
  const [reinvestmentRange, setReinvestmentRange] = useState<RatioRange>('all');
  const [requireHistory, setRequireHistory] = useState(false);
  const [hideUnavailable, setHideUnavailable] = useState(false);
  const [page, setPage] = useState(1);
  const [expandedName, setExpandedName] = useState<string | null>(null);
  const detailTrigger = useRef<HTMLButtonElement>(null);
  const isRoic = group === 'ROIC';
  const validFactors = isRoic ? factors : (['profitability', 'growth', 'price', 'score'] as const);
  const hasPrice = data.marketTradeDate !== null;
  const canRank = (candidate: FundamentalFactor) =>
    validFactors.some((valid) => valid === candidate) &&
    (hasPrice || (candidate !== 'price' && candidate !== 'score'));
  const defaultFactor: FundamentalFactor = data.rows.some(
    ({ metric, score }) => metric === 'ROIC' && score !== null,
  )
    ? 'score'
    : 'accountingScore';
  const preferredFactor = selectedFactor ?? defaultFactor;
  const factor = canRank(preferredFactor)
    ? preferredFactor
    : isRoic
      ? 'accountingScore'
      : 'profitability';
  const criterion = labels[factor];
  const { rows, years, marketTradeDate, selectionAsOf } = data;
  const usesDebt = isRoic && (factor === 'leverage' || isAggregate(factor));
  const aggregate = isAggregate(factor);
  const usesCapex = isRoic && (factor === 'moat' || aggregate);
  const includePrice =
    factor === 'score' ||
    factor === 'price' ||
    (factor !== 'accountingScore' && marketTradeDate !== null);
  const groupRows = rows.filter((row) => row.metric === group);
  const sectorOptions = [...new Set(groupRows.map((row) => row.sector))].sort(compareNames);
  const requiredFactors = (isRoic ? 5 : 2) + (includePrice ? 1 : 0);
  const scoreSampleSize = groupRows.filter((row) => row[factor] !== null).length;
  const query = search.trim();
  const names = [...rows, ...data.excluded].map(({ name }) => name);
  const found = matchCompanies(names, search);
  const otherGroup = isRoic ? 'ROE' : 'ROIC';
  const otherMatches = query
    ? rows.filter((row) => row.metric === otherGroup && found.has(row.name))
    : [];
  const excluded = data.excluded.filter(
    ({ name, metric }) => metric === group || (query !== '' && found.has(name)),
  );
  const hasFilters = Boolean(
    query ||
    sector ||
    requireHistory ||
    hideUnavailable ||
    (isRoic && (leverageRange !== 'all' || reinvestmentRange !== 'all')),
  );

  const ranked = orderFundamentalRanks(
    groupRows.filter(
      (row) =>
        (!sector || row.sector === sector) &&
        (!isRoic ||
          (matchesRatioRange(row.leverage, leverageRange) &&
            matchesRatioRange(row.moat, reinvestmentRange))) &&
        (!requireHistory || row.validYears === 5) &&
        (!hideUnavailable ||
          (row[factor] !== null && availableFactorCount(row, includePrice) === requiredFactors)),
    ),
    factor,
  );
  // A busca por nome não muda a posição. Os demais filtros definem o recorte ordenado.
  const rankByValue = rankPositions(ranked, factor);
  const matches = ranked.filter((row) => found.has(row.name));
  const pageSize = Number(defaultPageSize);
  const offset = (page - 1) * pageSize;
  const tableLabel = `Ranking de ${criterion.toLowerCase()}`;
  const numeratorLabel = isRoic ? 'NOPAT' : 'Lucro atribuível';
  const priceLabel = isRoic ? 'NOPAT/EV' : 'Earnings yield';
  const portfolioNames = matches
    .filter((row) => Number.isFinite(row[factor]))
    .slice(0, rankingPortfolioLimit)
    .map(({ name }) => name);
  const showGrowth = factor === 'growth';
  const visible = matches.slice(offset, offset + pageSize);
  const expanded = visible.find(({ name }) => name === expandedName);

  function showPage(pageNumber: number) {
    setPage(pageNumber);
    setExpandedName(null);
  }

  function selectFactor(value: FundamentalFactor) {
    setSelectedFactor(value);
    showPage(1);
  }

  function clearFilters() {
    setSearch('');
    clearSelections();
  }

  function clearSelections() {
    setSector('');
    setLeverageRange('all');
    setReinvestmentRange('all');
    setRequireHistory(false);
    setHideUnavailable(false);
    showPage(1);
  }

  function showOtherGroup() {
    setGroup(otherGroup);
    clearSelections();
  }

  function closeDetail() {
    setExpandedName(null);
    detailTrigger.current?.focus();
  }

  /** Filtros além da busca e do setor. */
  function dataFilters() {
    const filters: [string, string][] = [];
    if (isRoic && leverageRange !== 'all')
      filters.push(['Faixa de dívida líquida/EBITDA', ratioRangeLabel(leverageRange)]);
    if (isRoic && reinvestmentRange !== 'all')
      filters.push(['Faixa de NOPAT/reinvestimento', ratioRangeLabel(reinvestmentRange)]);
    if (requireHistory) filters.push(['Filtro de histórico', 'Somente 5 anos de histórico']);
    if (hideUnavailable) filters.push(['Filtro de dados', 'Sem indicadores indisponíveis']);
    return filters;
  }

  function buildImage(size: number) {
    return rankingImage({
      ranked,
      matches,
      factor,
      metric: group,
      sector,
      filters: [
        ...(search.trim() ? [`busca por “${search.trim()}”`] : []),
        ...dataFilters().map(([label, value]) =>
          label.startsWith('Filtro')
            ? value.toLowerCase()
            : `${label.replace(/^Faixa de /, '')} ${value.toLowerCase()}`,
        ),
      ],
      years,
      trailing: data.trailing,
      tradeDate: marketTradeDate,
      tickers,
      priceOrigin,
      size,
    });
  }

  function buildReport(scope: 'filtered' | 'all') {
    const filters: [string, string][] = [];
    if (search.trim()) filters.push(['Busca aplicada', search.trim()]);
    if (sector) filters.push(['Setor filtrado', sector]);
    filters.push(...dataFilters());
    const all = orderFundamentalRanks(groupRows, factor);
    return fundamentalRankingReport(data, scope === 'filtered' ? matches : all, factor, {
      scope,
      metric: group,
      criterion: factor === 'price' ? priceLabel : criterion,
      filters,
      positions: scope === 'filtered' ? rankByValue : rankPositions(all, factor),
    });
  }

  function createPortfolio() {
    navigate('/carteiras', {
      state: {
        rankingPortfolio: {
          names: portfolioNames,
          label: `${group} · ${factor === 'price' ? priceLabel : criterion}`,
          selectionAsOf,
        },
      } satisfies RankingPortfolioTransfer,
    });
  }

  return (
    <>
      <RankingShortcuts
        rows={groupRows}
        current={factor}
        onSelect={selectFactor}
        hasPrice={hasPrice}
      />
      <div className="roic-ranking-filters">
        <Select
          id="fundamental-ranking-group"
          label="Grupo do indicador"
          value={group}
          onChange={(event) => {
            setGroup(event.currentTarget.value as FundamentalRow['metric']);
            setSector('');
            showPage(1);
          }}
        >
          <option value="ROIC">Empresas de ROIC</option>
          <option value="ROE">Empresas de ROE</option>
        </Select>
        <Select
          id="fundamental-ranking-factor"
          label="Ranking"
          value={factor}
          onChange={(event) => selectFactor(event.currentTarget.value as FundamentalFactor)}
        >
          {validFactors.map((key) => (
            <option key={key} value={key} disabled={!canRank(key)}>
              {canRank(key) ? labels[key] : `${labels[key]} (sem lote de mercado)`}
            </option>
          ))}
        </Select>
        <CompanySearchField
          id="fundamental-ranking-search"
          label="Buscar companhia"
          names={names}
          value={search}
          onChange={(text) => {
            setSearch(text);
            showPage(1);
          }}
        />
        <FilterGroup
          active={
            [sector, leverageRange !== 'all', reinvestmentRange !== 'all'].filter(Boolean).length
          }
        >
          <Select
            id="fundamental-ranking-sector"
            label="Setor"
            value={sector}
            onChange={(event) => {
              setSector(event.currentTarget.value);
              showPage(1);
            }}
          >
            <option value="">Todos os setores</option>
            {sectorOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>
          {isRoic && (
            <>
              <RatioRangeSelect
                id="fundamental-ranking-leverage"
                label="Faixa de dívida líquida/EBITDA"
                value={leverageRange}
                onChange={(value) => {
                  setLeverageRange(value);
                  showPage(1);
                }}
              />
              <RatioRangeSelect
                id="fundamental-ranking-reinvestment"
                label="Faixa de NOPAT/reinvestimento"
                value={reinvestmentRange}
                onChange={(value) => {
                  setReinvestmentRange(value);
                  showPage(1);
                }}
              />
            </>
          )}
        </FilterGroup>
      </div>
      <div className="ranking-filter-actions">
        <RankingDataFilters
          requireHistory={requireHistory}
          hideUnavailable={hideUnavailable}
          onHistoryChange={(checked) => {
            setRequireHistory(checked);
            showPage(1);
          }}
          onUnavailableChange={(checked) => {
            setHideUnavailable(checked);
            showPage(1);
          }}
        />
        {hasFilters && (
          <Button variant="quiet" onClick={clearFilters}>
            Limpar filtros
          </Button>
        )}
      </div>
      {otherMatches.length > 0 && (
        <div className="ranking-filter-actions">
          <p role="status">
            {otherMatches.length === 1
              ? `1 resultado no grupo de ${otherGroup}: `
              : `${otherMatches.length} resultados no grupo de ${otherGroup}: `}
            {otherMatches
              .slice(0, otherGroupLimit)
              .map(({ name }) => name)
              .join(', ')}
            {otherMatches.length > otherGroupLimit && ' e outros'}
          </p>
          <Button onClick={showOtherGroup}>Ver no grupo de {otherGroup}</Button>
        </div>
      )}
      {excluded.map(({ name, note, url }) => (
        <p key={name}>
          {name} fica fora dos rankings e dos modelos de carteira. {note}{' '}
          <a href={url} target="_blank" rel="noreferrer">
            Fato relevante na CVM
          </a>
        </p>
      ))}
      <FundamentalComparison
        key={group}
        rows={groupRows}
        years={years}
        marketTradeDate={marketTradeDate}
      />
      <p>
        {data.trailing
          ? trailingNote
          : `Todos os fatores usam o exercício de ${years.at(-1)} ou os cinco últimos, sem os trimestres seguintes.`}
      </p>
      {aggregate && (
        <p>
          {scoreSampleSize === 0
            ? 'Nenhuma empresa do grupo tem todos os fatores. Por isso, não há pontuação.'
            : `Pontuação com pesos iguais em ${requiredFactors} fatores, calculada para ${scoreSampleSize} empresas com dados completos.`}
        </p>
      )}
      {!hasPrice && (
        <p>
          Preço e Pontuação final estão desativados. Aguardando valor de mercado no lote privado.
        </p>
      )}
      {(factor === 'price' || factor === 'score') && marketTradeDate && (
        <p>
          Preço medido por {priceLabel} no pregão de{' '}
          <time dateTime={marketTradeDate}>{formatDate(marketTradeDate)}</time>.
        </p>
      )}
      {usesCapex && (
        <div className="ranking-notes">
          {capexCoverageNotes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      )}
      {factor === 'growth' && (
        <p>
          Crescimento anualizado de {years[0]} a {years.at(-1)}, com cinco exercícios e valores de
          início e fim positivos. Selecione uma companhia para ver a série anual.
        </p>
      )}
      {factor !== 'growth' && <p>Selecione uma companhia para ver os fatores e os motivos.</p>}
      <div className="ranking-filter-actions">
        <Button variant="primary" onClick={createPortfolio} disabled={portfolioNames.length === 0}>
          Criar carteira
        </Button>
        {portfolioNames.length > 0 && (
          <p>
            Rascunho com {portfolioNames.length}{' '}
            {portfolioNames.length === 1 ? 'companhia' : 'companhias'} do ranking, com pesos iguais.
          </p>
        )}
      </div>
      <div className="screener-exports">
        <ScreenerExport
          filename={`moat-ranking-${group.toLowerCase()}.xlsx`}
          filteredCount={matches.length}
          build={buildReport}
        />
        <DownloadListImage
          count={matches.filter((row) => inRankingImage(row, factor)).length}
          build={buildImage}
          filename={['ranking', group, factor === 'price' ? priceLabel : criterion, sector]}
        />
      </div>
      {matches.length === 0 ? (
        <EmptyState
          icon="search"
          title="Nenhuma companhia encontrada"
          description="Ajuste os filtros do ranking."
        />
      ) : (
        <div className="screener-results roic-ranking-results">
          <ScreenerPages
            count={formatCompanyCount(matches.length, groupRows.length)}
            currentPage={page}
            totalPages={Math.ceil(matches.length / pageSize)}
            onPageChange={showPage}
            paginationLabel="Paginação do ranking de fundamentos"
          >
            <div
              className="screener-results__scroll"
              role="region"
              aria-label="Resultados de fundamentos"
              tabIndex={0}
            >
              <Table aria-label={tableLabel}>
                <thead>
                  <tr>
                    <th scope="col" className="ranking-position">
                      Posição
                    </th>
                    <th scope="col">Companhia</th>
                    <th
                      scope="col"
                      aria-sort={signedDirection(factor) === 1 ? 'descending' : 'ascending'}
                    >
                      {factor === 'profitability'
                        ? `${group} ${data.trailing ? 'de 12 meses' : `em ${years.at(-1)}`}`
                        : factor === 'price'
                          ? priceLabel
                          : criterion}
                    </th>
                    {factor === 'growth' && (
                      <>
                        <th scope="col">
                          {numeratorLabel} em {years[0]}
                        </th>
                        <th scope="col">
                          {numeratorLabel} em {years.at(-1)}
                        </th>
                      </>
                    )}
                    <th scope="col">{aggregate ? 'Fatores disponíveis' : 'Z-score do fator'}</th>
                    <th scope="col">Histórico</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => {
                    const gapReason = rankingGapReason(row, factor);
                    const priceYear =
                      factor === 'price' || factor === 'score' ? priceYearNotice(row, years) : null;
                    const accounts = data.trailing ? accountsNote(row, factor, years) : null;
                    return (
                      <tr key={row.name}>
                        <td className="ranking-position">
                          {row[factor] === null ? '—' : rankByValue.get(row[factor])}
                        </td>
                        <th scope="row">
                          <button
                            type="button"
                            className="ranking-company-link"
                            aria-label={`Ver ${showGrowth ? 'crescimento' : 'fatores'} de ${row.name}`}
                            aria-expanded={expandedName === row.name}
                            aria-controls={expandedName === row.name ? detailId : undefined}
                            onClick={(event) => {
                              detailTrigger.current = event.currentTarget;
                              setExpandedName(expandedName === row.name ? null : row.name);
                            }}
                          >
                            {row.name}
                          </button>
                          <small>{row.sector}</small>
                          {usesDebt && row.debtNotice && (
                            <InfoNote
                              label={adjustedDebtLabel}
                              text={row.debtNotice}
                              subject={row.name}
                            />
                          )}
                          {usesCapex && row.worksOutsideCapex && (
                            <small className="ranking-flag">{worksOutsideCapexNotice}</small>
                          )}
                          {usesCapex && row.lowCapex && (
                            <small className="ranking-flag">{lowCapexNotice}</small>
                          )}
                        </th>
                        <td>
                          {formatRankingValue(row, factor)}
                          {accounts && <small>{accounts}</small>}
                          {gapReason && <small>{gapReason}</small>}
                          {priceYear && <small className="ranking-flag">{priceYear}</small>}
                        </td>
                        {factor === 'growth' && (
                          <>
                            <td>
                              {row.growthBaseBrl === null ? '—' : formatCurrency(row.growthBaseBrl)}
                            </td>
                            <td>
                              {row.growthFinalBrl === null
                                ? '—'
                                : formatCurrency(row.growthFinalBrl)}
                            </td>
                          </>
                        )}
                        <td>
                          {aggregate
                            ? `${availableFactorCount(row, includePrice)}/${requiredFactors}`
                            : row.zScores[factor] === undefined
                              ? '—'
                              : formatRankingScore(row.zScores[factor])}
                        </td>
                        <td>
                          {row.validYears}/5
                          {factor !== 'risk' && row.historyGap && (
                            <small>{row.historyGap.reason}</small>
                          )}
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
      {expanded &&
        (showGrowth ? (
          <>
            <GrowthDetail id={detailId} row={expanded} onClose={closeDetail} />
            <RankingDetail
              id={`${detailId}-factors`}
              row={expanded}
              years={years}
              marketTradeDate={marketTradeDate}
            />
          </>
        ) : (
          <RankingDetail
            id={detailId}
            row={expanded}
            years={years}
            marketTradeDate={marketTradeDate}
            onClose={closeDetail}
          />
        ))}
    </>
  );
}

export function FundamentalRanking() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const { batch: automaticBatch, status: marketStatus } = useMarketYields();
  const [importedMarket, setImportedMarket] = useState(() =>
    privateHostEnabled ? null : readStoredMarketYields(),
  );
  const [fileError, setFileError] = useState('');
  const [fileStatus, setFileStatus] = useState('');
  const fileRevision = useRef(0);

  const source = state.status === 'ready' ? state.source : null;
  const matchingImport =
    source && importedMarket && matchesMarketSelection(importedMarket, source.comparison)
      ? importedMarket
      : null;
  const automaticMarket =
    source && automaticBatch?.selectionAsOf === source.comparison.roic.asOf ? automaticBatch : null;
  const market =
    matchingImport && (!automaticMarket || matchingImport.tradeDate > automaticMarket.tradeDate)
      ? matchingImport
      : automaticMarket;
  const otherSelection = source && !market ? (automaticBatch ?? importedMarket) : null;
  const data = useMemo(
    () =>
      source
        ? buildFundamentalRanks(
            source.comparison,
            source.leverage,
            source.reinvestment,
            market,
            source.trailing,
          )
        : null,
    [source, market],
  );

  const tickers = useMemo(
    () =>
      new Map(
        (automaticBatch ?? market)?.companies.flatMap(({ name, ticker }) =>
          ticker ? [[name, ticker] as const] : [],
        ),
      ),
    [automaticBatch, market],
  );

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.all([
      loadSectorComparison(signal),
      loadSectorRoicComparison(signal),
      loadSectorLeverage(signal).catch(() => null),
      loadSectorReinvestment(signal).catch(() => null),
      loadTrailingAccounts(signal).catch(() => null),
    ])
      .then(([roe, roic, leverage, reinvestment, trailing]) => {
        if (!signal.aborted) {
          setState({
            status: 'ready',
            source: {
              comparison: combineSnapshots(roe, roic),
              leverage,
              reinvestment,
              trailing,
            },
          });
        }
      })
      .catch(() => {
        if (!signal.aborted) setState({ status: 'error' });
      });
    return () => {
      controller.abort();
      fileRevision.current += 1;
    };
  }, [attempt]);

  async function importMarket(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || !source) return;
    const revision = ++fileRevision.current;
    setFileError('');
    setFileStatus('');
    try {
      const snapshot = await readMarketYieldsFile(file);
      if (revision !== fileRevision.current) return;
      if (!matchesMarketSelection(snapshot, source.comparison)) {
        throw new Error('O lote de mercado pertence a outra seleção de empresas.');
      }
      if (!snapshot.companies.some(({ valuation }) => valuation.value !== null)) {
        throw new Error('O lote de mercado não contém rendimentos disponíveis.');
      }
      if (market && snapshot.tradeDate < market.tradeDate) {
        throw new Error('Use um lote do mesmo pregão ou mais recente que o lote em uso.');
      }
      try {
        storeMarketYields(snapshot);
        setFileStatus('Lote salvo neste navegador.');
      } catch {
        setFileStatus('Lote disponível nesta sessão. O navegador não conseguiu salvá-lo.');
      }
      setImportedMarket(snapshot);
    } catch (error) {
      if (revision !== fileRevision.current) return;
      setFileError(
        error instanceof SyntaxError
          ? 'O arquivo não é um JSON válido.'
          : error instanceof Error
            ? error.message
            : 'Falha ao ler o lote de mercado.',
      );
    }
  }

  function clearMarket() {
    fileRevision.current += 1;
    setImportedMarket(null);
    setFileStatus('');
    setFileError('');
    try {
      storeMarketYields(null);
    } catch {
      setFileError('O navegador não conseguiu remover o lote salvo.');
    }
  }

  return (
    <Panel className="roic-ranking" aria-labelledby="fundamental-ranking-heading">
      <h2 id="fundamental-ranking-heading">Rankings de fundamentos</h2>
      {state.status === 'loading' && <p role="status">Carregando fundamentos…</p>}
      {state.status === 'error' && (
        <EmptyState
          icon="database"
          title="Fundamentos indisponíveis"
          description="Houve um problema ao carregar os demonstrativos da CVM."
        >
          <Button
            onClick={() => {
              setState({ status: 'loading' });
              setAttempt((current) => current + 1);
            }}
          >
            Recarregar fundamentos
          </Button>
        </EmptyState>
      )}
      {data && (
        <>
          {marketStatus === 'loading' && <p role="status">Carregando os preços…</p>}
          {marketStatus === 'expired' && (
            <p role="alert">
              Sessão expirada. <a href="/auth/login">Entrar novamente</a> para atualizar os preços.
            </p>
          )}
          {privateHostEnabled && (marketStatus === 'empty' || marketStatus === 'error') && (
            <p role="status">Lote de mercado indisponível. Tente novamente em instantes.</p>
          )}
          {otherSelection && source && (
            <p role="status">
              O lote de mercado é de outra seleção de empresas, de{' '}
              {formatDate(otherSelection.selectionAsOf)}. A seleção atual é de{' '}
              {formatDate(source.comparison.roic.asOf)}. O fator Preço fica indisponível até chegar
              um lote desta seleção.
            </p>
          )}
          {!privateHostEnabled &&
            marketStatus !== 'loading' &&
            (!automaticMarket || importedMarket) && (
              <div className="ranking-market-file">
                <Input
                  id="ranking-market-file"
                  label="Carregar lote de mercado"
                  type="file"
                  accept=".json,application/json"
                  onChange={(event) => void importMarket(event)}
                />
                {importedMarket && (
                  <Button variant="quiet" onClick={clearMarket}>
                    Remover lote salvo
                  </Button>
                )}
              </div>
            )}
          {!privateHostEnabled && marketStatus !== 'loading' && !market && (
            <p>
              Os preços do dia estão indisponíveis. Um lote de mercado salvo habilita a pontuação
              completa.
            </p>
          )}
          {fileError && <p role="alert">{fileError}</p>}
          {fileStatus && <p role="status">{fileStatus}</p>}
          <RankingResults
            data={data}
            tickers={tickers}
            priceOrigin={
              market === automaticMarket && !privateHostEnabled
                ? 'Yahoo Finance'
                : 'lote de mercado'
            }
          />
        </>
      )}
    </Panel>
  );
}
