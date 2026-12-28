import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { capitalLabel } from '../../shared/analytics/capitalMeasures';
import { loadCostOfCapital } from '../../shared/data-client/costOfCapital';
import { ipcaRateUrl, type InflationRate } from '../../shared/data-client/inflationRate';
import { loadSectorComparison } from '../../shared/data-client/sectorComparison';
import { loadSectorLeverage } from '../../shared/data-client/sectorLeverage';
import { loadSectorReinvestment } from '../../shared/data-client/sectorReinvestment';
import { loadSectorRoicComparison } from '../../shared/data-client/sectorRoicComparison';
import { useMarketYields } from '../../shared/data-client/useMarketYields';
import { useInflationRate } from '../../shared/data-client/useInflationRate';
import type { RiskFreeRateState } from '../../shared/data-client/useRiskFreeRate';
import { ExportWorkbookButton } from '../../shared/export/ExportWorkbookButton';
import { companySheetPath } from '../../shared/navigation/companySheet';
import { valuationCompanyParam, valuationDiscountParam } from '../../shared/navigation/valuation';
import { CompanySearchField } from '../../shared/search/CompanySearchField';
import { matchCompanies } from '../../shared/search/companySearch';
import { Button, Panel, Select, Table } from '../../shared/ui';
import { RiskFreeRatePanel } from '../../shared/ui/RiskFreeRatePanel';
import { annualComparisonContext, combineSnapshots } from '../company/companyQualityData';
import { CurrencyValue } from '../company/CurrencyValue';
import {
  formatCompactCurrency,
  formatCurrency,
  formatDate,
} from '../company/financialPresentation';
import {
  buildValuationBase,
  evaluateAutomaticValuation,
  type AutomaticValuationBase,
  type ValuationData,
} from './automaticValuation';
import { buildAutomaticValuationReport } from './automaticValuationReport';
import {
  baseFlowLabel,
  dcfAccounts,
  discountText,
  valuationMeasures,
  valuationNotes,
  type ReadyValuation,
  type ValuationMeasure,
} from './automaticValuationSummary';
import {
  capitalDiscount,
  cdiDiscount,
  type Discount,
  type DiscountChoice,
  type DiscountState,
} from './discount';
import { ImpliedGrowth } from './ImpliedGrowth';
import { buildGrowthRows } from './impliedGrowth';

const month = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const percent = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function useValuationData() {
  const [data, setData] = useState<ValuationData | null | undefined>();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function load() {
      try {
        const [roe, roic, leverage, reinvestment, costs] = await Promise.all([
          loadSectorComparison(signal),
          loadSectorRoicComparison(signal),
          loadSectorLeverage(signal).catch(() => null),
          loadSectorReinvestment(signal).catch(() => null),
          loadCostOfCapital(signal).catch(() => null),
        ]);
        if (!signal.aborted)
          setData({ comparison: combineSnapshots(roe, roic), leverage, reinvestment, costs });
      } catch {
        if (!signal.aborted) setData(null);
      }
    }

    void load();
    return () => controller.abort();
  }, []);

  return data;
}

function Measures({ values }: { values: ValuationMeasure[] }) {
  return (
    <dl className="ui-measures">
      {values.map(({ label, value, format }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            {value === null ? (
              'Indisponível'
            ) : format === 'percent' ? (
              percent.format(value)
            ) : (
              <CurrencyValue value={value} />
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Valor que a mesma companhia teria com a outra taxa. */
function otherDiscountText(base: AutomaticValuationBase, ipca: number, other: DiscountState) {
  if (other.value === null) return `Com o ${lowerName(other.name)}: ${other.reason}`;
  const result = evaluateAutomaticValuation(base, ipca, other.value, other.name);
  const rate = `Com o ${lowerName(other.name)} de ${percent.format(other.value)}`;
  if (result.status === 'unavailable') return `${rate}: ${result.reason}`;
  return result.equityValue === null
    ? null
    : `${rate}, o valor estimado do patrimônio seria ${formatCompactCurrency(result.equityValue)}.`;
}

const lowerName = (name: string) => name.replace('Custo', 'custo');

function AutomaticResults({
  company,
  base,
  result,
  ipca,
  discount,
  other,
}: {
  company: string;
  base: AutomaticValuationBase;
  result: ReadyValuation;
  ipca: InflationRate;
  discount: Discount;
  other: DiscountState;
}) {
  const isDcf = base.model === 'dcf';
  const { alerts, notes } = valuationNotes(base, result, discount);
  const otherText = otherDiscountText(base, ipca.value, other);

  return (
    <>
      <p>
        <strong>
          {discount.name}: {percent.format(discount.value)} a.a.
        </strong>{' '}
        {discountText(discount)}{' '}
        {discount.kind === 'wacc' && (
          <Link to={companySheetPath(company)}>Ver a conta do custo do capital</Link>
        )}
      </p>
      {otherText && <p>{otherText}</p>}
      <Measures values={valuationMeasures(base, result)} />
      {result.terminalReason && <p role="status">{result.terminalReason}</p>}
      {isDcf && base.netDebtBrl === null && (
        <p role="status">Dívida líquida indisponível para estimar o patrimônio.</p>
      )}
      {alerts.map((text) => (
        <p key={text} className="ui-notice">
          {text}
        </p>
      ))}
      {notes.map((text) => (
        <p key={text}>{text}</p>
      ))}
      <p>
        <a href={base.filingUrl} target="_blank" rel="noreferrer">
          DFP na CVM
        </a>
        {' · '}
        <time dateTime={base.referenceDate}>{formatDate(base.referenceDate)}</time>
      </p>
      {isDcf && base.depreciationReview && (
        <p>
          <a href={base.depreciationReview.documentUrl} target="_blank" rel="noreferrer">
            D&A nas demonstrações auditadas · p. {base.depreciationReview.page}
          </a>
        </p>
      )}
      {isDcf && base.capexReview && (
        <p>
          <a href={base.capexReview.documentUrl} target="_blank" rel="noreferrer">
            CAPEX nas demonstrações auditadas · p. {base.capexReview.page}
          </a>
        </p>
      )}
      <details className="valuation-details">
        <summary>Ver projeções anuais</summary>
        <div className="valuation-inputs">
          {isDcf && <Measures values={dcfAccounts(base)} />}
          <div
            className="valuation-table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Projeções anuais"
          >
            <Table aria-label="Fluxos da projeção automática">
              <thead>
                <tr>
                  <th scope="col">Ano</th>
                  <th scope="col">{baseFlowLabel(base)}</th>
                  <th scope="col">Valor presente</th>
                </tr>
              </thead>
              <tbody>
                {result.years.map(({ year, flow, presentValue }) => (
                  <tr key={year}>
                    <th scope="row">{year}</th>
                    <td>{formatCurrency(flow)}</td>
                    <td>{formatCurrency(presentValue)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        </div>
      </details>
      <div className="valuation-actions">
        <ExportWorkbookButton
          label="Exportar estimativa em Excel"
          filename={`moat-valuation-automatico-${base.model}${discount.kind === 'wacc' ? '-wacc' : ''}.xlsx`}
          build={() => buildAutomaticValuationReport(company, base, result, ipca, discount)}
        />
      </div>
    </>
  );
}

export function AutomaticValuation({
  cdi,
  reloadCdi,
}: {
  cdi: RiskFreeRateState;
  reloadCdi: () => void;
}) {
  const { state: ipca, reload: reloadIpca } = useInflationRate();
  const data = useValuationData();
  const { batch: market, status: marketStatus } = useMarketYields();
  const cdiValue = cdi.status === 'ready' ? cdi.rate.value : null;
  const growth = useMemo(
    () => (data ? buildGrowthRows(data, market, cdiValue) : null),
    [data, market, cdiValue],
  );
  const [query, setQuery] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const name = searchParams.get(valuationCompanyParam);
  const companies = data?.comparison.companies;
  const company = companies?.find((entry) => entry.name === name);
  const names = companies?.map((entry) => entry.name) ?? [];
  const found = matchCompanies(names, query);
  const matches = companies?.filter((entry) => entry === company || found.has(entry.name));
  const year = data?.comparison.roic.years.at(-1);
  const source = company && year && data ? buildValuationBase(company, year, data) : null;
  const choice: DiscountChoice =
    searchParams.get(valuationDiscountParam) === 'wacc' ? 'wacc' : 'cdi';
  const capitalName = capitalLabel(company?.metric ?? 'ROIC');
  const discounts = company &&
    data && {
      cdi: cdiDiscount(cdi.status === 'ready' ? cdi.rate : null),
      wacc: capitalDiscount(company, data.costs, data.comparison.roic.asOf),
    };
  const discount = discounts?.[choice];
  const context = company && year ? annualComparisonContext(company, year) : null;
  const result =
    source?.status === 'ready' && ipca.status === 'ready' && discount?.value != null && !context
      ? evaluateAutomaticValuation(source.base, ipca.rate.value, discount.value, discount.name)
      : null;

  function selectCompany(value: string) {
    const params = new URLSearchParams(searchParams);
    if (value) params.set(valuationCompanyParam, value);
    else params.delete(valuationCompanyParam);
    setSearchParams(params, { replace: true });
  }

  function selectDiscount(value: string) {
    const params = new URLSearchParams(searchParams);
    if (value === 'wacc') params.set(valuationDiscountParam, value);
    else params.delete(valuationDiscountParam);
    setSearchParams(params, { replace: true });
  }

  return (
    <>
      <div className="valuation-premises-grid valuation-rates">
        <Panel className="company-panel" aria-labelledby="valuation-ipca">
          <div>
            <h2 id="valuation-ipca">IPCA de 12 meses</h2>
            <p>Correção anual dos fluxos projetados.</p>
          </div>
          {ipca.status === 'ready' ? (
            <p>
              <strong>{percent.format(ipca.rate.value)} a.a.</strong>
              {' · '}
              <time dateTime={ipca.rate.provenance.referenceDate.slice(0, 7)}>
                {month.format(new Date(ipca.rate.provenance.referenceDate))}
              </time>
            </p>
          ) : ipca.status === 'loading' ? (
            <p role="status">Consultando o IPCA no Banco Central…</p>
          ) : (
            <div className="valuation-actions">
              <p role="status">IPCA indisponível no Banco Central.</p>
              <Button onClick={reloadIpca}>Atualizar IPCA</Button>
            </div>
          )}
          <p>
            <a href={ipcaRateUrl} target="_blank" rel="noreferrer">
              Banco Central do Brasil · SGS 13522
            </a>
          </p>
        </Panel>
        <RiskFreeRatePanel state={cdi} reload={reloadCdi} />
      </div>
      <Panel className="valuation-panel" aria-labelledby="valuation-automatic">
        <h2 id="valuation-automatic">Valuation automático</h2>
        <p>
          Estimativa simplificada com dez anos de projeção. O IPCA corrige os fluxos e a
          perpetuidade. O desconto usa o CDI, igual para todas, ou o custo do capital de cada
          companhia.
        </p>
        {data === undefined && <p role="status">Carregando as companhias e os balanços da CVM…</p>}
        {data === null && <p role="status">Comparativos anuais da CVM indisponíveis.</p>}
        {data && name && !company && (
          <p role="status">A companhia do link está fora da seleção atual.</p>
        )}
        {matches && (
          <div className="valuation-premises-grid">
            <CompanySearchField
              id="valuation-search"
              label="Buscar companhia"
              names={names}
              value={query}
              onChange={(text) => {
                setQuery(text);
                if (name) selectCompany('');
              }}
              onSelect={(selected) => {
                setQuery('');
                selectCompany(selected);
              }}
            />
            <Select
              id="valuation-automatic-company"
              label="Companhia"
              value={company?.name ?? ''}
              disabled={matches.length === 0}
              onChange={(event) => selectCompany(event.currentTarget.value)}
            >
              <option value="">
                {matches.length === 0 ? 'Nenhuma companhia encontrada' : 'Selecione uma companhia'}
              </option>
              {matches.map((entry) => (
                <option key={entry.name} value={entry.name}>
                  {entry.name}
                </option>
              ))}
            </Select>
            <Select
              id="valuation-automatic-discount"
              label="Taxa de desconto"
              value={choice}
              onChange={(event) => selectDiscount(event.currentTarget.value)}
            >
              <option value="cdi">CDI</option>
              <option value="wacc">{capitalName}</option>
            </Select>
          </div>
        )}
        {company && (
          <h3>
            {company.name} · {company.metric === 'ROIC' ? 'DCF' : 'DDM'}
          </h3>
        )}
        {context ? (
          <p role="status">
            Estimativa indisponível para o perímetro atual da companhia. {context.note}{' '}
            <a href={context.sourceUrl} target="_blank" rel="noreferrer">
              Documento da CVM
            </a>
          </p>
        ) : (
          <>
            {source?.status === 'unavailable' && <p role="status">{source.reason}</p>}
            {source?.status === 'ready' && !result && (
              <p role="status">
                {ipca.status !== 'ready'
                  ? 'O cálculo aguarda o IPCA do Banco Central.'
                  : discount?.value === null && discount.reason}
              </p>
            )}
            {result?.status === 'unavailable' && <p role="status">{result.reason}</p>}
            {company &&
              source?.status === 'ready' &&
              result?.status === 'ready' &&
              ipca.status === 'ready' &&
              discounts &&
              discount?.value != null && (
                <AutomaticResults
                  company={company.name}
                  base={source.base}
                  result={result}
                  ipca={ipca.rate}
                  discount={discount}
                  other={discounts[choice === 'cdi' ? 'wacc' : 'cdi']}
                />
              )}
          </>
        )}
      </Panel>
      {growth && data && (
        <ImpliedGrowth
          {...growth}
          selected={company?.name ?? null}
          tradeDate={market?.selectionAsOf === data.comparison.roic.asOf ? market.tradeDate : null}
          ipca={ipca.status === 'ready' ? ipca.rate.value : null}
          loading={marketStatus === 'loading'}
        />
      )}
    </>
  );
}
