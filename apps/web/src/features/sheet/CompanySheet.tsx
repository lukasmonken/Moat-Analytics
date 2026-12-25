import type { ReactNode } from 'react';
import { adjustedDebtLabel } from '../../shared/analytics/debtNotes';
import { withoutCap } from '../../shared/analytics/multiples';
import { sectorGroup, type SectorSummary } from '../../shared/analytics/sectorMedians';
import { InfoNote, Panel, Table } from '../../shared/ui';
import { AnnualReturns, ComparisonNote } from '../company/AnnualReturns';
import { annualComparisonContext, type Company } from '../company/companyQualityData';
import { formatCompactCurrency, formatCurrency } from '../company/financialPresentation';
import {
  formatMeasure,
  multipleColumns,
  peerMedian,
  type MultiplesRow,
} from '../multiples/multiplesRows';
import { GrowthDetail } from '../ranking/GrowthDetail';
import { RankingDetail } from '../ranking/RankingDetail';
import {
  orderFundamentalRanks,
  rankPositions,
  type buildFundamentalRanks,
  type FundamentalFactor,
  type FundamentalRow,
} from '../ranking/fundamentalRanks';
import { accountsNote, formatRankingValue, rankingGapReason } from '../ranking/rankingPresentation';
import { formatDate } from '../screener/presentation';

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
const financialMultiples = new Set<string>(['priceEarnings', 'priceBook', 'dividendYield']);

/** Posição entre as empresas do mesmo grupo que têm o valor. */
function position(rows: FundamentalRow[], row: FundamentalRow, factor: FundamentalFactor) {
  const value = row[factor];
  if (value === null) return null;
  const group = orderFundamentalRanks(
    rows.filter((entry) => entry.metric === row.metric && entry[factor] !== null),
    factor,
  );
  return { place: rankPositions(group, factor).get(value), total: group.length };
}

function Figure({ label, value, note }: { label: string; value: string; note: ReactNode }) {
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

function AccountCell({
  accounts,
  field,
}: {
  accounts: MultiplesRow['accounts' | 'company'];
  field: (typeof accountRows)[number][1];
}) {
  const value = accounts[field];
  const reason = accounts.gaps[field];
  if (value !== null) return formatCompactCurrency(value);
  return (
    <>
      {reason ? 'Indisponível' : 'Não se aplica'}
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
  const place = ranked && position(ranks.rows, ranked, scoreKey);
  const quarterly = accounts.filing?.form === 'ITR';
  const withoutPrice = loadingPrice ? 'Carregando o preço…' : 'Sem preço do último pregão.';
  const capGap = marketGap ?? withoutPrice;

  const figure = (factor: FundamentalFactor, label: string) =>
    ranked && year !== undefined ? (
      <Figure
        label={label}
        value={formatRankingValue(ranked, factor)}
        note={accountsNote(ranked, factor, years) ?? rankingGapReason(ranked, factor)}
      />
    ) : null;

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
          {actions}
        </div>
        {context && <ComparisonNote context={context} />}
        <dl className="ui-measures">
          <Figure
            label="Preço da ação"
            value={quote ? formatCurrency(quote.closePriceBrl) : 'Indisponível'}
            note={quote && tradeDate ? `Pregão de ${formatDate(tradeDate)}` : withoutPrice}
          />
          <Figure
            label="Valor de mercado"
            value={marketCap === null ? 'Indisponível' : formatCompactCurrency(marketCap)}
            note={marketCap === null ? capGap : null}
          />
          {figure('profitability', company.metric)}
          {isRoic && figure('leverage', 'Dívida líquida/EBITDA')}
          {ranked && (
            <Figure
              label={scoreKey === 'score' ? 'Posição no ranking' : 'Posição na pontuação contábil'}
              value={place ? `${place.place}ª` : 'Sem nota'}
              note={
                place
                  ? `de ${place.total} ${isRoic ? 'empresas' : 'bancos e seguradoras'} com nota`
                  : rankingGapReason(ranked, scoreKey)
              }
            />
          )}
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
              {multipleColumns
                .filter(({ key }) => isRoic || financialMultiples.has(key))
                .map((column) => {
                  const measure = measures[column.key];
                  const peers = peerMedian(medians, row, column);
                  return (
                    <tr key={column.key}>
                      <th scope="row">
                        {column.label}
                        <small>{column.hint}</small>
                      </th>
                      <td>
                        {formatMeasure(measure, column.kind)}
                        {measure.reason && (
                          <small>{measure.reason === withoutCap ? capGap : measure.reason}</small>
                        )}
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
                  );
                })}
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
              {accountRows
                .filter(([, field]) => isRoic || financialAccounts.has(field))
                .map(([label, field]) => (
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
                ITR de {formatDate(accounts.filing.referenceDate)} na CVM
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

      <Panel className="company-sheet__history" aria-labelledby="company-sheet-history">
        <h2 id="company-sheet-history">{company.metric} por exercício</h2>
        <AnnualReturns
          companies={[company]}
          years={years}
          label={`${company.metric} anual de ${name}`}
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
