import type {
  QuarterlyResultsSnapshot,
  SectorLeverageSnapshot,
  SectorReinvestmentSnapshot,
} from '@moat/data-contracts';
import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { sectorMedians } from '../../shared/analytics/sectorMedians';
import { loadQuarterlyResults } from '../../shared/data-client/quarterlyResults';
import { loadSectorComparison } from '../../shared/data-client/sectorComparison';
import { loadSectorLeverage } from '../../shared/data-client/sectorLeverage';
import { loadSectorMultiples } from '../../shared/data-client/sectorMultiples';
import { loadSectorReinvestment } from '../../shared/data-client/sectorReinvestment';
import { loadSectorRoicComparison } from '../../shared/data-client/sectorRoicComparison';
import { useMarketYields } from '../../shared/data-client/useMarketYields';
import { sheetCompanyParam } from '../../shared/navigation/companySheet';
import { companyValuationPath } from '../../shared/navigation/valuation';
import { Button, ButtonLink, EmptyState, Input, PageHeader, Panel } from '../../shared/ui';
import { combineSnapshots, type ComparisonData } from '../company/companyQualityData';
import {
  buildMultiplesRows,
  hasMarketCaps,
  type AccountsBatch,
  type MarketSource,
} from '../multiples/multiplesRows';
import { buildFundamentalRanks } from '../ranking/fundamentalRanks';
import { compareNames } from '../screener/presentation';
import { buildGrowthRows } from '../valuation/impliedGrowth';
import { CompanyComparison } from './CompanyComparison';
import { maxCompanies, type ComparedCompany } from './companyComparison';
import { CompanySheet } from './CompanySheet';
import { findCompanies, type SheetCompany } from './companySearch';
import './company-sheet.css';

interface SheetSource {
  comparison: ComparisonData;
  accounts: AccountsBatch;
  leverage: SectorLeverageSnapshot | null;
  reinvestment: SectorReinvestmentSnapshot | null;
  quarterly: QuarterlyResultsSnapshot | null;
}
type LoadState = { status: 'loading' | 'error' } | { status: 'ready'; source: SheetSource };

const matchLimit = 8;

function CompanySearch({
  companies,
  label,
  action,
  placeholder,
  onSelect,
}: {
  companies: SheetCompany[];
  label: string;
  action: string;
  placeholder: string;
  onSelect: (name: string) => void;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [matches, setMatches] = useState<SheetCompany[] | null>(null);

  function open(name: string) {
    setText('');
    setMatches(null);
    onSelect(name);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    const found = findCompanies(companies, text);
    const [first] = found;
    if (first && found.length === 1) open(first.name);
    else setMatches(found);
  }

  return (
    <form className="company-sheet-search" role="search" onSubmit={submit}>
      <Input
        id={`${id}-company`}
        label={label}
        type="search"
        placeholder={placeholder}
        list={`${id}-companies`}
        autoComplete="off"
        value={text}
        onChange={(event) => {
          const { value } = event.currentTarget;
          setText(value);
          setMatches(null);
          // Escolher na lista de sugestões já escolhe a empresa.
          if (companies.some(({ name }) => name === value)) open(value);
        }}
      />
      <datalist id={`${id}-companies`}>
        {companies.map(({ name, ticker }) => (
          <option key={name} value={name}>
            {ticker}
          </option>
        ))}
      </datalist>
      <Button type="submit" variant="primary">
        {action}
      </Button>
      {matches && (
        <div className="company-sheet-search__matches">
          <p role="status">
            {matches.length === 0
              ? 'Nenhuma empresa da seleção tem esse nome ou código.'
              : `${matches.length} empresas encontradas.${matches.length > matchLimit ? ' Escreva mais do nome para reduzir a lista.' : ''}`}
          </p>
          {matches.slice(0, matchLimit).map(({ name }) => (
            <Button key={name} onClick={() => open(name)}>
              {name}
            </Button>
          ))}
        </div>
      )}
    </form>
  );
}

function SheetContent({ source }: { source: SheetSource }) {
  const { comparison, accounts, leverage, reinvestment, quarterly } = source;
  const [searchParams, setSearchParams] = useSearchParams();
  const { batch, status } = useMarketYields();
  const asOf = accounts.annual.manifest.asOf;
  const market = batch?.selectionAsOf === asOf ? batch : null;
  const priced = market && hasMarketCaps(market, asOf) ? market : null;

  const ranks = useMemo(
    () => buildFundamentalRanks(comparison, leverage, reinvestment, market, accounts.trailing),
    [comparison, leverage, reinvestment, market, accounts],
  );
  const rows = useMemo(() => {
    const quotes: MarketSource = priced
      ? { mode: 'automatic', batch: priced }
      : { mode: 'manual', unit: 'price' };
    return buildMultiplesRows(accounts, quotes, {});
  }, [accounts, priced]);
  const medians = useMemo(
    () =>
      priced
        ? sectorMedians(rows.map(({ company, measures }) => ({ sector: company.sector, measures })))
        : null,
    [priced, rows],
  );
  const companies = useMemo(
    () =>
      rows
        .map(({ name, quote }) => ({ name, ticker: quote?.ticker ?? null }))
        .sort((left, right) => compareNames(left.name, right.name)),
    [rows],
  );

  const requested = searchParams.getAll(sheetCompanyParam);
  const compared: ComparedCompany[] = [...new Set(requested)]
    .flatMap((requestedName) => {
      const row = rows.find(({ name }) => name === requestedName);
      const company = comparison.companies.find(({ name }) => name === requestedName);
      if (!row || !company) return [];
      return {
        row,
        company,
        quarterly:
          quarterly?.manifest.asOf === asOf
            ? (quarterly.companies.find(({ name }) => name === requestedName) ?? null)
            : null,
        marketGap:
          row.marketCap === null
            ? (priced?.companies.find(({ name }) => name === requestedName)?.valuation.reason ??
              null)
            : null,
      };
    })
    .slice(0, maxCompanies);
  const names = compared.map(({ row }) => row.name);
  const [only] = compared.length === 1 ? compared : [];
  const comparing = compared.length > 1;
  const open = (chosen: string[]) =>
    setSearchParams(chosen.map((name): [string, string] => [sheetCompanyParam, name]));
  const growth = comparing
    ? buildGrowthRows(
        {
          comparison: { ...comparison, companies: compared.map(({ company }) => company) },
          leverage,
          reinvestment,
          costs: accounts.costs ?? null,
        },
        priced,
        null,
      )
    : null;

  return (
    <>
      <Panel aria-label="Escolher empresa">
        <div className="company-sheet-searches">
          {!comparing && (
            <CompanySearch
              companies={companies}
              label="Nome ou código da ação"
              action="Abrir ficha"
              placeholder="WEG ou WEGE3"
              onSelect={(name) => open([name])}
            />
          )}
          {compared.length > 0 && compared.length < maxCompanies && (
            <CompanySearch
              companies={companies.filter(({ name }) => !names.includes(name))}
              label={comparing ? 'Adicionar a terceira empresa' : 'Comparar com'}
              action={comparing ? 'Adicionar' : 'Comparar'}
              placeholder="Nome ou código"
              onSelect={(name) => open([...names, name])}
            />
          )}
          {comparing && (
            <Button variant="quiet" onClick={() => open([])}>
              Limpar comparação
            </Button>
          )}
        </div>
      </Panel>
      {comparing && growth ? (
        <CompanyComparison
          companies={compared}
          context={{ ranks, growth }}
          tradeDate={priced?.tradeDate ?? null}
          loadingPrice={status === 'loading'}
          onRemove={(removed) => open(names.filter((name) => name !== removed))}
        />
      ) : only ? (
        <CompanySheet
          key={only.row.name}
          row={only.row}
          company={only.company}
          ranks={ranks}
          medians={medians}
          tradeDate={priced?.tradeDate ?? null}
          marketGap={only.marketGap}
          loadingPrice={status === 'loading'}
          quarterlyResults={only.quarterly}
          capitalParameters={
            accounts.costs?.manifest.asOf === asOf ? accounts.costs.manifest : null
          }
          actions={
            <ButtonLink to={companyValuationPath(only.row.name)} variant="quiet">
              Abrir Valuation
            </ButtonLink>
          }
        />
      ) : (
        <EmptyState
          icon="search"
          title={requested.length > 0 ? 'Empresa fora da seleção' : 'Escolha uma empresa'}
          description={
            requested.length > 0
              ? 'Confira o nome ou o código. A ficha cobre as empresas da seleção anual do site.'
              : 'A ficha reúne preço, múltiplos, contas, histórico e posição no ranking de uma empresa. Depois de abrir uma, você pode comparar com outras duas.'
          }
        />
      )}
    </>
  );
}

export function CompanySheetPage() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.all([
      loadSectorComparison(signal),
      loadSectorRoicComparison(signal),
      loadSectorMultiples(signal),
      loadSectorLeverage(signal).catch(() => null),
      loadSectorReinvestment(signal).catch(() => null),
      loadQuarterlyResults(signal).catch(() => null),
    ])
      .then(([roe, roic, accounts, leverage, reinvestment, quarterly]) => {
        const comparison = combineSnapshots(roe, roic);
        if (comparison.roic.asOf !== accounts.annual.manifest.asOf)
          throw new Error('Os lotes da ficha têm seleções diferentes.');
        if (!signal.aborted)
          setState({
            status: 'ready',
            source: { comparison, accounts, leverage, reinvestment, quarterly },
          });
      })
      .catch(() => {
        if (!signal.aborted) setState({ status: 'error' });
      });
    return () => controller.abort();
  }, [attempt]);

  return (
    <div className="feature-page module-page">
      <PageHeader
        title="Ficha da empresa"
        description="Veja em uma página o preço, os múltiplos, as contas e a posição de uma empresa no ranking, ou compare até três."
      />
      {state.status === 'loading' && <p role="status">Carregando contas da CVM…</p>}
      {state.status === 'error' && (
        <EmptyState
          icon="database"
          title="Ficha indisponível"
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
      {state.status === 'ready' && <SheetContent source={state.source} />}
    </div>
  );
}
