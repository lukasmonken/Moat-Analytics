import type {
  SectorComparisonObservation,
  SectorMarginCompany,
  SectorRoicObservation,
} from '@moat/data-contracts';
import { useEffect, useRef } from 'react';
import { companySheetPath } from '../../shared/navigation/companySheet';
import { companyValuationPath } from '../../shared/navigation/valuation';
import { ButtonLink, Table } from '../../shared/ui';
import {
  annualComparisonContext,
  annualObservation,
  comparisonSector,
  type Company,
} from './companyQualityData';
import { formatCurrency, formatDate } from './financialPresentation';
import { AnnualReturns, ComparisonNote } from './AnnualReturns';
import { formatRate } from './QualityHistory';
import { resultParts, type RecentAccounts } from './recentAccounts';

function RoeCalculation({
  inputs,
}: {
  inputs: NonNullable<SectorComparisonObservation['inputs']>;
}) {
  const incomeSource = inputs.auditedStatementPage
    ? `${inputs.incomeStatement}, p. ${inputs.auditedStatementPage}`
    : `${inputs.incomeStatement} ${inputs.incomeCode}`;
  return (
    <dl className="company-metadata">
      <div>
        <dt>Lucro líquido da controladora</dt>
        <dd>
          {formatCurrency(inputs.netIncomeBrl)} · {incomeSource}
        </dd>
      </div>
      <div>
        <dt>Patrimônio médio da controladora</dt>
        <dd>{formatCurrency((inputs.openingEquityBrl + inputs.closingEquityBrl) / 2)}</dd>
      </div>
      <div>
        <dt>Patrimônio na abertura</dt>
        <dd>
          {formatCurrency(inputs.openingEquityBrl)}
          {inputs.openingEquityDate && (
            <>
              {' · '}
              <time dateTime={inputs.openingEquityDate}>
                {formatDate(inputs.openingEquityDate)}
              </time>
            </>
          )}
        </dd>
      </div>
      <div>
        <dt>Patrimônio no fechamento</dt>
        <dd>{formatCurrency(inputs.closingEquityBrl)}</dd>
      </div>
    </dl>
  );
}

const balancePeriods = [
  ['opening', 'na abertura'],
  ['closing', 'no fechamento'],
] as const;

function ZeroDebtNote({
  accounts,
}: Pick<NonNullable<SectorRoicObservation['inputs']>, 'accounts'>) {
  const zeroed = balancePeriods.filter(
    ([period]) =>
      accounts
        .filter(({ key }) => key.startsWith(period) && key.endsWith('Borrowings'))
        .reduce((sum, { amountBrl }) => sum + amountBrl, 0) === 0,
  );
  if (zeroed.length === 0) return null;
  const scope = zeroed.length === balancePeriods.length ? '' : ` ${zeroed[0]?.[1]}`;
  return (
    <p>
      <strong>Dívida zero nas contas de empréstimos da DFP{scope}.</strong> A companhia pode ter
      dívida registrada em outras contas.
    </p>
  );
}

const balanceLabels = [
  ['Patrimônio líquido', /Equity$/],
  ['Empréstimos e financiamentos', /Borrowings$/],
  ['Caixa e equivalentes', /Cash$/],
] as const;

function RoicCalculation({
  inputs,
  taxRate,
}: {
  inputs: NonNullable<SectorRoicObservation['inputs']>;
  taxRate: number;
}) {
  const balance = (period: 'opening' | 'closing', pattern: RegExp) =>
    formatCurrency(
      inputs.accounts
        .filter(({ key }) => key.startsWith(period) && pattern.test(key))
        .reduce((sum, account) => sum + account.amountBrl, 0),
    );
  return (
    <>
      <p>
        Capital investido = patrimônio líquido + empréstimos e financiamentos − caixa e
        equivalentes.
      </p>
      <ZeroDebtNote accounts={inputs.accounts} />
      <dl className="company-metadata">
        <div>
          <dt>EBIT</dt>
          <dd>{formatCurrency(inputs.ebitBrl)}</dd>
        </div>
        <div>
          <dt>Alíquota padronizada</dt>
          <dd>{formatRate(taxRate)}</dd>
        </div>
        <div>
          <dt>NOPAT estimado</dt>
          <dd>{formatCurrency(inputs.nopatBrl)}</dd>
        </div>
        <div>
          <dt>Capital investido médio</dt>
          <dd>{formatCurrency((inputs.openingCapitalBrl + inputs.closingCapitalBrl) / 2)}</dd>
        </div>
      </dl>
      <div className="company-table-scroll" role="region" aria-label="Saldos do ROIC" tabIndex={0}>
        <Table className="company-history-table" aria-label="Contas do capital investido">
          <thead>
            <tr>
              <th scope="col">Conta</th>
              <th scope="col">Abertura</th>
              <th scope="col">Fechamento</th>
            </tr>
          </thead>
          <tbody>
            {balanceLabels.map(([label, pattern]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{balance('opening', pattern)}</td>
                <td>{balance('closing', pattern)}</td>
              </tr>
            ))}
            <tr>
              <th scope="row">Capital investido</th>
              <td>{formatCurrency(inputs.openingCapitalBrl)}</td>
              <td>{formatCurrency(inputs.closingCapitalBrl)}</td>
            </tr>
          </tbody>
        </Table>
      </div>
    </>
  );
}

function RecentCalculation({ recent, taxRate }: { recent: RecentAccounts; taxRate: number }) {
  const { accounts, factors } = recent;
  const { capital, filing } = accounts;
  const isRoic = accounts.metric === 'ROIC';
  const { label, total, parts } = resultParts(recent);
  const base = isRoic ? 'Capital investido' : 'Patrimônio da controladora';
  const amounts: [string, number][] = [];
  if (total !== null) {
    amounts.push([`${label} de 12 meses`, total]);
    for (const part of parts) amounts.push([part.label, part.amount]);
    if (isRoic) amounts.push(['NOPAT estimado', total * (1 - taxRate)]);
  }
  if (capital)
    amounts.push(
      [`${base} em ${formatDate(capital.openingDate)}`, capital.openingBrl],
      [`${base} em ${formatDate(filing.referenceDate)}`, capital.closingBrl],
      [`${base} médio`, (capital.openingBrl + capital.closingBrl) / 2],
    );
  return (
    <>
      <p>
        <strong>
          {accounts.metric} de 12 meses: {formatRate(factors.profitability.value)}
        </strong>
        {factors.profitability.gap && ` · ${factors.profitability.gap.reason}`}
      </p>
      {isRoic && (
        <p>
          Capital investido = patrimônio líquido + empréstimos e financiamentos − caixa e
          equivalentes. Alíquota padronizada de {formatRate(taxRate)}.
        </p>
      )}
      <dl className="company-metadata">
        {amounts.map(([name, amount]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{formatCurrency(amount)}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

export interface CompanyIndicator {
  label: string;
  value: string;
  reason: string | null;
  notice?: string | null;
}

export const calculationId = 'company-quality-calculation';
const calculationHeadingId = 'company-quality-calculation-heading';

export function CompanyCalculation({
  company,
  year,
  recent,
  years,
  taxRate,
  margins,
  indicators,
}: {
  company: Company;
  years: number[];
  indicators: CompanyIndicator[];
  margins?: SectorMarginCompany | undefined;
  year: number;
  /** Contas de 12 meses, quando são elas que a página mostra. */
  recent?: RecentAccounts | undefined;
  taxRate: number;
}) {
  const focus = useRef<HTMLElement>(null);
  const observation = annualObservation(company, year);
  const filing = observation?.filing;
  const context = annualComparisonContext(company, year);
  useEffect(() => {
    focus.current?.focus();
  }, [company.name]);

  return (
    <section
      className="sector-comparison-audit"
      id={calculationId}
      aria-labelledby={calculationHeadingId}
      tabIndex={-1}
      ref={focus}
    >
      <h3 id={calculationHeadingId}>
        {company.name} ·{' '}
        {recent ? `12 meses até ${formatDate(recent.accounts.filing.referenceDate)}` : year}
      </h3>
      <div>
        <ButtonLink to={companySheetPath(company.name)} variant="quiet">
          Abrir ficha
        </ButtonLink>
        <ButtonLink to={companyValuationPath(company.name)} variant="quiet">
          Abrir Valuation
        </ButtonLink>
      </div>
      {comparisonSector(company) !== company.sector && (
        <p>Setor cadastral na CVM · {company.sector}</p>
      )}
      {context && <ComparisonNote context={context} />}
      {recent && <RecentCalculation recent={recent} taxRate={taxRate} />}
      {!recent && observation?.reason && <p>{observation.reason}</p>}
      {!recent && !observation && <p>Demonstrativo indisponível para este exercício.</p>}
      {!recent &&
        observation?.inputs &&
        ('roe' in observation ? (
          <RoeCalculation inputs={observation.inputs} />
        ) : (
          <RoicCalculation inputs={observation.inputs} taxRate={taxRate} />
        ))}
      <section aria-label="Histórico anual">
        <h4>
          {company.metric} nos últimos {years.length} exercícios
        </h4>
        <AnnualReturns
          companies={[company]}
          years={years}
          label={`${company.metric} anual de ${company.name}`}
        />
      </section>
      {indicators.length > 0 && (
        <section aria-label={recent ? 'Outros indicadores' : `Outros indicadores de ${year}`}>
          <h4>Outros indicadores{!recent && ` de ${year}`}</h4>
          <dl className="company-metadata">
            {indicators.map(({ label, value, reason, notice }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  {value}
                  {reason && reason !== observation?.reason && (
                    <small className="company-reason">{reason}</small>
                  )}
                  {notice && <small className="company-reason">{notice}</small>}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {margins && (
        <section aria-label={`Margens de ${year}`}>
          <h4>Margens de {year}</h4>
          {margins.reason ? (
            <p>{margins.reason}</p>
          ) : (
            <dl className="company-metadata">
              <div>
                <dt>Margem bruta</dt>
                <dd>{formatRate(margins.grossMargin)}</dd>
              </div>
              <div>
                <dt>Margem operacional</dt>
                <dd>{formatRate(margins.operatingMargin)}</dd>
              </div>
              <div>
                <dt>Margem líquida</dt>
                <dd>{formatRate(margins.netMargin)}</dd>
              </div>
            </dl>
          )}
        </section>
      )}
      {recent && (
        <p className="company-source-links">
          <a href={recent.accounts.filing.filingUrl} target="_blank" rel="noreferrer">
            Formulário {recent.accounts.filing.form} na CVM
          </a>
          <span>
            Data-base{' '}
            <time dateTime={recent.accounts.filing.referenceDate}>
              {formatDate(recent.accounts.filing.referenceDate)}
            </time>
            {' · '}Recebimento{' '}
            <time dateTime={recent.accounts.filing.receivedAt}>
              {formatDate(recent.accounts.filing.receivedAt)}
            </time>
            {' · '}Versão {recent.accounts.filing.version}
          </span>
          {recent.accounts.capital &&
            recent.accounts.capital.openingFilingUrl !== recent.accounts.filing.filingUrl && (
              <a href={recent.accounts.capital.openingFilingUrl} target="_blank" rel="noreferrer">
                Balanço de {formatDate(recent.accounts.capital.openingDate)}
              </a>
            )}
        </p>
      )}
      {filing && (
        <p className="company-source-links">
          <a href={filing.filingUrl} target="_blank" rel="noreferrer">
            Formulário DFP na CVM
          </a>
          <span>
            Data-base{' '}
            <time dateTime={filing.referenceDate}>{formatDate(filing.referenceDate)}</time>
            {' · '}Recebimento{' '}
            <time dateTime={filing.receivedAt}>{formatDate(filing.receivedAt)}</time>
            {' · '}Versão {filing.version}
            {filing.basis === 'individual' && ' · Demonstração individual'}
          </span>
          {filing.supportingDocumentUrl && (
            <a href={filing.supportingDocumentUrl} target="_blank" rel="noreferrer">
              Demonstrações de apoio
            </a>
          )}
        </p>
      )}
    </section>
  );
}
