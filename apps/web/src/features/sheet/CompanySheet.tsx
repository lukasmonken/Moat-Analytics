import { hasRecentFiling, type CompanyHistory, type QuarterlyCompany } from '@moat/data-contracts';
import type { ReactNode } from 'react';
import { adjustedDebtLabel } from '../../shared/analytics/debtNotes';
import { privateHostEnabled } from '../../shared/privateHost';
import { evolutionRows } from '../../shared/analytics/evolutionRows';
import { withoutCap } from '../../shared/analytics/multiples';
import { sectorGroup, type SectorSummary } from '../../shared/analytics/sectorMedians';
import { DownloadChartButton } from '../../shared/export/DownloadChartButton';
import { chartFilename, missing } from '../../shared/export/chartImage';
import { CopyButton, InfoNote, Panel, Table } from '../../shared/ui';
import { AnnualReturns, ComparisonNote } from '../company/AnnualReturns';
import {
  annualComparisonContext,
  annualObservation,
  annualRate,
  type Company,
} from '../company/companyQualityData';
import { formatRate } from '../company/QualityHistory';
import { formatCompactCurrency, formatCurrency } from '../company/financialPresentation';
import {
  financialMultiples,
  formatMeasure,
  multipleColumns,
  peerMedian,
  type MultiplesRow,
} from '../multiples/multiplesRows';
import { GrowthDetail } from '../ranking/GrowthDetail';
import { RankingDetail } from '../ranking/RankingDetail';
import {
  rankPlace,
  type buildFundamentalRanks,
  type FundamentalFactor,
} from '../ranking/fundamentalRanks';
import { accountsNote, formatRankingValue, rankingGapReason } from '../ranking/rankingPresentation';
import { formatDate } from '../screener/presentation';
import {
  CostOfCapital,
  capitalFigures,
  capitalVerdict,
  type CapitalParameters,
} from './CostOfCapital';
import { AnnualCash, AnnualDividends } from './AnnualPanels';
import { CompanyEvolution } from './CompanyEvolution';
import { measuresFor, measureText } from './evolutionMeasures';
import { sheetText, type SheetFigure } from './sheetText';

const accountRows = [
  ['Receita líquida', 'revenueBrl'],
  ['EBIT', 'ebitBrl'],
  ['EBITDA', 'ebitdaBrl'],
  ['Lucro dos controladores', 'netIncomeBrl'],
  ['Dividendos e JCP pagos', 'dividendsJcpBrl'],
  ['Patrimônio dos controladores', 'equityBrl'],
  ['Dívida líquida', 'netDebtBrl'],
] as const;

/** Bancos e seguradoras não têm receita, EBIT nem dívida comparáveis. */
const financialAccounts = new Set<string>(['netIncomeBrl', 'dividendsJcpBrl', 'equityBrl']);

function Figure({ label, value, note }: SheetFigure) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {value}
        {note && <small>{note}</small>}
      </dd>
    </div>
  );
}

function accountText(
  accounts: MultiplesRow['accounts' | 'company'],
  field: (typeof accountRows)[number][1],
) {
  const value = accounts[field];
  const reason = accounts.gaps[field] ?? null;
  if (value !== null) return { text: formatCompactCurrency(value), reason: null };
  return { text: reason ? 'Indisponível' : 'Não se aplica', reason };
}

function AccountCell({
  accounts,
  field,
}: {
  accounts: MultiplesRow['accounts' | 'company'];
  field: (typeof accountRows)[number][1];
}) {
  const { text, reason } = accountText(accounts, field);
  return (
    <>
      {text}
      {reason && <small>{reason}</small>}
    </>
  );
}

export function CompanySheet({
  row,
  company,
  ranks,
  medians,
  tradeDate,
  marketGap,
  loadingPrice,
  quarterlyResults,
  history,
  capitalParameters,
  actions,
}: {
  row: MultiplesRow;
  company: Company;
  ranks: ReturnType<typeof buildFundamentalRanks>;
  medians: Map<string, SectorSummary> | null;
  tradeDate: string | null;
  /** Motivo do lote para a empresa sem valor de mercado. */
  marketGap: string | null;
  loadingPrice: boolean;
  /** Null quando o lote trimestral não carregou. */
  quarterlyResults: QuarterlyCompany | null;
  /** Null quando o lote com os anos e a dívida não carregou. */
  history: CompanyHistory | null;
  /** Null quando o lote do custo do capital não carregou. */
  capitalParameters: CapitalParameters | null;
  actions: ReactNode;
}) {
  const { name, accounts, quote, marketCap, measures } = row;
  const { years, marketTradeDate } = ranks;
  const year = years.at(-1);
  const annual = row.company;
  const isRoic = company.metric === 'ROIC';
  const ranked = ranks.rows.find((entry) => entry.name === name);
  const context = year === undefined ? undefined : annualComparisonContext(company, year);
  const scoreKey: FundamentalFactor =
    isRoic && marketTradeDate === null ? 'accountingScore' : 'score';
  const place = ranked && rankPlace(ranks.rows, ranked, scoreKey);
  const quarterly = hasRecentFiling(accounts);
  const title = `${name}${quote ? ` (${quote.ticker})` : ''}`;
  const latestReturn = year === undefined ? null : annualRate(annualObservation(company, year));
  const restatedYear = (accounts.restated && year) || null;
  const withoutPrice = loadingPrice ? 'Carregando o preço…' : 'Sem preço do último pregão.';
  const capGap = marketGap ?? withoutPrice;

  const figure = (factor: FundamentalFactor, label: string): SheetFigure[] =>
    ranked && year !== undefined
      ? [
          {
            label,
            value: formatRankingValue(ranked, factor),
            note: accountsNote(ranked, factor, years) ?? rankingGapReason(ranked, factor),
          },
        ]
      : [];
  const figures: SheetFigure[] = [
    {
      label: 'Preço da ação',
      value: quote ? formatCurrency(quote.closePriceBrl) : 'Indisponível',
      note:
        quote && tradeDate
          ? `Pregão de ${formatDate(tradeDate)}${quote.ticker.endsWith('11') ? `. ${quote.ticker} é uma unit, que reúne mais de uma ação` : ''}`
          : withoutPrice,
    },
    {
      label: 'Valor de mercado',
      value: marketCap === null ? 'Indisponível' : formatCompactCurrency(marketCap),
      note: marketCap === null ? capGap : null,
    },
    ...figure('profitability', company.metric),
    ...(isRoic ? figure('leverage', 'Dívida líquida/EBITDA') : []),
  ];
  if (ranked)
    figures.push({
      label: scoreKey === 'score' ? 'Posição no ranking' : 'Posição na pontuação contábil',
      value: place ? `${place.place}ª` : 'Sem nota',
      note: place
        ? `de ${place.total} ${isRoic ? 'empresas' : 'bancos e seguradoras'} com nota`
        : rankingGapReason(ranked, scoreKey),
    });
  const multiples = multipleColumns
    .filter(({ key }) => isRoic || financialMultiples.has(key))
    .map((column) => {
      const measure = measures[column.key];
      return {
        ...column,
        value: formatMeasure(measure, column.kind),
        reason: measure.reason === withoutCap ? capGap : measure.reason,
        peers: peerMedian(medians, row, column),
      };
    });
  const visibleAccounts = accountRows.filter(([, field]) => isRoic || financialAccounts.has(field));

  return (
    <>
      <Panel className="company-sheet" aria-labelledby="company-sheet-name">
        <div className="company-sheet__header">
          <div>
            <h2 id="company-sheet-name">{name}</h2>
            <p>
              {[quote?.ticker, sectorGroup(annual.sector)].filter(Boolean).join(' · ')}{' '}
              {row.notice && (
                <InfoNote label={adjustedDebtLabel} text={row.notice} subject={name} />
              )}
            </p>
          </div>
          <div className="company-sheet__actions">
            <CopyButton
              label="Copiar números"
              done="Números copiados."
              disabled={loadingPrice}
              text={() =>
                sheetText({
                  title,
                  sector: sectorGroup(annual.sector),
                  figures,
                  notices: [
                    ...(row.notice ? [`${adjustedDebtLabel}: ${row.notice}`] : []),
                    ...(context ? [context.note] : []),
                    ...row.alerts.map(({ text }) => text),
                  ],
                  multiples,
                  accounts: visibleAccounts.map(([label, field]) => ({
                    label,
                    recent: quarterly ? accountText(accounts, field) : null,
                    annual: accountText(annual, field),
                  })),
                  recentDate:
                    quarterly && accounts.filing ? formatDate(accounts.filing.referenceDate) : null,
                  quarters: quarterlyResults
                    ? evolutionRows(quarterlyResults, null, 'quarter', restatedYear).map(
                        (entry) => ({
                          label: entry.label,
                          values: measuresFor(company.metric, false).map(({ key, label }) => ({
                            label,
                            ...measureText(entry, key),
                          })),
                        }),
                      )
                    : [],
                  capital: capitalParameters
                    ? {
                        verdict: capitalVerdict(row),
                        figures: capitalFigures(row, capitalParameters),
                      }
                    : null,
                  metric: company.metric,
                  returns: years.map((entry) => {
                    const observation = annualObservation(company, entry);
                    return {
                      year: entry,
                      value: formatRate(annualRate(observation)),
                      reason: observation?.reason ?? null,
                    };
                  }),
                  growth: ranked
                    ? {
                        label: `Crescimento anualizado ${isRoic ? 'do NOPAT' : 'do lucro atribuível'}, ${years[0]} a ${year}`,
                        value: formatRankingValue(ranked, 'growth'),
                        note: rankingGapReason(ranked, 'growth'),
                      }
                    : null,
                  sources: [
                    ...(quarterly && accounts.filing
                      ? [
                          `${accounts.filing.form} de ${formatDate(accounts.filing.referenceDate)} na CVM: ${accounts.filing.filingUrl}`,
                        ]
                      : []),
                    ...(annual.filing ? [`DFP de ${year} na CVM: ${annual.filing.filingUrl}`] : []),
                    ...(quote && !privateHostEnabled ? ['Preço: Yahoo Finance'] : []),
                    `Ficha: ${window.location.href}`,
                  ],
                })
              }
            />
            {actions}
          </div>
        </div>
        {context && <ComparisonNote context={context} />}
        <dl className="ui-measures">
          {figures.map((entry) => (
            <Figure key={entry.label} {...entry} />
          ))}
        </dl>
        {row.alerts.length > 0 && (
          <p className="ui-notice">{row.alerts.map(({ text }) => text).join(' ')}</p>
        )}
      </Panel>

      <div className="company-sheet__columns">
        <Panel aria-labelledby="company-sheet-multiples">
          <h2 id="company-sheet-multiples">Múltiplos</h2>
          <Table aria-label={`Múltiplos de ${name}`} className="company-sheet__table">
            <thead>
              <tr>
                <th scope="col">Múltiplo</th>
                <th scope="col">Empresa</th>
                <th scope="col">Mediana do setor</th>
              </tr>
            </thead>
            <tbody>
              {multiples.map(({ key, label, hint, value, reason, peers }) => (
                <tr key={key}>
                  <th scope="row">
                    {label}
                    <small>{hint}</small>
                  </th>
                  <td>
                    {value}
                    {reason && <small>{reason}</small>}
                  </td>
                  <td>
                    {peers ? (
                      <>
                        {peers.text}
                        <small>
                          {peers.solid ? '' : 'só '}
                          {peers.count} empresas
                        </small>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Panel>

        <Panel aria-labelledby="company-sheet-accounts">
          <h2 id="company-sheet-accounts">Contas</h2>
          <Table aria-label={`Contas de ${name}`} className="company-sheet__table">
            <thead>
              <tr>
                <th scope="col">Conta</th>
                {quarterly && accounts.filing && (
                  <th scope="col">12 meses até {formatDate(accounts.filing.referenceDate)}</th>
                )}
                <th scope="col">{year}</th>
              </tr>
            </thead>
            <tbody>
              {visibleAccounts.map(([label, field]) => (
                <tr key={field}>
                  <th scope="row">
                    {label}
                    {(field === 'equityBrl' || field === 'netDebtBrl') && (
                      <small>Saldo no fim do período</small>
                    )}
                  </th>
                  {quarterly && (
                    <td>
                      <AccountCell accounts={accounts} field={field} />
                    </td>
                  )}
                  <td>
                    <AccountCell accounts={annual} field={field} />
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="company-source-links">
            {quarterly && accounts.filing && (
              <a href={accounts.filing.filingUrl} target="_blank" rel="noreferrer">
                {accounts.filing.form} de {formatDate(accounts.filing.referenceDate)} na CVM
              </a>
            )}
            {annual.filing && (
              <a href={annual.filing.filingUrl} target="_blank" rel="noreferrer">
                DFP de {year} na CVM
              </a>
            )}
          </p>
        </Panel>
      </div>

      {capitalParameters && <CostOfCapital row={row} parameters={capitalParameters} />}

      {quarterlyResults && (
        <CompanyEvolution
          title={title}
          company={quarterlyResults}
          history={history}
          restatedYear={restatedYear}
        />
      )}

      {history && history.years.length > 0 && (
        <>
          {isRoic && <AnnualCash title={title} history={history} restatedYear={restatedYear} />}
          <AnnualDividends title={title} history={history} restatedYear={restatedYear} />
        </>
      )}

      <Panel className="company-sheet__history" aria-labelledby="company-sheet-history">
        <h2 id="company-sheet-history">{company.metric} por exercício</h2>
        <AnnualReturns
          companies={[company]}
          years={years}
          label={`${company.metric} anual de ${name}`}
        />
        <DownloadChartButton
          subject={`${company.metric} por exercício`}
          filename={chartFilename(title, company.metric, `${year}`)}
          image={{
            title,
            subtitle: isRoic
              ? 'ROIC por ano: retorno sobre o capital investido'
              : 'ROE por ano: retorno sobre o patrimônio',
            highlight: latestReturn === null ? '' : `${year}: ${formatRate(latestReturn)}`,
            points: years.map((entry) => {
              const value = annualRate(annualObservation(company, entry));
              return {
                label: `${entry}`,
                value,
                text: value === null ? missing : formatRate(value),
              };
            }),
            notes: [
              `Fonte: CVM, balanços anuais até ${year}.`,
              ...(isRoic ? ['ROIC estimado pelo Moat Analytics, com imposto de 34%.'] : []),
              ...(row.notice ? [`${adjustedDebtLabel} pelas notas do balanço.`] : []),
              ...(context ? [context.note] : []),
            ],
          }}
        />
      </Panel>

      {ranked ? (
        <>
          <GrowthDetail id="company-sheet-growth" row={ranked} />
          <RankingDetail
            id="company-sheet-ranking"
            row={ranked}
            years={years}
            marketTradeDate={marketTradeDate}
          />
        </>
      ) : (
        <p>Esta empresa está fora dos rankings.</p>
      )}
    </>
  );
}
