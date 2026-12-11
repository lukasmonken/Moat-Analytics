import type {
  MarketYieldsSnapshot,
  SectorLeverageSnapshot,
  SectorReinvestmentSnapshot,
} from '@moat/data-contracts';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { matchesRatioRange, type RatioRange } from '../../shared/analytics/ratios';
import {
  readMarketYieldsFile,
  readStoredMarketYields,
  storeMarketYields,
} from '../../shared/data-client/marketYields';
import { loadSectorComparison } from '../../shared/data-client/sectorComparison';
import { loadSectorLeverage } from '../../shared/data-client/sectorLeverage';
import { loadSectorReinvestment } from '../../shared/data-client/sectorReinvestment';
import { loadSectorRoicComparison } from '../../shared/data-client/sectorRoicComparison';
import { useMarketYields } from '../../shared/data-client/useMarketYields';
import { privateHostEnabled } from '../../shared/privateHost';
import { Button, EmptyState, Input, Panel, RatioRangeSelect, Select, Table } from '../../shared/ui';
import { combineSnapshots, type ComparisonData } from '../company/companyQualityData';
import { formatCurrency } from '../company/financialPresentation';
import {
  rankingPortfolioLimit,
  type RankingPortfolioTransfer,
} from '../portfolio/portfolioRankingDraft';
import { ScreenerToolbar } from '../screener/ScreenerToolbar';
import {
  compareNames,
  defaultPageSize,
  formatCompanyCount,
  normalizeSearch,
} from '../screener/presentation';
import { FundamentalComparison } from './FundamentalComparison';
import { GrowthDetail } from './GrowthDetail';
import { RankingDataFilters } from './RankingDataFilters';
import {
  availableFactorCount,
  buildFundamentalRanks,
  orderFundamentalRanks,
  signedDirection,
  type FundamentalFactor,
  type FundamentalRow,
} from './fundamentalRanks';
import {
  formatRankingScore,
  formatRankingValue,
  rankingFactorLabels as labels,
} from './rankingPresentation';
import './ranking.css';

const factors = Object.keys(labels) as FundamentalFactor[];

const growthDetailId = 'ranking-growth-detail';

type RankingData = ReturnType<typeof buildFundamentalRanks>;
type RankingSource = {
  comparison: ComparisonData;
  leverage: SectorLeverageSnapshot | null;
  reinvestment: SectorReinvestmentSnapshot | null;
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
        const available = rows.filter((row) => row[factor] !== null);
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
            <small>{formatCompanyCount(available.length, rows.length)} com dados</small>
          </button>
        );
      })}
    </div>
  );
}

function RankingResults({ data }: { data: RankingData }) {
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
  const growthTrigger = useRef<HTMLButtonElement>(null);
  const isRoic = group === 'ROIC';
  const validFactors = isRoic ? factors : (['profitability', 'growth', 'price', 'score'] as const);
  const defaultFactor = data.rows.some(({ metric, score }) => metric === 'ROIC' && score !== null)
    ? 'score'
    : 'accountingScore';
  const preferredFactor = selectedFactor ?? defaultFactor;
  const factor = validFactors.some((candidate) => candidate === preferredFactor)
    ? preferredFactor
    : 'profitability';
  const criterion = labels[factor];
  const { rows, years, marketTradeDate, selectionAsOf } = data;
  const aggregate = factor === 'score' || factor === 'accountingScore';
  const includePrice =
    factor === 'score' ||
    factor === 'price' ||
    (factor !== 'accountingScore' && marketTradeDate !== null);
  const groupRows = rows.filter((row) => row.metric === group);
  const sectorOptions = [...new Set(groupRows.map((row) => row.sector))].sort(compareNames);
  const requiredFactors = (isRoic ? 5 : 2) + (includePrice ? 1 : 0);
  const scoreSampleSize = groupRows.filter((row) => row[factor] !== null).length;
  const query = normalizeSearch(search);
  const hasFilters = Boolean(
    query ||
    sector ||
    requireHistory ||
    hideUnavailable ||
    (isRoic && (leverageRange !== 'all' || reinvestmentRange !== 'all')),
  );

  const matches = orderFundamentalRanks(
    groupRows.filter(
      (row) =>
        (!sector || row.sector === sector) &&
        normalizeSearch(row.name).includes(query) &&
        (!isRoic ||
          (matchesRatioRange(row.leverage, leverageRange) &&
            matchesRatioRange(row.moat, reinvestmentRange))) &&
        (!requireHistory || row.validYears === 5) &&
        (!hideUnavailable ||
          (row[factor] !== null && availableFactorCount(row, includePrice) === requiredFactors)),
    ),
    factor,
  );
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
  const rankByValue = new Map<number, number>();
  for (const [index, row] of matches.entries()) {
    const value = row[factor];
    if (value !== null && !rankByValue.has(value)) rankByValue.set(value, index + 1);
  }
  const visible = matches.slice(offset, offset + pageSize);
  const expanded = showGrowth ? visible.find(({ name }) => name === expandedName) : undefined;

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
    setSector('');
    setLeverageRange('all');
    setReinvestmentRange('all');
    setRequireHistory(false);
    setHideUnavailable(false);
    showPage(1);
  }

  function closeGrowth() {
    setExpandedName(null);
    growthTrigger.current?.focus();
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
        hasPrice={marketTradeDate !== null}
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
            <option key={key} value={key}>
              {labels[key]}
            </option>
          ))}
        </Select>
        <Input
          id="fundamental-ranking-search"
          label="Buscar companhia"
          type="search"
          value={search}
          onChange={(event) => {
            setSearch(event.currentTarget.value);
            showPage(1);
          }}
        />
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
      <FundamentalComparison
        key={group}
        rows={groupRows}
        years={years}
        marketTradeDate={marketTradeDate}
      />
      {aggregate && (
        <p>
          Pontuação com pesos iguais em {requiredFactors} fatores, calculada para {scoreSampleSize}{' '}
          empresas com dados completos.
        </p>
      )}
      {(factor === 'price' || factor === 'score') && (
        <p>
          {marketTradeDate ? (
            <>
              Preço medido por {priceLabel} no pregão de{' '}
              <time dateTime={marketTradeDate}>
                {marketTradeDate.split('-').reverse().join('/')}
              </time>
              .
            </>
          ) : (
            'Aguardando valor de mercado no lote privado para o fator preço.'
          )}
        </p>
      )}
      {factor === 'growth' && (
        <p>
          Crescimento anualizado de {years[0]} a {years.at(-1)}, com cinco exercícios e valores de
          início e fim positivos. Selecione uma companhia para ver a série anual.
        </p>
      )}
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
      {matches.length === 0 ? (
        <EmptyState
          icon="search"
          title="Nenhuma companhia encontrada"
          description="Ajuste os filtros do ranking."
        />
      ) : (
        <div className="screener-results roic-ranking-results">
          <ScreenerToolbar
            count={formatCompanyCount(matches.length, groupRows.length)}
            currentPage={page}
            totalPages={Math.ceil(matches.length / pageSize)}
            onPageChange={showPage}
            paginationLabel="Paginação do ranking de fundamentos"
          />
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
                      ? `${group} em ${years.at(-1)}`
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
                {visible.map((row) => (
                  <tr key={row.name}>
                    <td className="ranking-position">
                      {row[factor] === null ? '—' : rankByValue.get(row[factor])}
                    </td>
                    <th scope="row">
                      {showGrowth ? (
                        <button
                          type="button"
                          className="ranking-company-link"
                          aria-label={`Ver crescimento de ${row.name}`}
                          aria-expanded={expandedName === row.name}
                          aria-controls={expandedName === row.name ? growthDetailId : undefined}
                          onClick={(event) => {
                            growthTrigger.current = event.currentTarget;
                            setExpandedName(expandedName === row.name ? null : row.name);
                          }}
                        >
                          {row.name}
                        </button>
                      ) : (
                        row.name
                      )}
                      <small>{row.sector}</small>
                    </th>
                    <td>
                      {formatRankingValue(row, factor)}
                      {factor === 'growth' && row.growthReason && <small>{row.growthReason}</small>}
                    </td>
                    {factor === 'growth' && (
                      <>
                        <td>
                          {row.growthBaseBrl === null ? '—' : formatCurrency(row.growthBaseBrl)}
                        </td>
                        <td>
                          {row.growthFinalBrl === null ? '—' : formatCurrency(row.growthFinalBrl)}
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
                    <td>{row.validYears}/5</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        </div>
      )}
      {expanded && <GrowthDetail id={growthDetailId} row={expanded} onClose={closeGrowth} />}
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
  const data = useMemo(
    () =>
      source
        ? buildFundamentalRanks(source.comparison, source.leverage, source.reinvestment, market)
        : null,
    [source, market],
  );

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.all([
      loadSectorComparison(signal),
      loadSectorRoicComparison(signal),
      loadSectorLeverage(signal).catch(() => null),
      loadSectorReinvestment(signal).catch(() => null),
    ])
      .then(([roe, roic, leverage, reinvestment]) => {
        if (!signal.aborted) {
          setState({
            status: 'ready',
            source: {
              comparison: combineSnapshots(roe, roic),
              leverage,
              reinvestment,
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
          {marketStatus === 'loading' && (
            <p role="status">Atualizando o lote privado de mercado…</p>
          )}
          {marketStatus === 'expired' && (
            <p role="alert">
              Sessão expirada. <a href="/auth/login">Entrar novamente</a> para atualizar os preços.
            </p>
          )}
          {privateHostEnabled && (marketStatus === 'empty' || marketStatus === 'error') && (
            <p role="status">Lote de mercado indisponível. Tente novamente em instantes.</p>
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
            <p>Abra o arquivo latest.json da coleta privada para habilitar a pontuação completa.</p>
          )}
          {fileError && <p role="alert">{fileError}</p>}
          {fileStatus && <p role="status">{fileStatus}</p>}
          <RankingResults data={data} />
        </>
      )}
    </Panel>
  );
}
