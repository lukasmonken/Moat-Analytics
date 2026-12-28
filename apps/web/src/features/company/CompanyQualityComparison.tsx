import type {
  MarketYieldsSnapshot,
  SectorLeverageSnapshot,
  SectorMarginsSnapshot,
  SectorReinvestmentSnapshot,
  TrailingAccountsSnapshot,
} from '@moat/data-contracts';
import { useEffect, useMemo, useState } from 'react';
import {
  adjustedDebtLabel,
  debtNotice,
  investmentsBesideDebt,
} from '../../shared/analytics/debtNotes';
import { formatRatio, matchesRatioRange, type RatioRange } from '../../shared/analytics/ratios';
import { spreadToRiskFreeRate } from '../../shared/analytics/riskFreeRate';
import { cdiRateUrl } from '../../shared/data-client/riskFreeRate';
import { loadSectorComparison } from '../../shared/data-client/sectorComparison';
import { loadSectorLeverage } from '../../shared/data-client/sectorLeverage';
import { loadSectorMargins } from '../../shared/data-client/sectorMargins';
import { loadTrailingAccounts } from '../../shared/data-client/sectorMultiples';
import { loadSectorReinvestment } from '../../shared/data-client/sectorReinvestment';
import { loadSectorRoicComparison } from '../../shared/data-client/sectorRoicComparison';
import { useMarketYields } from '../../shared/data-client/useMarketYields';
import type { RiskFreeRateState } from '../../shared/data-client/useRiskFreeRate';
import { CompanySearchField } from '../../shared/search/CompanySearchField';
import { matchCompanies } from '../../shared/search/companySearch';
import {
  Button,
  EmptyState,
  Icon,
  FilterGroup,
  InfoNote,
  Panel,
  RatioRangeSelect,
  Select,
  Table,
} from '../../shared/ui';
import { ScreenerExport } from '../screener/ScreenerExport';
import { ScreenerPages } from '../screener/ScreenerPages';
import {
  compareNames,
  defaultPageSize,
  formatCompanyCount,
  pageSizes,
} from '../screener/presentation';
import { AnnualReturns, ComparisonNote } from './AnnualReturns';
import {
  CompanyCalculation,
  calculationId,
  type CompanyIndicator,
} from './CompanyQualityCalculation';
import {
  annualComparisonContext,
  combineSnapshots,
  comparisonSector,
  orderByReturn,
  type Company,
  type ComparisonData,
} from './companyQualityData';
import { comparisonReport } from './companyQualityReport';
import { companyRate, recentAccounts } from './recentAccounts';
import { formatPoints, formatRate } from './QualityHistory';
import { formatCompactCurrency, formatCurrency, formatDate } from './financialPresentation';
import './sector-comparison.css';

type LoadState =
  | { status: 'loading' | 'error' }
  | { status: 'ready'; data: ComparisonData; trailing: TrailingAccountsSnapshot | null };

function CdiReference({ state, reload }: { state: RiskFreeRateState; reload: () => void }) {
  return (
    <p className="company-source-links">
      <span role="status">
        {state.status === 'ready' ? (
          <>
            CDI atual <strong>{formatRate(state.rate.value)} a.a.</strong> ·{' '}
            <time dateTime={state.rate.provenance.referenceDate}>
              {formatDate(state.rate.provenance.referenceDate)}
            </time>
          </>
        ) : state.status === 'loading' ? (
          'Consultando o CDI atual…'
        ) : (
          'CDI atual indisponível.'
        )}
      </span>
      <a href={cdiRateUrl} target="_blank" rel="noreferrer">
        Banco Central do Brasil · SGS 4389
      </a>
      {(state.status === 'error' || state.status === 'unavailable') && (
        <Button variant="quiet" onClick={reload}>
          Atualizar CDI
        </Button>
      )}
    </p>
  );
}

function CompareHistory({ companies, years }: { companies: Company[]; years: number[] }) {
  const [firstName, setFirstName] = useState('');
  const [secondName, setSecondName] = useState('');
  const first = companies.find(({ name }) => name === firstName);
  const peers = first
    ? companies.filter(({ name, metric }) => name !== first.name && metric === first.metric)
    : [];
  const second = peers.find(({ name }) => name === secondName);
  const context = first && annualComparisonContext(first, years.at(-1) ?? 0);

  return (
    <details className="company-observation">
      <summary>Comparar histórico</summary>
      <div className="company-observation-body">
        <div className="sector-comparison-filters">
          <Select
            id="company-quality-first"
            label="Primeira empresa"
            value={firstName}
            onChange={(event) => {
              setFirstName(event.currentTarget.value);
              setSecondName('');
            }}
          >
            <option value="">Selecione uma empresa</option>
            {(['ROE', 'ROIC'] as const).map((metric) => (
              <optgroup key={metric} label={metric}>
                {companies
                  .filter((company) => company.metric === metric)
                  .map(({ name }) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </Select>
          <Select
            id="company-quality-second"
            label="Segunda empresa (opcional)"
            value={secondName}
            disabled={!first}
            onChange={(event) => setSecondName(event.currentTarget.value)}
          >
            <option value="">Selecione outra empresa com o mesmo indicador</option>
            {peers.map(({ name }) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>
        </div>
        {first && (
          <AnnualReturns
            companies={second ? [first, second] : [first]}
            years={years}
            label={`Histórico de ${first.metric}`}
          />
        )}
        {context && first && <ComparisonNote context={context} company={first.name} />}
      </div>
    </details>
  );
}

const recentPeriod = 'recent';

function ComparisonResults({
  data,
  trailing,
  rateState,
  reloadRate,
  marketYields,
  leverage,
  reinvestment,
  margins,
}: {
  data: ComparisonData;
  trailing: TrailingAccountsSnapshot | null;
  marketYields: MarketYieldsSnapshot | null;
  leverage: SectorLeverageSnapshot | null;
  reinvestment: SectorReinvestmentSnapshot | null;
  margins: SectorMarginsSnapshot | null;
  rateState: RiskFreeRateState;
  reloadRate: () => void;
}) {
  const { companies, roe, roic } = data;
  const latestYear = roe.years.at(-1) ?? 0;
  const [period, setPeriod] = useState<number | typeof recentPeriod>(recentPeriod);
  const [search, setSearch] = useState('');
  const [sector, setSector] = useState('');
  const [metric, setMetric] = useState<Company['metric'] | ''>('');
  const [order, setOrder] = useState<'name' | 'return'>('name');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<string>(defaultPageSize);
  const [selectedName, setSelectedName] = useState('');
  const [leverageRange, setLeverageRange] = useState<RatioRange>('all');
  const [reinvestmentRange, setReinvestmentRange] = useState<RatioRange>('all');
  const sectors = useMemo(
    () => [...new Set(companies.map(comparisonSector))].sort(compareNames),
    [companies],
  );
  const rate = rateState.status === 'ready' ? rateState.rate : null;
  const marketOfSelection = marketYields?.selectionAsOf === roe.asOf ? marketYields : null;
  const recentByName = useMemo(
    () => recentAccounts(data, trailing, marketOfSelection),
    [data, trailing, marketOfSelection],
  );
  // Sem balanço posterior ao anual, a página abre no último exercício.
  const isRecent = period === recentPeriod && recentByName.size > 0;
  const year = period === recentPeriod ? latestYear : period;
  const recentOf = (name: string) => (isRecent ? recentByName.get(name) : undefined);
  const rateOf = (company: Company) => companyRate(company, year, recentOf(company.name));
  const showCdi = year === latestYear;
  const outdatedSelection =
    showCdi && marketYields !== null && marketYields.selectionAsOf !== roe.asOf
      ? marketYields.selectionAsOf
      : null;
  const yieldSnapshot = showCdi ? marketOfSelection : null;
  const yieldsByName = useMemo(
    () => new Map(yieldSnapshot?.companies.map(({ name, valuation }) => [name, valuation])),
    [yieldSnapshot],
  );
  const leverageSnapshot =
    showCdi && leverage?.manifest.asOf === roic.asOf && leverage.manifest.year === year
      ? leverage
      : null;
  const leverageByName = useMemo(
    () => new Map(leverageSnapshot?.companies.map((company) => [company.name, company])),
    [leverageSnapshot],
  );
  const reinvestmentSnapshot =
    showCdi && reinvestment?.manifest.asOf === roic.asOf && reinvestment.manifest.year === year
      ? reinvestment
      : null;
  const reinvestmentByName = useMemo(
    () => new Map(reinvestmentSnapshot?.companies.map((company) => [company.name, company])),
    [reinvestmentSnapshot],
  );
  const showLeverageFilter = leverageSnapshot !== null && metric !== 'ROE';
  const showReinvestmentFilter = reinvestmentSnapshot !== null && metric !== 'ROE';
  const activeLeverageRange = showLeverageFilter ? leverageRange : 'all';
  const activeReinvestmentRange = showReinvestmentFilter ? reinvestmentRange : 'all';
  const byReturn = metric !== '' && order === 'return';
  const names = companies.map(({ name }) => name);
  const found = matchCompanies(names, search);
  const filtered = companies.filter((company) => {
    if (
      (sector && comparisonSector(company) !== sector) ||
      (metric && company.metric !== metric) ||
      !found.has(company.name)
    ) {
      return false;
    }
    if (activeLeverageRange === 'all' && activeReinvestmentRange === 'all') return true;
    if (company.metric !== 'ROIC') return false;
    const leverageValue = leverageOf(company.name).value;
    const reinvestmentValue = reinvestmentByName.get(company.name)?.value;
    return (
      matchesRatioRange(leverageValue, activeLeverageRange) &&
      matchesRatioRange(reinvestmentValue, activeReinvestmentRange)
    );
  });
  const hasRoic = filtered.some((company) => company.metric === 'ROIC');
  const showLeverage = showLeverageFilter && hasRoic;
  const showReinvestment = showReinvestmentFilter && hasRoic;
  const firstMetric = filtered[0]?.metric;
  const metricLabel =
    firstMetric && filtered.every((company) => company.metric === firstMetric)
      ? firstMetric
      : 'ROIC ou ROE';
  const matches = byReturn ? orderByReturn(filtered, (company) => rateOf(company).value) : filtered;
  const rowsPerPage = Number(pageSize);
  const offset = (page - 1) * rowsPerPage;
  const visible = matches.slice(offset, offset + rowsPerPage);
  const audited = visible.find(({ name }) => name === selectedName);
  const companyMargins =
    audited?.metric === 'ROIC' &&
    margins?.manifest.year === year &&
    margins.manifest.asOf === roe.asOf
      ? margins.companies.find(({ name }) => name === audited.name)
      : undefined;
  const indicators = audited ? companyIndicators(audited) : [];

  /** Dívida de 12 meses quando o período escolhido e as contas da empresa permitem. */
  function leverageOf(name: string) {
    const leverageRow = leverageByName.get(name);
    const factor = recentOf(name)?.factors.leverage;
    if (!factor)
      return {
        value: leverageRow?.value ?? null,
        text: formatRatio(leverageRow?.value ?? null, leverageRow?.inputs),
        reason: leverageRow?.reason ?? null,
      };
    return {
      value: factor.value,
      text: formatRatio(factor.value, factor.gap?.status === 'not-applicable'),
      reason: factor.gap?.reason ?? null,
    };
  }

  function yieldOf(name: string) {
    const marketYield = yieldsByName.get(name);
    const recent = recentOf(name);
    if (recent?.factors.price)
      return {
        value: recent.factors.price.value,
        reason: recent.factors.price.gap?.reason ?? null,
        label: recent.accounts.metric === 'ROIC' ? 'NOPAT/EV' : 'Earnings yield',
        period: '12 meses',
      };
    if (!marketYield) return null;
    return {
      value: marketYield.accounting ? marketYield.value : null,
      reason: marketYield.reason,
      label: marketYield.metric === 'operatingYield' ? 'NOPAT/EV' : 'Earnings yield',
      period: marketYield.accounting?.referenceDate.slice(0, 4) ?? '',
    };
  }

  function companyIndicators({ name, metric: companyMetric }: Company): CompanyIndicator[] {
    const rows: CompanyIndicator[] = [];
    const leverageRow = leverageByName.get(name);
    const reinvestmentRow = reinvestmentByName.get(name);
    const marketYield = yieldOf(name);
    const recent = recentOf(name);
    const ofYear = recent ? ` em ${year}` : '';
    if (companyMetric === 'ROIC' && leverageRow) {
      const leverageValue = leverageOf(name);
      rows.push({
        label: `Dívida líquida/EBITDA${recent ? ' de 12 meses' : ''}`,
        value: leverageValue.text,
        reason: leverageValue.reason,
        notice: debtNotice(name),
      });
      const investments = investmentsBesideDebt(leverageRow);
      if (investments) {
        rows.push({
          label: `Aplicações financeiras de curto prazo${ofYear}`,
          value: formatCompactCurrency(investments.amountBrl),
          reason: null,
          notice:
            'Fora da dívida líquida.' +
            (investments.ratio === null || recent
              ? ''
              : ` Com o desconto, a dívida líquida/EBITDA seria ${formatRatio(investments.ratio)}.`),
        });
      }
    }
    if (companyMetric === 'ROIC' && reinvestmentRow) {
      rows.push({
        label: `NOPAT/reinvestimento${ofYear}`,
        value: formatRatio(reinvestmentRow.value, reinvestmentRow.inputs),
        reason: reinvestmentRow.reason,
      });
    }
    if (marketYield) {
      rows.push({
        label: 'Rendimento implícito',
        value: formatRate(marketYield.value),
        reason: marketYield.reason,
      });
    }
    return rows;
  }

  function showPage(nextPage: number) {
    setPage(nextPage);
    setSelectedName('');
  }

  return (
    <>
      {showCdi && <CdiReference state={rateState} reload={reloadRate} />}
      {yieldSnapshot && (
        <p className="company-source-links">
          <span>
            Valor de mercado no pregão de{' '}
            <time dateTime={yieldSnapshot.tradeDate}>{formatDate(yieldSnapshot.tradeDate)}</time>
          </span>
        </p>
      )}
      {outdatedSelection && (
        <p role="alert">
          O lote de valores de mercado usa a seleção de{' '}
          <time dateTime={outdatedSelection}>{formatDate(outdatedSelection)}</time> e esta página
          usa a de <time dateTime={roe.asOf}>{formatDate(roe.asOf)}</time>. O rendimento implícito
          fica indisponível até as datas coincidirem.
        </p>
      )}
      <div className="sector-comparison-filters">
        <CompanySearchField
          id="company-quality-search"
          label="Buscar empresa"
          names={names}
          value={search}
          onChange={(text) => {
            setSearch(text);
            showPage(1);
          }}
        />
        <FilterGroup
          active={
            [
              sector,
              metric,
              isRecent ? false : recentByName.size > 0 || year !== latestYear,
              leverageRange !== 'all',
              reinvestmentRange !== 'all',
            ].filter(Boolean).length
          }
        >
          <Select
            id="company-quality-sector"
            label="Setor"
            value={sector}
            onChange={(event) => {
              setSector(event.currentTarget.value);
              showPage(1);
            }}
          >
            <option value="">Todos os setores</option>
            {sectors.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>
          <Select
            id="company-quality-metric"
            label="Indicador"
            value={metric}
            onChange={(event) => {
              const value = event.currentTarget.value;
              const nextMetric = value === 'ROE' || value === 'ROIC' ? value : '';
              setMetric(nextMetric);
              if (!nextMetric) setOrder('name');
              showPage(1);
            }}
          >
            <option value="">ROE e ROIC</option>
            <option value="ROE">ROE</option>
            <option value="ROIC">ROIC</option>
          </Select>
          <Select
            id="company-quality-year"
            label="Período"
            value={isRecent ? recentPeriod : year}
            onChange={(event) => {
              const { value } = event.currentTarget;
              setPeriod(value === recentPeriod ? recentPeriod : Number(value));
              showPage(1);
            }}
          >
            {recentByName.size > 0 && <option value={recentPeriod}>Últimos 12 meses</option>}
            {[...roe.years].reverse().map((entry) => (
              <option key={entry} value={entry}>
                {entry}
              </option>
            ))}
          </Select>
          {showLeverageFilter && (
            <RatioRangeSelect
              id="company-quality-leverage-range"
              label="Faixa de dívida líquida/EBITDA"
              value={leverageRange}
              onChange={(next) => {
                setLeverageRange(next);
                showPage(1);
              }}
            />
          )}
          {showReinvestmentFilter && (
            <RatioRangeSelect
              id="company-quality-reinvestment-range"
              label="Faixa de NOPAT/reinvestimento"
              value={reinvestmentRange}
              onChange={(next) => {
                setReinvestmentRange(next);
                showPage(1);
              }}
            />
          )}
          <Select
            id="company-quality-order"
            label="Ordenação"
            value={order}
            onChange={(event) => {
              setOrder(event.currentTarget.value === 'return' ? 'return' : 'name');
              showPage(1);
            }}
          >
            <option value="name">Nome (A–Z)</option>
            <option value="return" disabled={!metric}>
              {metric ? 'Maior retorno' : 'Maior retorno (selecione ROE ou ROIC)'}
            </option>
          </Select>
          <Select
            id="company-quality-page-size"
            label="Linhas por página"
            value={pageSize}
            onChange={(event) => {
              setPageSize(event.currentTarget.value);
              showPage(1);
            }}
          >
            {pageSizes.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </Select>
        </FilterGroup>
        <ScreenerExport
          filename="moat-comparativo-empresas.xlsx"
          filteredCount={matches.length}
          build={(scope) =>
            comparisonReport(
              data,
              scope === 'filtered' ? matches : companies,
              year,
              latestYear,
              rate,
              {
                metric: scope === 'filtered' ? metric : '',
                order: scope === 'filtered' && byReturn ? 'return' : 'name',
              },
              isRecent ? recentByName : null,
            )
          }
        />
      </div>
      {matches.length === 0 ? (
        <EmptyState
          icon="search"
          title="Nenhuma empresa encontrada"
          description="Ajuste a busca ou os filtros."
        />
      ) : (
        <>
          <ScreenerPages
            count={formatCompanyCount(matches.length, companies.length)}
            currentPage={page}
            totalPages={Math.ceil(matches.length / rowsPerPage)}
            onPageChange={showPage}
            paginationLabel="Paginação das empresas"
          >
            <p>Selecione o nome da empresa para ver o cálculo e os cinco exercícios.</p>
            <div
              className="company-table-scroll"
              role="region"
              aria-label="Resultados das empresas"
              tabIndex={0}
            >
              <Table
                className="sector-comparison-table company-history-table"
                aria-label="Indicadores das empresas"
              >
                <thead>
                  <tr>
                    <th scope="col" aria-sort={byReturn ? undefined : 'ascending'}>
                      Empresa
                    </th>
                    <th scope="col">Indicador</th>
                    <th scope="col" aria-sort={byReturn ? 'descending' : undefined}>
                      {metricLabel} {isRecent ? 'de 12 meses' : `em ${year}`}
                    </th>
                    {showCdi && <th scope="col">Diferença para o CDI atual</th>}
                    {showLeverage && <th scope="col">Dívida líquida/EBITDA</th>}
                    {showReinvestment && (
                      <th scope="col">NOPAT/reinvestimento{isRecent && ` em ${year}`}</th>
                    )}
                    {yieldSnapshot && <th scope="col">Rendimento implícito</th>}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((company) => {
                    const { value, reason } = rateOf(company);
                    const recent = recentOf(company.name);
                    const expanded = selectedName === company.name;
                    const debtText = debtNotice(company.name);
                    const marketYield = yieldOf(company.name);
                    const reinvestmentRow =
                      company.metric === 'ROIC' ? reinvestmentByName.get(company.name) : undefined;
                    return (
                      <tr key={company.name}>
                        <th
                          scope="row"
                          aria-label={`${company.name} · ${comparisonSector(company)}`}
                        >
                          <button
                            type="button"
                            className="company-name-button"
                            aria-label={`Ver cálculo de ${company.name}`}
                            aria-expanded={expanded}
                            aria-controls={expanded ? calculationId : undefined}
                            onClick={() => setSelectedName(expanded ? '' : company.name)}
                          >
                            <span>{company.name}</span>
                            <Icon name="chevron-down" size={14} />
                          </button>
                          <small>{comparisonSector(company)}</small>
                        </th>
                        <td>{company.metric}</td>
                        <td>
                          {formatRate(value)}
                          {value === null && <small className="company-reason">{reason}</small>}
                          {value !== null && isRecent && (
                            <small>
                              {recent
                                ? `Até ${formatDate(recent.accounts.filing.referenceDate)}`
                                : `Exercício de ${year}`}
                            </small>
                          )}
                        </td>
                        {showCdi && (
                          <td>{formatPoints(spreadToRiskFreeRate(value, rate), true)}</td>
                        )}
                        {showLeverage && (
                          <td>
                            {company.metric === 'ROIC' ? leverageOf(company.name).text : '—'}
                            {debtText && (
                              <InfoNote
                                label={adjustedDebtLabel}
                                text={debtText}
                                subject={company.name}
                              />
                            )}
                          </td>
                        )}
                        {showReinvestment && (
                          <td>
                            {company.metric === 'ROIC'
                              ? formatRatio(reinvestmentRow?.value ?? null, reinvestmentRow?.inputs)
                              : '—'}
                            {reinvestmentRow?.inputs && (
                              <>
                                <small>
                                  Reinvestimento{' '}
                                  {formatCurrency(reinvestmentRow.inputs.reinvestmentBrl)}
                                </small>
                                {reinvestmentRow.value === null && (
                                  <small className="company-reason">{reinvestmentRow.reason}</small>
                                )}
                              </>
                            )}
                          </td>
                        )}
                        {yieldSnapshot && (
                          <td>
                            {marketYield?.value != null ? (
                              <>
                                {formatRate(marketYield.value)}
                                <small>
                                  {marketYield.label} · {marketYield.period}
                                </small>
                              </>
                            ) : (
                              'Indisponível'
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>
          </ScreenerPages>
        </>
      )}
      {audited && (
        <CompanyCalculation
          company={audited}
          year={year}
          recent={recentOf(audited.name)}
          years={roe.years}
          indicators={indicators}
          taxRate={roic.taxRate}
          margins={companyMargins}
        />
      )}
      <CompareHistory companies={companies} years={roe.years} />
      <p className="company-source-links">
        {yieldSnapshot && (
          <span>
            Dados de mercado do pregão de{' '}
            <time dateTime={yieldSnapshot.tradeDate}>{formatDate(yieldSnapshot.tradeDate)}</time>
          </span>
        )}
        <span>
          Seleção de <time dateTime={roe.asOf}>{formatDate(roe.asOf)}</time>
        </span>
        {roe.verifiedOn && roe.verifiedOn === roic.verifiedOn && (
          <span>
            CVM conferida em <time dateTime={roe.verifiedOn}>{formatDate(roe.verifiedOn)}</time>
          </span>
        )}
        <a href={roe.source.datasetUrl} target="_blank" rel="noreferrer">
          Demonstrativos da CVM
        </a>
        <a href={roe.sectorSource.datasetUrl} target="_blank" rel="noreferrer">
          Setores da CVM
        </a>
        <a href={roe.source.licenseUrl} target="_blank" rel="noreferrer">
          {roe.source.license}
        </a>
      </p>
    </>
  );
}

export function CompanyQualityComparison({
  rateState,
  reloadRate,
}: {
  rateState: RiskFreeRateState;
  reloadRate: () => void;
}) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const { batch: marketYields, status: marketStatus } = useMarketYields();
  const [leverage, setLeverage] = useState<SectorLeverageSnapshot | null>(null);
  const [reinvestment, setReinvestment] = useState<SectorReinvestmentSnapshot | null>(null);
  const [margins, setMargins] = useState<SectorMarginsSnapshot | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.all([
      loadSectorComparison(signal),
      loadSectorRoicComparison(signal),
      loadTrailingAccounts(signal).catch(() => null),
    ])
      .then(([roe, roic, trailing]) => {
        if (!signal.aborted)
          setState({ status: 'ready', data: combineSnapshots(roe, roic), trailing });
      })
      .catch(() => {
        if (!signal.aborted) setState({ status: 'error' });
      });
    void loadSectorLeverage(signal)
      .then((snapshot) => {
        if (!signal.aborted) setLeverage(snapshot);
      })
      .catch(() => {
        if (!signal.aborted) setLeverage(null);
      });
    void loadSectorReinvestment(signal)
      .then((snapshot) => {
        if (!signal.aborted) setReinvestment(snapshot);
      })
      .catch(() => {
        if (!signal.aborted) setReinvestment(null);
      });
    void loadSectorMargins(signal).then(
      (snapshot) => {
        if (!signal.aborted) setMargins(snapshot);
      },
      () => {
        if (!signal.aborted) setMargins(null);
      },
    );
    return () => controller.abort();
  }, [attempt]);

  return (
    <Panel
      className="company-panel sector-comparison-panel"
      aria-labelledby="company-quality-heading"
    >
      <div>
        <h2 id="company-quality-heading">Comparar empresas</h2>
        <p>ROE para bancos e seguradoras. ROIC estimado para as demais empresas.</p>
      </div>
      {state.status === 'loading' && <p role="status">Carregando indicadores da CVM…</p>}
      {marketStatus === 'expired' && (
        <p role="alert">
          Sessão expirada. <a href="/auth/login">Entrar novamente</a> para atualizar os preços.
        </p>
      )}
      {marketStatus === 'error' && (
        <p role="alert">
          Falha ao carregar os valores de mercado. O rendimento implícito fica indisponível nesta
          consulta.
        </p>
      )}
      {state.status === 'error' && (
        <EmptyState
          icon="company"
          title="Indicadores indisponíveis"
          description="Houve um problema ao carregar o comparativo da CVM."
        >
          <Button
            onClick={() => {
              setState({ status: 'loading' });
              setAttempt((current) => current + 1);
            }}
          >
            Recarregar indicadores
          </Button>
        </EmptyState>
      )}
      {state.status === 'ready' && (
        <ComparisonResults
          data={state.data}
          trailing={state.trailing}
          rateState={rateState}
          reloadRate={reloadRate}
          marketYields={marketYields}
          leverage={leverage}
          reinvestment={reinvestment}
          margins={margins}
        />
      )}
    </Panel>
  );
}
