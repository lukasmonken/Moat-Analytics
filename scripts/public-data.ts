import { readFile } from 'node:fs/promises';
import type { Plugin } from 'vite';
import { parseMarketYieldsSnapshot } from '../packages/data-contracts/src/market-yields.ts';
import {
  parseCostOfCapital,
  type CostOfCapitalSnapshot,
} from '../packages/data-contracts/src/cost-of-capital.ts';
import { parseSectorMargins } from '../packages/data-contracts/src/sector-margins.ts';
import { parseSectorMultiples } from '../packages/data-contracts/src/sector-multiples.ts';
import { parseCompanyHistory } from '../packages/data-contracts/src/company-history.ts';
import { parseLatestResults } from '../packages/data-contracts/src/latest-results.ts';
import { parseQuarterlyResults } from '../packages/data-contracts/src/quarterly-results.ts';
import {
  parseTrailingAccounts,
  type TrailingCompany,
} from '../packages/data-contracts/src/trailing-accounts.ts';
import { currentMeasures } from '../apps/web/src/features/multiples/currentMeasures.ts';
import { capitalMeasures } from '../apps/web/src/shared/analytics/capitalMeasures.ts';
import { debtNotice } from '../apps/web/src/shared/analytics/debtNotes.ts';
import {
  accountingMeasures,
  financialGap,
  outstandingShares,
  priceMultiples,
} from '../apps/web/src/shared/analytics/multiples.ts';
import { latestRows } from '../apps/web/src/shared/analytics/latestRows.ts';
import {
  appliesTo,
  evolutionRows,
  type EvolutionMeasure,
  type EvolutionRow,
} from '../apps/web/src/shared/analytics/evolutionRows.ts';
import { aiFiles } from './ai-data.ts';
import {
  minimumPeers,
  multipleKeys,
  sectorGroup,
  sectorMedians,
  solidPeers,
} from '../apps/web/src/shared/analytics/sectorMedians.ts';

const read = async (name: string): Promise<unknown> =>
  JSON.parse(await readFile(new URL(`../data/public/${name}.json`, import.meta.url), 'utf8'));

const fields = {
  empresa: 'Nome oficial na CVM',
  grupo: 'ROIC (empresas) ou ROE (bancos e seguradoras)',
  setor: 'Setor cadastral na CVM',
  data_base: 'Data do balanço',
  receita_liquida: 'Receita líquida do ano, em reais',
  ebit: 'Resultado antes do resultado financeiro e dos tributos, em reais',
  ebitda: 'EBIT mais depreciação e amortização, em reais',
  lucro_controladores: 'Lucro do ano atribuído aos sócios da controladora, em reais',
  patrimonio_controladores: 'Patrimônio líquido sem os não controladores, em reais',
  divida_liquida: 'Empréstimos e financiamentos menos caixa e equivalentes, em reais',
  dividendos_jcp_pagos: 'Dividendos e JCP pagos no ano pela controladora, em reais',
  acoes_ordinarias: 'Ações ordinárias em circulação, sem tesouraria',
  acoes_preferenciais: 'Ações preferenciais em circulação, sem tesouraria',
  acoes_em_circulacao: 'Total de ações em circulação na data do balanço',
  lucro_por_acao: 'Lucro dos controladores dividido pelas ações em circulação, em reais',
  patrimonio_por_acao: 'Patrimônio dos controladores dividido pelas ações em circulação, em reais',
  roic: 'ROIC estimado, em fração (0,15 = 15%)',
  roe: 'ROE de bancos e seguradoras, em fração',
  margem_bruta: 'Resultado bruto dividido pela receita, em fração',
  margem_ebit: 'EBIT dividido pela receita, em fração',
  margem_liquida: 'Lucro consolidado dividido pela receita, em fração',
  divida_liquida_ebitda: 'Dívida líquida dividida pelo EBITDA',
  aviso: 'Ressalva sobre as contas da empresa',
  documento_cvm: 'Endereço da DFP usada',
  lacunas: 'Motivo de cada campo ausente',
} as const;

type Row = Record<Exclude<keyof typeof fields, 'lacunas'>, string | number | null> & {
  lacunas: Record<string, string>;
};

const gapNames = {
  revenueBrl: 'receita_liquida',
  ebitBrl: 'ebit',
  ebitdaBrl: 'ebitda',
  netIncomeBrl: 'lucro_controladores',
  equityBrl: 'patrimonio_controladores',
  netDebtBrl: 'divida_liquida',
  dividendsJcpBrl: 'dividendos_jcp_pagos',
  shares: 'acoes_em_circulacao',
} as const;

/** Uma linha por empresa, só com dados da CVM. Preço e múltiplos de preço ficam de fora. */
export function companyDataset(multiplesInput: unknown, marginsInput: unknown) {
  const { manifest, companies } = parseSectorMultiples(multiplesInput);
  const margins = parseSectorMargins(marginsInput);
  if (margins.manifest.year !== manifest.year || margins.manifest.asOf !== manifest.asOf)
    throw new Error('Os lotes de margens e múltiplos têm bases diferentes.');
  const marginsByName = new Map(margins.companies.map((company) => [company.name, company]));
  const referenceDate = `${manifest.year}-12-31`;
  return {
    titulo: 'Moat Analytics: indicadores contábeis por empresa',
    exercicio: manifest.year,
    data_base: referenceDate,
    selecao_em: manifest.asOf,
    gerado_em: manifest.generatedAt,
    fonte: { nome: manifest.source.name, endereco: manifest.source.datasetUrl },
    licenca: { nome: manifest.source.license, endereco: manifest.source.licenseUrl },
    atribuicao:
      'Contém dados da Comissão de Valores Mobiliários (CVM), sob a licença ODbL 1.0. Indicadores calculados pelo Moat Analytics.',
    observacao:
      'Campo vazio é dado ausente, com o motivo em lacunas. Preços e múltiplos ficam em dados/multiplos.json.',
    campos: fields,
    empresas: companies.map((company): Row => {
      const { gaps, shares, metric, returnRate } = company;
      const measures = accountingMeasures(company);
      const margin = marginsByName.get(company.name);
      const lacunas: Record<string, string> = {};
      for (const [field, reason] of Object.entries(gaps)) {
        const name =
          field === 'returnRate' ? metric.toLowerCase() : gapNames[field as keyof typeof gapNames];
        lacunas[name] = reason;
      }
      return {
        empresa: company.name,
        grupo: metric,
        setor: company.sector,
        data_base: company.filing?.referenceDate ?? null,
        receita_liquida: company.revenueBrl,
        ebit: company.ebitBrl,
        ebitda: company.ebitdaBrl,
        lucro_controladores: company.netIncomeBrl,
        patrimonio_controladores: company.equityBrl,
        divida_liquida: company.netDebtBrl,
        dividendos_jcp_pagos: company.dividendsJcpBrl,
        acoes_ordinarias: shares?.common ?? null,
        acoes_preferenciais: shares?.preferred ?? null,
        acoes_em_circulacao: outstandingShares(company),
        lucro_por_acao: measures.earningsPerShare.value,
        patrimonio_por_acao: measures.bookPerShare.value,
        roic: metric === 'ROIC' ? returnRate : null,
        roe: metric === 'ROE' ? returnRate : null,
        margem_bruta: margin?.grossMargin ?? null,
        margem_ebit: measures.operatingMargin.value,
        margem_liquida: margin?.netMargin ?? null,
        divida_liquida_ebitda: measures.leverage.value,
        aviso: debtNotice(company.name),
        documento_cvm: company.filing?.filingUrl ?? null,
        lacunas,
      };
    }),
  };
}

const priceFields = {
  empresa: 'Nome oficial na CVM',
  codigo: 'Código da ação ou unit mais negociada na B3',
  preco: 'Preço de fechamento do código, em reais',
  valor_de_mercado: 'Preço vezes ações do último balanço, por classe, em reais',
  p_l: 'Valor de mercado dividido pelo lucro dos controladores',
  p_vp: 'Valor de mercado dividido pelo patrimônio dos controladores',
  p_receita: 'Valor de mercado dividido pela receita líquida',
  ev_ebitda: 'Valor da firma dividido pelo EBITDA',
  ev_ebit: 'Valor da firma dividido pelo EBIT',
  ev_receita: 'Valor da firma dividido pela receita líquida',
  dividend_yield: 'Dividendos e JCP pagos em 12 meses sobre o valor de mercado, em fração',
  contas_de: 'Início dos 12 meses somados nas contas',
  contas_ate: 'Fim dos 12 meses e data do patrimônio e da dívida',
  receita_12m: 'Receita líquida de 12 meses, em reais',
  ebit_12m: 'EBIT de 12 meses, em reais',
  ebitda_12m: 'EBITDA de 12 meses, em reais',
  lucro_12m: 'Lucro dos controladores em 12 meses, em reais',
  dividendos_jcp_12m: 'Dividendos e JCP pagos em 12 meses pela controladora, em reais',
  patrimonio_controladores: 'Patrimônio líquido sem os não controladores, em reais',
  divida_liquida: 'Empréstimos e financiamentos menos caixa e equivalentes, em reais',
  setor: 'Setor na CVM sem a marca de holding, o mesmo de dados/setores.json',
  documento_cvm: 'Endereço do balanço mais recente usado',
  lacunas: 'Motivo de cada campo ausente',
  // Campos novos entram no fim para não mudar a posição das colunas no CSV.
  roic_12m: 'ROIC estimado de 12 meses, em fração (0,15 = 15%). Vazio em bancos e seguradoras',
  roe_12m: 'ROE de 12 meses, em fração. Só em bancos e seguradoras',
  margem_ebit_12m: 'EBIT de 12 meses dividido pela receita, em fração',
  divida_liquida_ebitda_12m: 'Dívida líquida dividida pelo EBITDA de 12 meses',
  beta: 'Beta de 5 anos contra o Ibovespa, com o ajuste de dois terços mais um terço',
  custo_capital_proprio: 'Juro sem risco mais beta vezes o prêmio de risco do Brasil, em fração',
  wacc: 'Custo médio de ações e dívida, em fração. Vazio em bancos e seguradoras',
  retorno_menos_custo_capital:
    'ROIC menos WACC, ou ROE menos custo do capital próprio, em fração (0,01 = 1 p.p.)',
} as const;

const trailingGapNames = {
  revenueBrl: 'receita_12m',
  ebitBrl: 'ebit_12m',
  ebitdaBrl: 'ebitda_12m',
  netIncomeBrl: 'lucro_12m',
  dividendsJcpBrl: 'dividendos_jcp_12m',
  equityBrl: 'patrimonio_controladores',
  netDebtBrl: 'divida_liquida',
} as const;

function companySectors(annualInput: unknown) {
  const { companies } = parseSectorMultiples(annualInput);
  const sectors = new Map(companies.map(({ name, sector }) => [name, sectorGroup(sector)]));
  return (name: string) => {
    const sector = sectors.get(name);
    if (!sector) throw new Error(`Setor ausente: ${name}.`);
    return sector;
  };
}

/** O balanço só vale depois de chegar à CVM. */
const knownCap = (
  { filing }: TrailingCompany,
  marketCap: number | null | undefined,
  tradeDate: string,
) => (filing && filing.receivedAt <= tradeDate ? (marketCap ?? null) : null);

/** Premissas iguais para todas as empresas, com data e fonte. */
const capitalParameters = ({
  tradeDate,
  riskFree,
  equityRiskPremium,
  debt,
  beta,
}: CostOfCapitalSnapshot['manifest']) => ({
  pregao: tradeDate,
  juro_sem_risco: riskFree.rate,
  tesouro_prefixado: riskFree.bondRate,
  tesouro_vencimento: riskFree.bondMaturity,
  tesouro_data: riskFree.date,
  risco_do_pais: riskFree.defaultSpread,
  premio_de_risco: equityRiskPremium.rate,
  premio_data: equityRiskPremium.date,
  cdi: debt.cdi,
  cdi_data: debt.date,
  acrescimo_da_divida: debt.spread,
  imposto: debt.taxRate,
  custo_da_divida: debt.rate,
  beta_ate: beta.through,
});

/** Preço, valor de mercado e múltiplos do último pregão, uma linha por empresa. */
export function priceDataset(
  marketInput: unknown,
  trailingInput: unknown,
  annualInput: unknown,
  costsInput: unknown,
) {
  const costs = parseCostOfCapital(costsInput);
  const sectorOf = companySectors(annualInput);
  const market = parseMarketYieldsSnapshot(marketInput);
  const { manifest, companies } = parseTrailingAccounts(trailingInput);
  if (costs.manifest.asOf !== manifest.asOf)
    throw new Error('O custo do capital e as contas têm seleções diferentes.');
  const costsByName = new Map(costs.companies.map((company) => [company.name, company]));
  if (market.selectionAsOf !== manifest.asOf)
    throw new Error('Os preços e as contas têm seleções diferentes.');
  const annual = new Map(
    parseSectorMultiples(annualInput).companies.map((company) => [company.name, company]),
  );
  const quotes = new Map(market.companies.map((company) => [company.name, company]));
  return {
    titulo: 'Moat Analytics: preços e múltiplos por empresa',
    pregao: market.tradeDate,
    contas: 'Últimos 12 meses, com patrimônio e dívida do balanço mais recente.',
    fontes:
      'Preços: Yahoo Finance. Contas e quantidade de ações: CVM. Custo do capital: Tesouro, Banco Central e Damodaran.',
    observacao: 'Campo vazio é dado ausente ou sem aplicação, com o motivo em lacunas.',
    custo_do_capital: capitalParameters(costs.manifest),
    campos: priceFields,
    empresas: companies.map((company) => {
      const quote = quotes.get(company.name);
      const cap = knownCap(company, quote?.marketCapBrl, market.tradeDate);
      const measures = priceMultiples(company, cap);
      const values = {
        p_l: measures.priceEarnings,
        p_vp: measures.priceBook,
        p_receita: measures.priceSales,
        ev_ebitda: measures.evEbitda,
        ev_ebit: measures.evEbit,
        ev_receita: measures.evSales,
        dividend_yield: measures.dividendYield,
      };
      const lacunas: Record<string, string> = {};
      if (cap === null)
        lacunas.valor_de_mercado = quote?.valuation.reason ?? 'Valor de mercado indisponível.';
      for (const [name, { reason }] of Object.entries(values)) if (reason) lacunas[name] = reason;
      for (const [field, name] of Object.entries(trailingGapNames)) {
        const reason = company.gaps[field as keyof typeof trailingGapNames];
        if (reason) lacunas[name] = reason;
      }
      const base = annual.get(company.name);
      if (!base) throw new Error(`Contas anuais ausentes: ${company.name}.`);
      const { returnRate, operatingMargin, leverage } = currentMeasures(base, company);
      const isRoic = company.metric === 'ROIC';
      for (const [name, { reason }] of [
        [isRoic ? 'roic_12m' : 'roe_12m', returnRate],
        ['margem_ebit_12m', operatingMargin],
        ['divida_liquida_ebitda_12m', leverage],
      ] as const)
        if (reason) lacunas[name] = reason;
      const cost = costsByName.get(company.name);
      const { beta, costOfCapital, excessReturn } = capitalMeasures(cost, returnRate);
      for (const [name, reason] of [
        ['beta', beta.reason],
        ['custo_capital_proprio', beta.reason],
        ['wacc', isRoic ? costOfCapital.reason : financialGap],
        ['retorno_menos_custo_capital', excessReturn.reason],
      ] as const)
        if (reason) lacunas[name] = reason;
      return {
        empresa: company.name,
        codigo: quote?.ticker ?? null,
        preco: quote?.closePriceBrl ?? null,
        valor_de_mercado: cap,
        p_l: values.p_l.value,
        p_vp: values.p_vp.value,
        p_receita: values.p_receita.value,
        ev_ebitda: values.ev_ebitda.value,
        ev_ebit: values.ev_ebit.value,
        ev_receita: values.ev_receita.value,
        dividend_yield: values.dividend_yield.value,
        contas_de: company.startDate,
        contas_ate: company.filing?.referenceDate ?? null,
        receita_12m: company.revenueBrl,
        ebit_12m: company.ebitBrl,
        ebitda_12m: company.ebitdaBrl,
        lucro_12m: company.netIncomeBrl,
        dividendos_jcp_12m: company.dividendsJcpBrl,
        patrimonio_controladores: company.equityBrl,
        divida_liquida: company.netDebtBrl,
        setor: sectorOf(company.name),
        documento_cvm: company.filing?.filingUrl ?? null,
        lacunas,
        roic_12m: isRoic ? returnRate.value : null,
        roe_12m: isRoic ? null : returnRate.value,
        margem_ebit_12m: operatingMargin.value,
        divida_liquida_ebitda_12m: leverage.value,
        beta: beta.value,
        custo_capital_proprio: cost?.costOfEquity ?? null,
        wacc: isRoic ? costOfCapital.value : null,
        retorno_menos_custo_capital: excessReturn.value,
      };
    }),
  };
}

const periodAccounts = {
  receita_liquida: 'revenueBrl',
  ebit: 'ebitBrl',
  margem_ebit: 'operatingMargin',
  lucro_controladores: 'netIncomeBrl',
  margem_bruta: 'grossMargin',
  margem_liquida: 'netMargin',
  divida_bruta: 'grossDebtBrl',
  divida_liquida: 'netDebtBrl',
  caixa_operacional: 'operatingCashBrl',
} as const satisfies Record<string, EvolutionMeasure>;
const yearAccounts = {
  ...periodAccounts,
  ebitda: 'ebitdaBrl',
  aumento_capital_giro: 'workingCapitalChangeBrl',
  caixa_do_ebitda: 'ebitdaCashBrl',
  parte_do_ebitda_em_caixa: 'ebitdaCashShare',
  dividendos_jcp_pagos: 'dividendsJcpBrl',
  parte_do_lucro_em_dividendos: 'payoutShare',
} as const satisfies Record<string, EvolutionMeasure>;

/** Contas de um trimestre ou de um ano, com o motivo de cada ausência. */
function periodValues<Name extends string>(
  { measures }: EvolutionRow,
  metric: 'ROIC' | 'ROE',
  accounts: Record<Name, EvolutionMeasure>,
) {
  const names = Object.keys(accounts) as Name[];
  const values = Object.fromEntries(
    names.map((name) => [name, measures[accounts[name]].value]),
  ) as Record<Name, number | null>;
  return {
    values,
    lacunas: Object.fromEntries(
      names.flatMap((name) => {
        const { reason } = measures[accounts[name]];
        return reason && appliesTo(metric, accounts[name]) ? [[name, reason]] : [];
      }),
    ),
  };
}

const extraFields = {
  margem_bruta: 'Resultado bruto dividido pela receita, em fração',
  margem_liquida: 'Lucro com a parte dos não controladores dividido pela receita, em fração',
  divida_bruta: 'Empréstimos e financiamentos no fim do período, em reais',
  divida_liquida:
    'Dívida bruta menos caixa e equivalentes, em reais. Negativa indica mais caixa do que dívida',
  caixa_operacional: 'Caixa das operações no período, antes dos investimentos, em reais',
} as const;

const quarterFields = {
  empresa: 'Nome oficial na CVM',
  codigo: 'Código da ação ou unit mais negociada na B3',
  trimestre: 'Trimestre e ano, como 3T26',
  data_final: 'Último dia do trimestre',
  receita_liquida: 'Receita líquida do trimestre, em reais. Vazia em bancos e seguradoras',
  ebit: 'EBIT do trimestre, em reais. Vazio em bancos e seguradoras',
  margem_ebit: 'EBIT dividido pela receita, em fração (0,15 = 15%)',
  lucro_controladores: 'Lucro do trimestre atribuído aos sócios da controladora, em reais',
  ...extraFields,
  documento_cvm: 'Endereço do formulário usado. No 4º trimestre, a DFP',
  lacunas: 'Motivo de cada campo ausente',
} as const;

/** Uma linha por empresa e trimestre. */
export function quarterDataset(
  quarterlyInput: unknown,
  marketInput: unknown,
  historyInput: unknown,
) {
  const { manifest, companies } = parseQuarterlyResults(quarterlyInput);
  const histories = new Map(
    parseCompanyHistory(historyInput).companies.map((company) => [company.name, company]),
  );
  const codes = new Map(
    parseMarketYieldsSnapshot(marketInput).companies.map(({ name, ticker }) => [name, ticker]),
  );
  return {
    titulo: 'Moat Analytics: resultados por trimestre',
    gerado_em: manifest.generatedAt,
    fontes: 'CVM: ITR do 1º ao 3º trimestre. O 4º é o ano da DFP menos os nove meses do ITR.',
    observacao:
      'Campo vazio é dado ausente ou sem aplicação, com o motivo em lacunas. Empresa sem nenhum trimestre fica em sem_trimestres.',
    campos: quarterFields,
    sem_trimestres: Object.fromEntries(
      companies.flatMap(({ name, gap }) => (gap === null ? [] : [[name, gap]])),
    ),
    empresas: companies.flatMap((company) =>
      evolutionRows(company, histories.get(company.name) ?? null, 'quarter', null).map((row) => {
        const { values, lacunas } = periodValues(row, company.metric, periodAccounts);
        return {
          empresa: company.name,
          codigo: codes.get(company.name) ?? null,
          trimestre: row.label,
          data_final: row.endDate,
          ...values,
          documento_cvm: row.filingUrl,
          lacunas,
        };
      }),
    ),
  };
}

const yearFields = {
  empresa: 'Nome oficial na CVM',
  codigo: 'Código da ação ou unit mais negociada na B3',
  ano: 'Exercício',
  receita_liquida: 'Receita líquida do ano, em reais. Vazia em bancos e seguradoras',
  ebit: 'EBIT do ano, em reais. Vazio em bancos e seguradoras',
  margem_ebit: 'EBIT dividido pela receita, em fração (0,15 = 15%)',
  lucro_controladores: 'Lucro do ano atribuído aos sócios da controladora, em reais',
  ...extraFields,
  ebitda: 'EBIT mais depreciação e amortização, em reais',
  aumento_capital_giro:
    'Aumento de clientes e estoques, menos fornecedores, em reais. Negativo libera caixa',
  caixa_do_ebitda:
    'EBITDA menos imposto estimado de 34% do EBIT positivo e menos aumento_capital_giro, em reais. Antes de juros e investimentos',
  parte_do_ebitda_em_caixa: 'caixa_do_ebitda dividido pelo EBITDA, em fração',
  dividendos_jcp_pagos: 'Dividendos e JCP pagos no ano pela controladora, em reais',
  parte_do_lucro_em_dividendos:
    'dividendos_jcp_pagos dividido pelo lucro_controladores do mesmo ano, em fração',
  documento_cvm: 'Endereço da DFP usada',
  lacunas: 'Motivo de cada campo ausente',
} as const;

/** Uma linha por empresa e ano, cada um como foi entregue na época. */
export function yearDataset(historyInput: unknown, marketInput: unknown) {
  const { manifest, companies } = parseCompanyHistory(historyInput);
  const codes = new Map(
    parseMarketYieldsSnapshot(marketInput).companies.map(({ name, ticker }) => [name, ticker]),
  );
  return {
    titulo: 'Moat Analytics: contas de cinco exercícios',
    exercicio: manifest.baseYear,
    gerado_em: manifest.generatedAt,
    fontes: 'CVM: DFP de cada exercício.',
    observacao:
      'Cada ano aparece como foi entregue na época. Compra, venda ou fusão de negócios também muda os números. Campo vazio é dado ausente ou sem aplicação, com o motivo em lacunas. Empresa sem nenhum ano fica em sem_anos.',
    campos: yearFields,
    sem_anos: Object.fromEntries(
      companies.flatMap(({ name, gap }) => (gap === null ? [] : [[name, gap]])),
    ),
    empresas: companies.flatMap((company) =>
      evolutionRows(null, company, 'year', null).map((row) => {
        const { values, lacunas } = periodValues(row, company.metric, yearAccounts);
        return {
          empresa: company.name,
          codigo: codes.get(company.name) ?? null,
          ano: Number(row.label),
          ...values,
          documento_cvm: row.filingUrl,
          lacunas,
        };
      }),
    ),
  };
}

const medianNames = {
  priceEarnings: 'p_l',
  priceBook: 'p_vp',
  priceSales: 'p_receita',
  evEbitda: 'ev_ebitda',
  evEbit: 'ev_ebit',
  evSales: 'ev_receita',
  dividendYield: 'dividend_yield',
} as const;

const sectorFields = {
  setor: 'Setor na CVM sem a marca de holding',
  empresas: 'Empresas do setor na seleção',
  ...Object.fromEntries(
    Object.values(medianNames).flatMap((name) => [
      [name, `Mediana de ${name} no setor, vazia com menos de ${minimumPeers} empresas`],
      [`${name}_empresas`, `Empresas com ${name}`],
    ]),
  ),
};

/** Mediana dos múltiplos por setor, com as mesmas regras da página. */
export function sectorDataset(marketInput: unknown, trailingInput: unknown, annualInput: unknown) {
  const market = parseMarketYieldsSnapshot(marketInput);
  const { companies } = parseTrailingAccounts(trailingInput);
  const sectorOf = companySectors(annualInput);
  const caps = new Map(market.companies.map(({ name, marketCapBrl }) => [name, marketCapBrl]));
  const medians = sectorMedians(
    companies.map((company) => ({
      sector: sectorOf(company.name),
      measures: priceMultiples(
        company,
        knownCap(company, caps.get(company.name), market.tradeDate),
      ),
    })),
  );
  return {
    titulo: 'Moat Analytics: mediana dos múltiplos por setor',
    pregao: market.tradeDate,
    fontes: 'Preços: Yahoo Finance. Contas, ações e setores: CVM.',
    observacao: `Com menos de ${solidPeers} empresas, a mediana é uma comparação fraca. Empresa com prejuízo fica fora da mediana de P/L.`,
    campos: sectorFields,
    setores: [...medians.values()]
      .sort((left, right) => left.sector.localeCompare(right.sector, 'pt-BR'))
      .map((summary): Record<string, string | number | null> => ({
        setor: summary.sector,
        empresas: summary.companies,
        ...Object.fromEntries(
          multipleKeys.flatMap((key) => [
            [medianNames[key], summary.medians[key].value],
            [`${medianNames[key]}_empresas`, summary.medians[key].count],
          ]),
        ),
      })),
  };
}

const latestFields = {
  empresa: 'Nome oficial na CVM',
  codigo: 'Código da ação ou unit mais negociada na B3',
  entregue_em: 'Data em que a CVM recebeu a primeira versão do balanço',
  trimestre: 'Trimestre do balanço novo, como 3T26. O 4T é o balanço anual',
  trimestre_anterior: 'Trimestre do balanço usado como antes',
  lucro_trimestre: 'Lucro dos controladores só no trimestre, em reais',
  lucro_trimestre_ano_anterior: 'O mesmo trimestre do ano anterior, em reais',
  variacao_lucro_trimestre: 'Variação em um ano, em fração. Vazia com prejuízo em um dos lados',
  lucro_12m: 'Lucro dos controladores em 12 meses, em reais',
  lucro_12m_antes: 'O mesmo valor no balanço anterior',
  indicador: 'ROIC (empresas) ou ROE (bancos e seguradoras)',
  roic_ou_roe_12m: 'Rentabilidade de 12 meses, em fração (0,15 = 15%)',
  roic_ou_roe_12m_antes: 'O mesmo indicador no balanço anterior',
  divida_liquida_ebitda_12m: 'Dívida líquida dividida pelo EBITDA de 12 meses',
  divida_liquida_ebitda_12m_antes: 'O mesmo indicador no balanço anterior',
  reapresentado_em: 'Data da versão mais recente, quando a empresa entregou o balanço de novo',
  documento_cvm: 'Endereço do formulário usado',
  lacunas: 'Motivo de cada campo ausente',
} as const;

/** Último balanço de cada empresa e o anterior, do mais novo ao mais antigo. */
export function latestDataset(latestInput: unknown, quarterlyInput: unknown, marketInput: unknown) {
  const { manifest, companies } = parseLatestResults(latestInput);
  const codes = new Map(
    parseMarketYieldsSnapshot(marketInput).companies.map(({ name, ticker }) => [name, ticker]),
  );
  return {
    titulo: 'Moat Analytics: últimos balanços, antes e depois',
    gerado_em: manifest.generatedAt,
    recebidos_ate: manifest.cutoffDate,
    fontes: 'CVM: ITR e DFP.',
    observacao:
      'Uma linha por empresa, da entrega mais recente à mais antiga. Campo vazio é dado ausente ou sem aplicação, com o motivo em lacunas. Empresa sem balanço para comparar fica em sem_balanco.',
    campos: latestFields,
    sem_balanco: Object.fromEntries(
      companies.flatMap(({ name, gap }) => (gap === null ? [] : [[name, gap]])),
    ),
    empresas: latestRows(companies, parseQuarterlyResults(quarterlyInput).companies).map(
      ({ name, metric, current, label, previousLabel, quarter, measures }) => {
        const { netIncomeBrl, returnRate, leverage } = measures;
        const reasons = {
          lucro_trimestre: quarter.reason,
          lucro_12m: netIncomeBrl.reason,
          roic_ou_roe_12m: returnRate.reason,
          divida_liquida_ebitda_12m: leverage.reason,
        };
        return {
          empresa: name,
          codigo: codes.get(name) ?? null,
          entregue_em: current.firstReceivedAt,
          trimestre: label,
          trimestre_anterior: previousLabel,
          lucro_trimestre: quarter.after,
          lucro_trimestre_ano_anterior: quarter.before,
          variacao_lucro_trimestre: quarter.change,
          lucro_12m: netIncomeBrl.after,
          lucro_12m_antes: netIncomeBrl.before,
          indicador: metric,
          roic_ou_roe_12m: returnRate.after,
          roic_ou_roe_12m_antes: returnRate.before,
          divida_liquida_ebitda_12m: leverage.after,
          divida_liquida_ebitda_12m_antes: leverage.before,
          reapresentado_em: current.version > 1 ? current.receivedAt : null,
          documento_cvm: current.filingUrl,
          lacunas: Object.fromEntries(
            Object.entries(reasons).flatMap(([field, reason]) => (reason ? [[field, reason]] : [])),
          ),
        };
      },
    ),
  };
}

type Cell = string | number | null | Record<string, string>;

export function datasetCsv({
  campos,
  empresas,
}: {
  campos: Record<string, string>;
  empresas: readonly Record<string, Cell>[];
}) {
  const columns = Object.keys(campos);
  const cell = (value: Cell | undefined) => {
    const text =
      value == null
        ? ''
        : typeof value === 'object'
          ? Object.entries(value)
              .map(([field, reason]) => `${field}: ${reason}`)
              .join(' | ')
          : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [columns, ...empresas.map((row) => columns.map((column) => cell(row[column])))]
    .map((line) => line.join(',') + '\n')
    .join('');
}

async function publicFiles() {
  const [
    annual,
    margins,
    market,
    trailing,
    roe,
    roic,
    leverage,
    reinvestment,
    quarterly,
    latest,
    costs,
    history,
  ] = await Promise.all(
    [
      'cvm-sector-multiples',
      'cvm-sector-margins',
      'market-prices',
      'cvm-trailing-accounts',
      'cvm-sector-comparison',
      'cvm-sector-roic',
      'cvm-sector-leverage',
      'cvm-sector-reinvestment',
      'cvm-quarterly-results',
      'cvm-latest-results',
      'cost-of-capital',
      'cvm-company-history',
    ].map(read),
  );
  const dataset = companyDataset(annual, margins);
  const prices = priceDataset(market, trailing, annual, costs);
  const sectors = sectorDataset(market, trailing, annual);
  const quarters = quarterDataset(quarterly, market, history);
  const years = yearDataset(history, market);
  const filings = latestDataset(latest, quarterly, market);
  const ranking = { roe, roic, leverage, reinvestment, market, trailing };
  return [
    ['dados/empresas.json', 'application/json', JSON.stringify(dataset, null, 1) + '\n'],
    ['dados/empresas.csv', 'text/csv', datasetCsv(dataset)],
    ['dados/multiplos.json', 'application/json', JSON.stringify(prices, null, 1) + '\n'],
    ['dados/multiplos.csv', 'text/csv', datasetCsv(prices)],
    ['dados/setores.json', 'application/json', JSON.stringify(sectors, null, 1) + '\n'],
    ['dados/setores.csv', 'text/csv', datasetCsv({ ...sectors, empresas: sectors.setores })],
    ['dados/trimestres.json', 'application/json', JSON.stringify(quarters, null, 1) + '\n'],
    ['dados/trimestres.csv', 'text/csv', datasetCsv(quarters)],
    ['dados/anos.json', 'application/json', JSON.stringify(years, null, 1) + '\n'],
    ['dados/anos.csv', 'text/csv', datasetCsv(years)],
    ['dados/balancos.json', 'application/json', JSON.stringify(filings, null, 1) + '\n'],
    ['dados/balancos.csv', 'text/csv', datasetCsv(filings)],
    ...aiFiles({ annual: dataset, prices, sectors, quarters, years, ranking }),
  ] as const;
}

/** Publica os dados por empresa em endereços fixos, no build e no servidor local. */
export function publicCompanyData(): Plugin {
  return {
    name: 'moat-public-company-data',
    async generateBundle() {
      for (const [fileName, , source] of await publicFiles())
        this.emitFile({ type: 'asset', fileName, source });
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split('?')[0]?.slice(1) ?? '';
        if (!/^(dados\/|ia\/|llms\.txt$)/.test(path)) {
          next();
          return;
        }
        void publicFiles().then((files) => {
          const file = files.find(([name]) => path === name);
          if (!file) {
            next();
            return;
          }
          response.setHeader('Content-Type', `${file[1]}; charset=utf-8`);
          response.end(file[2]);
        }, next);
      });
    },
  };
}
