import { parseMarketYieldsSnapshot } from '../packages/data-contracts/src/market-yields.ts';
import {
  parseSectorComparison,
  parseSectorRoicComparison,
} from '../packages/data-contracts/src/sector-comparison.ts';
import { parseSectorLeverage } from '../packages/data-contracts/src/sector-leverage.ts';
import { parseSectorReinvestment } from '../packages/data-contracts/src/sector-reinvestment.ts';
import { parseTrailingAccounts } from '../packages/data-contracts/src/trailing-accounts.ts';
import {
  annualObservation,
  annualRate,
  combineSnapshots,
} from '../apps/web/src/features/company/companyQualityData.ts';
import { accountsAlerts } from '../apps/web/src/features/multiples/accountsAlerts.ts';
import { financialGap } from '../apps/web/src/shared/analytics/multiples.ts';
import {
  buildFundamentalRanks,
  orderFundamentalRanks,
  rankPositions,
} from '../apps/web/src/features/ranking/fundamentalRanks.ts';
import type {
  companyDataset,
  priceDataset,
  quarterDataset,
  sectorDataset,
  yearDataset,
} from './public-data.ts';

export const siteUrl = 'https://lukasmonken.github.io/Moat-Analytics/';

interface AiInput {
  annual: ReturnType<typeof companyDataset>;
  prices: ReturnType<typeof priceDataset>;
  sectors: ReturnType<typeof sectorDataset>;
  quarters: ReturnType<typeof quarterDataset>;
  years: ReturnType<typeof yearDataset>;
  /** Lotes brutos do ranking, na ordem dos parâmetros de `buildFundamentalRanks`. */
  ranking: {
    roe: unknown;
    roic: unknown;
    leverage: unknown;
    reinvestment: unknown;
    market: unknown;
    trailing: unknown;
  };
}
type File = readonly [name: string, type: string, content: string];

const round = (value: number, digits = 2) => Number(value.toFixed(digits)) + 0;
const ratio = (value: number | null) => (value === null ? null : round(value));
const percent = (value: number | null) => (value === null ? null : round(value * 100));
const millions = (value: string | number | null) =>
  typeof value === 'number' ? round(value / 1e6, 1) : null;

/** Nome de arquivo sem acento nem espaço, para a empresa sem código no pregão. */
const slug = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function csv(rows: Record<string, string | number | null>[]) {
  const columns = Object.keys(rows[0] ?? {});
  const cell = (value: string | number | null | undefined) => {
    const text = String(value ?? '');
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [columns, ...rows.map((row) => columns.map((column) => cell(row[column])))]
    .map((line) => `${line.join(',')}\n`)
    .join('');
}

function rankingOf(input: AiInput['ranking']) {
  const comparison = combineSnapshots(
    parseSectorComparison(input.roe),
    parseSectorRoicComparison(input.roic),
  );
  const trailing = parseTrailingAccounts(input.trailing);
  const ranks = buildFundamentalRanks(
    comparison,
    parseSectorLeverage(input.leverage),
    parseSectorReinvestment(input.reinvestment),
    parseMarketYieldsSnapshot(input.market),
    trailing,
  );
  const places = new Map<string, { place: number; total: number }>();
  for (const metric of ['ROIC', 'ROE'] as const) {
    const scored = ranks.rows.filter((row) => row.metric === metric && row.score !== null);
    const ordered = orderFundamentalRanks(scored, 'score');
    const positions = rankPositions(ordered, 'score');
    for (const { name, score } of ordered)
      if (score !== null)
        places.set(name, { place: positions.get(score) ?? 0, total: ordered.length });
  }
  return {
    comparison,
    places,
    rows: new Map(ranks.rows.map((row) => [row.name, row])),
    excluded: new Map(ranks.excluded.map(({ name, note }) => [name, note])),
    accounts: new Map(trailing.companies.map((entry) => [entry.name, entry])),
  };
}

const multiples = [
  'p_l',
  'p_vp',
  'p_receita',
  'ev_ebitda',
  'ev_ebit',
  'ev_receita',
  'dividend_yield',
] as const;
const accounts = [
  ['receita_liquida', 'receita_12m', 'receita_liquida'],
  ['ebit', 'ebit_12m', 'ebit'],
  ['ebitda', 'ebitda_12m', 'ebitda'],
  ['lucro_controladores', 'lucro_12m', 'lucro_controladores'],
  ['dividendos_jcp_pagos', 'dividendos_jcp_12m', 'dividendos_jcp_pagos'],
  ['patrimonio_controladores', 'patrimonio_controladores', 'patrimonio_controladores'],
  ['divida_liquida', 'divida_liquida', 'divida_liquida'],
] as const;

const periodColumns =
  'receita | EBIT | margem EBIT | lucro | margem bruta | margem líquida | dívida bruta | dívida líquida | caixa das operações';
const periodFields = [
  'receita_liquida',
  'ebit',
  'margem_ebit',
  'lucro_controladores',
  'margem_bruta',
  'margem_liquida',
  'divida_bruta',
  'divida_liquida',
  'caixa_operacional',
] as const;
const evolutionColumns = [
  ['receita', 'receita_liquida'],
  ['lucro', 'lucro_controladores'],
  ['margem_bruta', 'margem_bruta'],
  ['margem_ebit', 'margem_ebit'],
  ['margem_liquida', 'margem_liquida'],
  ['divida_bruta', 'divida_bruta'],
  ['divida_liquida', 'divida_liquida'],
  ['caixa_operacional', 'caixa_operacional'],
  ['caixa_do_ebitda', 'caixa_do_ebitda'],
  ['dividendos_jcp', 'dividendos_jcp_pagos'],
] as const;

/** Textos curtos para quem lê sem abrir a página. Os números são os dos arquivos e do ranking. */
export function aiFiles({
  annual,
  prices,
  sectors,
  quarters,
  years: history,
  ranking,
}: AiInput): File[] {
  const ranked = rankingOf(ranking);
  const annualByName = new Map(annual.empresas.map((row) => [row.empresa, row]));
  const sectorByName = new Map(sectors.setores.map((row) => [row.setor, row]));
  const years = ranked.comparison.roic.years;
  const accountsDates = prices.empresas.flatMap(({ contas_ate }) => contas_ate ?? []).sort();
  const accountsDate = accountsDates[Math.floor(accountsDates.length / 2)] ?? '';
  const evolutionYears = [history.exercicio - 4, history.exercicio - 1, history.exercicio];
  const text = (value: number | null, suffix = '') => (value === null ? '-' : `${value}${suffix}`);

  const periodLine = (
    entry: (typeof history.empresas | typeof quarters.empresas)[number],
    isRoic: boolean,
  ) =>
    (isRoic ? periodFields : (['lucro_controladores'] as const))
      .map((field) =>
        field.startsWith('margem')
          ? text(percent(entry[field]), '%')
          : text(millions(entry[field])),
      )
      .join(' | ');

  const companies = prices.empresas.map((price) => {
    const { empresa: name, lacunas, setor: sector } = price;
    const yearly = annualByName.get(name);
    const company = ranked.comparison.companies.find((entry) => entry.name === name);
    if (!yearly || !company) throw new Error(`Empresa fora de um dos lotes: ${name}.`);
    const isRoic = company.metric === 'ROIC';
    const code = price.codigo ?? slug(name);
    const place = ranked.places.get(name);
    const growth = ranked.rows.get(name)?.growth ?? null;
    const peers = sectorByName.get(sector);
    const applies = (field: string) => lacunas[field] !== financialGap;
    const profitability = isRoic ? price.roic_12m : price.roe_12m;
    const metric = company.metric.toLowerCase();
    const recent = quarters.empresas.filter((entry) => entry.empresa === name);
    const yearlyAccounts = history.empresas.filter((entry) => entry.empresa === name);
    const recentAccounts = ranked.accounts.get(name);
    const notices = [
      ...(yearly.aviso ? [yearly.aviso] : []),
      ...(ranked.excluded.has(name) ? [ranked.excluded.get(name)] : []),
      ...(recentAccounts
        ? accountsAlerts(price.p_l, recentAccounts).map((alert) => alert.text)
        : []),
    ];
    // O mesmo motivo costuma valer para vários campos.
    const gaps = new Map<string, string[]>();
    for (const [field, reason] of Object.entries(lacunas))
      if (applies(field)) gaps.set(reason, [...(gaps.get(reason) ?? []), field]);

    const sheet = [
      `# ${name}${price.codigo ? ` (${price.codigo})` : ''}`,
      `setor: ${sector}`,
      `pregao: ${prices.pregao}`,
      `contas_12m: ${price.contas_de ?? '-'} a ${price.contas_ate ?? '-'}`,
      `preco: ${text(ratio(price.preco))}`,
      `valor_de_mercado_mi: ${text(millions(price.valor_de_mercado))}`,
      `ranking: ${place ? `${place.place} de ${place.total} (${isRoic ? 'empresas' : 'bancos e seguradoras'})` : 'sem nota'}`,
      '',
      '## Indicadores de 12 meses',
      `${metric}: ${text(percent(profitability), '%')}`,
      ...(isRoic
        ? [
            `margem_ebit: ${text(percent(price.margem_ebit_12m), '%')}`,
            `divida_liquida_ebitda: ${text(ratio(price.divida_liquida_ebitda_12m))}`,
          ]
        : []),
      `beta: ${text(ratio(price.beta))}`,
      `${isRoic ? 'wacc' : 'custo_capital_proprio'}: ${text(percent(isRoic ? price.wacc : price.custo_capital_proprio), '%')}`,
      `${metric}_menos_custo_pp: ${text(percent(price.retorno_menos_custo_capital))}`,
      '',
      '## Múltiplos: empresa | mediana do setor | empresas na mediana',
      ...multiples.filter(applies).map((field) => {
        const isRate = field === 'dividend_yield';
        const format = (value: string | number | null | undefined) => {
          if (typeof value !== 'number') return '-';
          return isRate ? `${percent(value)}%` : `${ratio(value)}`;
        };
        return `${field}: ${format(price[field])} | ${format(peers?.[field])} | ${peers?.[`${field}_empresas`] ?? 0}`;
      }),
      '',
      `## Contas em R$ milhões: 12 meses | ${annual.exercicio}`,
      ...accounts
        .filter(([, recent]) => isRoic || price[recent] !== null || recent in lacunas)
        .map(
          ([label, recent, year]) =>
            `${label}: ${text(millions(price[recent]))} | ${text(millions(yearly[year]))}`,
        ),
      '',
      isRoic
        ? `## Trimestres em R$ milhões: ${periodColumns}`
        : '## Trimestres em R$ milhões: lucro',
      ...(quarters.sem_trimestres[name] ? [quarters.sem_trimestres[name]] : []),
      ...recent.map((entry) => `${entry.trimestre}: ${periodLine(entry, isRoic)}`),
      '',
      isRoic ? `## Anos em R$ milhões: ${periodColumns}` : '## Anos em R$ milhões: lucro',
      ...(history.sem_anos[name] ? [history.sem_anos[name]] : []),
      ...yearlyAccounts.map((entry) => `${entry.ano}: ${periodLine(entry, isRoic)}`),
      '',
      isRoic
        ? '## Por ano em R$ milhões: EBITDA | caixa do EBITDA | parte do EBITDA em caixa | dividendos e JCP | parte do lucro'
        : '## Por ano em R$ milhões: dividendos e JCP | parte do lucro',
      ...yearlyAccounts.map((entry) => {
        const { ebitda, caixa_do_ebitda: cash, parte_do_ebitda_em_caixa: share } = entry;
        return `${entry.ano}: ${[
          ...(isRoic
            ? [text(millions(ebitda)), text(millions(cash)), text(percent(share), '%')]
            : []),
          text(millions(entry.dividendos_jcp_pagos)),
          text(percent(entry.parte_do_lucro_em_dividendos), '%'),
        ].join(' | ')}`;
      }),
      '',
      `## ${company.metric} por exercício`,
      ...years.map(
        (year) => `${year}: ${text(percent(annualRate(annualObservation(company, year))), '%')}`,
      ),
      `crescimento_anual_${isRoic ? 'nopat' : 'lucro'}_${years[0]}_${years.at(-1)}: ${text(percent(growth), '%')}`,
      ...(notices.length > 0 ? ['', '## Avisos', ...notices.map((note) => `- ${note}`)] : []),
      ...(gaps.size > 0
        ? [
            '',
            '## Motivo do que falta',
            ...[...gaps].map(([reason, names]) => `- ${names.join(', ')}: ${reason}`),
          ]
        : []),
      '',
      '## Fontes',
      ...(price.documento_cvm ? [`- Balanço mais recente (CVM): ${price.documento_cvm}`] : []),
      ...(yearly.documento_cvm && yearly.documento_cvm !== price.documento_cvm
        ? [`- DFP de ${annual.exercicio} (CVM): ${yearly.documento_cvm}`]
        : []),
      ...(price.preco === null ? [] : ['- Preço: Yahoo Finance']),
      `- Página: ${siteUrl}#/ficha?${new URLSearchParams({ empresa: name }).toString()}`,
      '',
    ].join('\n');

    return {
      code,
      sheet,
      evolution: {
        codigo: code,
        empresa: name,
        setor: sector,
        indicador: company.metric,
        ...Object.fromEntries(
          evolutionColumns.flatMap(([label, field]) =>
            evolutionYears.map((year) => {
              const value = yearlyAccounts.find(({ ano }) => ano === year)?.[field] ?? null;
              return field.startsWith('margem')
                ? [`${label}_${year}_pct`, percent(value)]
                : [`${label}_${year}_mi`, millions(value)];
            }),
          ),
        ),
      },
      index: { codigo: code, empresa: name, setor: sector },
      summary: {
        codigo: code,
        empresa: name,
        setor: sector,
        contas_ate: price.contas_ate,
        preco: ratio(price.preco),
        valor_de_mercado_mi: millions(price.valor_de_mercado),
        p_l: ratio(price.p_l),
        p_vp: ratio(price.p_vp),
        ev_ebitda: ratio(price.ev_ebitda),
        dividend_yield_pct: percent(price.dividend_yield),
        indicador: company.metric,
        roic_ou_roe_pct: percent(profitability),
        margem_ebit_pct: percent(price.margem_ebit_12m),
        divida_liquida_ebitda: ratio(price.divida_liquida_ebitda_12m),
        posicao_ranking: place?.place ?? null,
        beta: ratio(price.beta),
        custo_capital_pct: percent(isRoic ? price.wacc : price.custo_capital_proprio),
        retorno_menos_custo_pp: percent(price.retorno_menos_custo_capital),
      },
    };
  });
  if (new Set(companies.map(({ code }) => code)).size !== companies.length)
    throw new Error('Duas empresas com o mesmo arquivo para IA.');

  const index = csv(companies.map((entry) => entry.index));
  const summary = csv(companies.map((entry) => entry.summary));
  const evolution = csv(companies.map((entry) => entry.evolution));
  const size = (content: string) => `${Math.ceil(Buffer.byteLength(content) / 1024)} KB`;
  const largest = companies.reduce(
    (current, { sheet }) => (sheet.length > current.length ? sheet : current),
    '',
  );
  const guide = `# Moat Analytics

> Dados de ${companies.length} empresas da bolsa brasileira em texto pronto para IA: preço, múltiplos, ROIC ou ROE, custo do capital, dívida, contas, trimestres, cinco anos e ranking. Financial data for ${companies.length} Brazilian listed companies in plain text, updated daily. Field names are in Portuguese.

Pregão: ${prices.pregao}. Contas: 12 meses até ${accountsDate} na maioria das empresas; cada arquivo traz a data exata.
O site precisa de JavaScript. Os arquivos abaixo não precisam. Baixe só o que a pergunta pede.

## Uma empresa
- ${siteUrl}ia/empresa/CODIGO.md (até ${size(largest)}), com o código em maiúsculas. Exemplo: [WEGE3](${siteUrl}ia/empresa/WEGE3.md)
- Se o código não abrir, procure o nome na [lista de empresas](${siteUrl}ia/empresas.csv) (${size(index)}). Cada empresa tem um só arquivo, com o código da ação ou unit mais negociada.

## Comparar ou filtrar empresas
- [Resumo](${siteUrl}ia/resumo.csv) (${size(summary)}): uma linha por empresa com os principais indicadores.
- [Evolução](${siteUrl}ia/evolucao.csv) (${size(evolution)}): receita, lucro, margens, dívida, caixa e dividendos em ${evolutionYears.join(', ')}, uma linha por empresa. Serve para perguntas como "quem reduziu a dívida e aumentou a margem desde ${evolutionYears[0]}?".
- [Últimos balanços](${siteUrl}dados/balancos.csv): quem entregou resultado por último, com lucro, ROIC ou ROE e dívida antes e depois. Também em [JSON](${siteUrl}dados/balancos.json)
- [Medianas por setor](${siteUrl}dados/setores.csv)

## Dados completos, sem arredondamento
- [Preços, múltiplos e contas de 12 meses](${siteUrl}dados/multiplos.csv), também em [JSON](${siteUrl}dados/multiplos.json)
- [Resultados por trimestre](${siteUrl}dados/trimestres.csv), também em [JSON](${siteUrl}dados/trimestres.json)
- [Contas de ${history.exercicio - 4} a ${history.exercicio}](${siteUrl}dados/anos.csv), uma linha por empresa e ano, também em [JSON](${siteUrl}dados/anos.json)
- [Balanço anual de ${annual.exercicio}](${siteUrl}dados/empresas.csv), também em [JSON](${siteUrl}dados/empresas.json)

## Como ler
- Decimal com ponto. O sufixo _mi é R$ milhões e _pct é por cento. Em dados/, as taxas vêm em fração (0.15 = 15%).
- Traço ou campo vazio é dado ausente ou sem aplicação, não zero. O arquivo da empresa traz o motivo.
- ROIC é estimado: EBIT com alíquota de 34% sobre o capital investido médio. Bancos e seguradoras usam ROE.
- Custo do capital é estimado: WACC nas empresas e custo do capital próprio em bancos e seguradoras. O sufixo _pp é ponto percentual. Diferença menor que 2 p.p. é empate.
- A CVM não publica o 4º trimestre. Ele é o ano menos os nove meses.
- Cada ano aparece como foi entregue na época. Compra, venda ou fusão de negócios também muda os números. O percentual sobre um valor inicial negativo ou muito pequeno engana: mostre os dois valores.
- Caixa das operações vem da demonstração publicada pela empresa. Caixa do EBITDA é estimado: EBITDA menos imposto de 34% do EBIT e menos o aumento de clientes e estoques, líquido de fornecedores. É antes de juros e investimentos.
- Dividendos são os pagos no ano. Podem vir do lucro de anos anteriores e passar de 100% do lucro.
- Dívida líquida negativa indica mais caixa do que empréstimos.
- O ranking é uma pontuação do Moat Analytics, separada para empresas e para bancos e seguradoras. Não é recomendação de investimento.

## Fontes e uso
- Contas: Comissão de Valores Mobiliários (CVM), sob ODbL 1.0, com atribuição. Preços: Yahoo Finance. Custo do capital: Tesouro, Banco Central e Damodaran.
- Ao usar um número, informe a data do pregão ou das contas.
- [Metodologia](https://github.com/lukasmonken/Moat-Analytics/blob/main/docs/METHODOLOGY.md)
`;
  return [
    ['llms.txt', 'text/plain', guide],
    ['ia/empresas.csv', 'text/csv', index],
    ['ia/resumo.csv', 'text/csv', summary],
    ['ia/evolucao.csv', 'text/csv', evolution],
    ...companies.map(({ code, sheet }): File => [`ia/empresa/${code}.md`, 'text/markdown', sheet]),
  ];
}
