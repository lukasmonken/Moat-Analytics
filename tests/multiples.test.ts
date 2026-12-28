// @vitest-environment node
import { readFileSync } from 'node:fs';
import {
  parseMarketYieldsSnapshot,
  parseSectorMultiples,
  parseTrailingAccounts,
  type MultiplesAccounts,
  type SectorComparisonSnapshot,
  type SectorLeverageSnapshot,
  type SectorMultiplesSnapshot,
  type SectorRoicSnapshot,
} from '@moat/data-contracts';
import { describe, expect, it } from 'vitest';
import {
  accountsPeriod,
  buildMultiplesRows,
  commonAccountsDate,
  formatMeasure,
  hasMarketCaps,
  multipleColumns,
  peerMedian,
  sortMultiplesRows,
} from '../apps/web/src/features/multiples/multiplesRows';
import { combineSnapshots } from '../apps/web/src/features/company/companyQualityData';
import { buildFundamentalRanks } from '../apps/web/src/features/ranking/fundamentalRanks';
import { multiplesReport } from '../apps/web/src/features/multiples/multiplesReport';
import { accountingMeasures, priceMultiples } from '../apps/web/src/shared/analytics/multiples';
import {
  multipleKeys,
  sectorGroup,
  sectorMedians,
} from '../apps/web/src/shared/analytics/sectorMedians';
import { companyDataset, datasetCsv, priceDataset, sectorDataset } from '../scripts/public-data';
import { readCvm2025, trailingFrom2025, trailingWithWeg } from './fixtures/annual-cvm-2025';

interface SharedCase {
  name: string;
  marketCapBrl: number | null;
  base: MultiplesAccounts;
  expected: Record<string, number | string>;
}

const cases = JSON.parse(
  readFileSync('tests/fixtures/multiples-cases.json', 'utf8'),
) as SharedCase[];
const readBase = () => readCvm2025('cvm-sector-multiples') as SectorMultiplesSnapshot;
const base = parseSectorMultiples(readBase());
const accounts = { annual: base, trailing: parseTrailingAccounts(trailingFrom2025()) };

function company(name: string) {
  const found = base.companies.find((entry) => entry.name === name);
  if (!found) throw new Error(`Empresa ausente: ${name}`);
  return found;
}

function marketFile(caps: Record<string, number | null>, tradeDate = '2026-12-11') {
  return {
    manifest: {
      schemaVersion: '1.0.0',
      valuationMethodologyVersion: 'market-yields-dfp.v1',
      tradeDate,
      selectionAsOf: base.manifest.asOf,
    },
    companies: Object.entries(caps).map(([name, marketCapBrl]) => ({
      name,
      marketCapBrl,
      valuation: { metric: null, value: null, accounting: null, reason: 'Teste.' },
    })),
  };
}

const costs: unknown = JSON.parse(
  readFileSync('tests/fixtures/cost-of-capital-2026-12.json', 'utf8'),
);

const marketBatch = (...input: Parameters<typeof marketFile>) =>
  parseMarketYieldsSnapshot(marketFile(...input));

describe('Múltiplos de preço', () => {
  it.each(cases)('calcula como o pipeline: $name', ({ base: accounts, marketCapBrl, expected }) => {
    const results = priceMultiples(accounts, marketCapBrl);
    expect(Object.keys(results).sort()).toEqual(Object.keys(expected).sort());
    for (const [key, result] of Object.entries(results)) {
      const wanted = expected[key];
      if (typeof wanted === 'number') {
        expect(result.value, key).toBeCloseTo(wanted, 10);
        expect(result.reason, key).toBeNull();
      } else {
        expect(result.status, key).toBe(wanted);
        expect(result.reason, key).toBeTruthy();
      }
    }
  });

  it('usa as contas da WEG de 2025 conferidas na DFP', () => {
    const weg = company('WEG S.A.');
    expect(weg).toMatchObject({
      netIncomeBrl: 6_376_219_000,
      equityBrl: 17_417_185_000,
      netDebtBrl: -1_705_676_000,
      dividendsJcpBrl: 5_376_507_000,
      shares: { common: 4_195_695_973, preferred: 0, reportedScale: 1 },
    });
    const { earningsPerShare, bookPerShare } = accountingMeasures(weg);
    expect(earningsPerShare.value).toBeCloseTo(1.5197, 4);
    expect(bookPerShare.value).toBeCloseTo(4.1512, 4);
  });

  it('deixa a Bradsaúde sem números e guarda o motivo', () => {
    const bradsaude = company('BRADSAÚDE S.A.');
    expect(bradsaude.netIncomeBrl).toBeNull();
    expect(bradsaude.shares).toBeNull();
    expect(bradsaude.gaps.netIncomeBrl).toContain('Odontoprev');
  });

  it('recusa lote com campo ausente sem motivo ou motivo sobrando', () => {
    for (const change of [
      (row: Record<string, unknown>) => (row.netIncomeBrl = null),
      (row: Record<string, unknown>) => (row.gaps = { equityBrl: 'Sobra.' }),
      (row: Record<string, unknown>) =>
        (row.shares = { common: 0, preferred: 0, reportedScale: 1 }),
      (row: Record<string, unknown>) => (row.filing = null),
    ]) {
      const input = readBase();
      const weg = input.companies.find(({ name }) => name === 'WEG S.A.');
      change(weg as unknown as Record<string, unknown>);
      expect(() => parseSectorMultiples(input)).toThrow('Lote de múltiplos inválido.');
    }
  });
});

describe('Linhas da página de múltiplos', () => {
  const row = (rows: ReturnType<typeof buildMultiplesRows>, name: string) => {
    const found = rows.find((entry) => entry.name === name);
    if (!found) throw new Error(`Linha ausente: ${name}`);
    return found;
  };

  it('multiplica o preço pelas ações e pede o valor de mercado quando faltam ações', () => {
    const entries = {
      'WEG S.A.': { price: '40,00' },
      'COGNA EDUCAÇÃO S.A.': { cap: '5000' },
      'VALE S.A.': { price: '1.000' },
    };
    const rows = buildMultiplesRows(accounts, { mode: 'manual', unit: 'price' }, entries);
    const weg = row(rows, 'WEG S.A.');
    expect(weg.marketCap).toBeCloseTo(40 * 4_195_695_973, 0);
    expect(weg.measures.priceEarnings.value).toBeCloseTo(26.3207, 3);
    const cogna = row(rows, 'COGNA EDUCAÇÃO S.A.');
    expect(cogna.entryUnit).toBe('cap');
    expect(cogna.marketCap).toBe(5_000_000_000);
    expect(row(rows, 'VALE S.A.')).toMatchObject({ invalidEntry: true, marketCap: null });
    expect(row(rows, 'BRADSAÚDE S.A.').entryUnit).toBeNull();
  });

  it('usa o lote privado e não aplica um balanço entregue depois do pregão', () => {
    const batch = marketBatch({ 'WEG S.A.': 160_000_000_000, 'VALE S.A.': null });
    expect(hasMarketCaps(batch, base.manifest.asOf)).toBe(true);
    expect(hasMarketCaps(batch, '2020-01-01')).toBe(false);
    expect(hasMarketCaps(marketBatch({ 'WEG S.A.': null }), base.manifest.asOf)).toBe(false);
    const rows = buildMultiplesRows(accounts, { mode: 'automatic', batch }, {});
    expect(row(rows, 'WEG S.A.').measures.priceEarnings.value).toBeCloseTo(25.093, 3);
    expect(row(rows, 'VALE S.A.').marketCap).toBeNull();
    const early = { ...batch, tradeDate: '2026-01-05' };
    expect(
      row(buildMultiplesRows(accounts, { mode: 'automatic', batch: early }, {}), 'WEG S.A.')
        .marketCap,
    ).toBeNull();
  });

  it('recusa valor de mercado inválido no lote', () => {
    for (const cap of [0, -1, Infinity])
      expect(() => marketBatch({ 'WEG S.A.': cap })).toThrow('Lote de rendimento');
  });

  it('ordena com as lacunas sempre no fim', () => {
    const batch = marketBatch({
      'WEG S.A.': 160e9,
      'VALE S.A.': 250e9,
      'LOJAS QUERO QUERO S.A.': 1e9,
    });
    const rows = buildMultiplesRows(accounts, { mode: 'automatic', batch }, {});
    for (const direction of ['ascending', 'descending'] as const) {
      const sorted = sortMultiplesRows(rows, { column: 'priceEarnings', direction });
      expect(sorted.slice(0, 2).map(({ name }) => name)).toEqual(
        direction === 'ascending' ? ['VALE S.A.', 'WEG S.A.'] : ['WEG S.A.', 'VALE S.A.'],
      );
      expect(sorted.slice(2).every(({ measures }) => measures.priceEarnings.value === null)).toBe(
        true,
      );
    }
    const quero = row(rows, 'LOJAS QUERO QUERO S.A.');
    expect(formatMeasure(quero.measures.priceEarnings, 'ratio')).toBe('Não se aplica');
    expect(quero.notice).toContain('FIDC');
  });

  it('exporta valores, lacunas e fonte para o Excel', () => {
    const rows = buildMultiplesRows(
      accounts,
      { mode: 'manual', unit: 'price' },
      { 'WEG S.A.': { price: '40' } },
    ).filter(({ name }) => name === 'WEG S.A.');
    const report = multiplesReport(rows, accounts, null, 'Informado', []);
    const [sheet] = report.sheets;
    expect(sheet?.rows[0]).toHaveLength(sheet?.columns.length ?? 0);
    const cell = (label: string) =>
      sheet?.rows[0]?.[sheet.columns.findIndex((column) => column.label === label)];
    expect(cell('P/L')).toBeCloseTo(26.3207, 3);
    expect(cell('Receita líquida')).toBe(company('WEG S.A.').revenueBrl);
    expect(report.notes).toContainEqual(['Licença', 'ODbL-1.0']);
  });
});

describe('Contas dos últimos 12 meses', () => {
  const quarterly = () => {
    const input = trailingFrom2025();
    const weg = input.companies.find(({ name }) => name === 'WEG S.A.');
    if (!weg) throw new Error('WEG ausente.');
    const change = {
      startDate: '2025-10-01',
      filing: {
        form: 'ITR',
        referenceDate: '2026-09-30',
        receivedAt: '2026-10-21',
        version: 1,
        filingUrl: weg.filing?.filingUrl,
      },
      netIncomeBrl: 1_000_000_000,
      parts: { netIncomeBrl: { annual: 6e9, current: 1e9, prior: 6e9 } },
      restated: true,
      capitalGap: 'Balanço do ano anterior indisponível.',
    };
    return { input, weg: Object.assign(weg as object, change) as Record<string, unknown> };
  };

  it('usa 12 meses nos múltiplos e o exercício nos valores por ação', () => {
    const trailing = parseTrailingAccounts(quarterly().input);
    const batch = marketBatch({ 'WEG S.A.': 160e9 }, '2026-12-23');
    const [weg] = buildMultiplesRows(
      { annual: base, trailing },
      { mode: 'automatic', batch },
      {},
    ).filter(({ name }) => name === 'WEG S.A.');
    expect(weg?.measures.priceEarnings.value).toBe(160);
    expect(weg?.measures.earningsPerShare.value).toBeCloseTo(1.5197, 4);
    expect(weg?.alerts).toHaveLength(2);
    expect(weg && accountsPeriod(weg.accounts)).toBe('01/10/2025 a 30/09/2026');
    // O trimestre entregue depois do pregão ainda não era conhecido.
    const early = { ...batch, tradeDate: '2026-10-20' };
    expect(
      buildMultiplesRows({ annual: base, trailing }, { mode: 'automatic', batch: early }, {}).find(
        ({ name }) => name === 'WEG S.A.',
      )?.marketCap,
    ).toBeNull();
    expect(commonAccountsDate(trailing)).toBe('2025-12-31');
  });

  it('usa 12 meses em rentabilidade, margem e dívida, com a rentabilidade do ranking', () => {
    const trailing = parseTrailingAccounts(trailingWithWeg());
    const accounts = { annual: base, trailing };
    const rows = buildMultiplesRows(accounts, { mode: 'manual', unit: 'price' }, {});
    const weg = rows.find(({ name }) => name === 'WEG S.A.');
    if (!weg) throw new Error('WEG ausente.');
    // Refeito à mão com o ITR de 30/09/2026.
    expect(weg.measures.returnRate.value).toBeCloseTo(
      (7_884_487_000 * 0.66) / ((20_850_837_000 + 19_637_572_000) / 2),
      12,
    );
    expect(weg.measures.operatingMargin.value).toBeCloseTo(7_884_487 / 40_719_467, 12);
    expect(weg.measures.leverage.value).toBeCloseTo(-1_729_571 / 8_952_604, 12);
    expect(weg.measures.earningsPerShare.value).toBeCloseTo(1.5197, 4);
    // Sem ITR, o exercício continua valendo.
    const vale = rows.find(({ name }) => name === 'VALE S.A.');
    expect(vale?.measures.returnRate.value).toBe(company('VALE S.A.').returnRate);
    const columns = multiplesReport(rows, accounts, null, 'Informado', []).sheets[0]?.columns;
    expect(columns?.map(({ label }) => label)).toEqual(
      expect.arrayContaining(['ROIC ou ROE (12 meses)', 'Lucro por ação (2025)']),
    );
  });

  it('repete a rentabilidade e a dívida do ranking em todo o lote público', () => {
    const read = (name: string): unknown =>
      JSON.parse(readFileSync(`data/public/${name}.json`, 'utf8'));
    const trailing = parseTrailingAccounts(read('cvm-trailing-accounts'));
    const { rows: ranked } = buildFundamentalRanks(
      combineSnapshots(
        read('cvm-sector-comparison') as SectorComparisonSnapshot,
        read('cvm-sector-roic') as SectorRoicSnapshot,
      ),
      read('cvm-sector-leverage') as SectorLeverageSnapshot,
      null,
      null,
      trailing,
    );
    const rows = new Map(
      buildMultiplesRows(
        { annual: parseSectorMultiples(read('cvm-sector-multiples')), trailing },
        { mode: 'manual', unit: 'price' },
        {},
      ).map((entry) => [entry.name, entry.measures]),
    );
    expect(ranked.length).toBeGreaterThan(100);
    for (const { name, metric, profitability, leverage } of ranked) {
      const measures = rows.get(name);
      const compare = (value: number | null | undefined, expected: number | null) => {
        if (expected === null) expect(value, name).toBeNull();
        else expect(value, name).toBeCloseTo(expected, 9);
      };
      compare(measures?.returnRate.value, profitability);
      if (metric === 'ROIC') compare(measures?.leverage.value, leverage);
    }
  });

  it('recusa parcelas que não somam o valor, lacuna sem motivo e balanço futuro', () => {
    expect(() => parseTrailingAccounts(quarterly().input)).not.toThrow();
    for (const change of [
      { parts: { netIncomeBrl: { annual: 6e9, current: 1e9, prior: 5e9 } } },
      { equityBrl: null },
      { filing: null },
      { startDate: null },
    ]) {
      const { input, weg } = quarterly();
      Object.assign(weg, change);
      expect(() => parseTrailingAccounts(input)).toThrow('12 meses inválido');
    }
    const { input } = quarterly();
    input.manifest.cutoffDate = '2026-10-20';
    expect(() => parseTrailingAccounts(input)).toThrow('12 meses inválido');
  });

  it('publica um lote coerente com a base anual', () => {
    const read = (name: string): unknown =>
      JSON.parse(readFileSync(`data/public/${name}.json`, 'utf8'));
    const annual = parseSectorMultiples(read('cvm-sector-multiples'));
    const trailing = parseTrailingAccounts(read('cvm-trailing-accounts'));
    expect(trailing.manifest.asOf).toBe(annual.manifest.asOf);
    expect(trailing.companies.map(({ name }) => name)).toEqual(
      annual.companies.map(({ name }) => name),
    );
    const withIncome = trailing.companies.filter(({ netIncomeBrl }) => netIncomeBrl !== null);
    expect(withIncome.length / trailing.companies.length).toBeGreaterThan(0.8);
  });
});

describe('Mediana por setor', () => {
  const machines = 'Máquinas, Equipamentos, Veículos e Peças';
  const peers = base.companies.filter(({ sector }) => sectorGroup(sector) === machines);
  const rowsWith = (caps: Record<string, number>) =>
    buildMultiplesRows(accounts, { mode: 'automatic', batch: marketBatch(caps) }, {});
  const medians = (rows: ReturnType<typeof rowsWith>) =>
    sectorMedians(rows.map(({ company: { sector }, measures }) => ({ sector, measures })));

  it('junta a holding ao setor dela, com os nomes abreviados da CVM', () => {
    expect(sectorGroup('Emp. Adm. Part. - Energia Elétrica')).toBe('Energia Elétrica');
    expect(sectorGroup('Bancos')).toBe('Bancos');
    expect(peers.map(({ name }) => name)).toContain('WEG S.A.');
    // Uma abreviação nova da CVM criaria um setor isolado. Aqui ela aparece.
    const official = new Set(
      base.companies.map(({ sector }) => sector).filter((name) => !name.startsWith('Emp. Adm.')),
    );
    const alone = base.companies
      .map(({ sector }) => sectorGroup(sector))
      .filter((name) => !official.has(name));
    expect([...new Set(alone)].sort()).toEqual(['Intermediação Financeira', 'Sem Setor Principal']);
  });

  it('calcula a mediana só com os valores que existem e pede três empresas', () => {
    const measure = (value: number | null) =>
      value === null
        ? ({ status: 'notApplicable', value, reason: 'Lucro negativo ou zero.' } as const)
        : ({ status: 'ok', value, reason: null } as const);
    const summary = (values: (number | null)[]) =>
      sectorMedians(
        values.map((value) => ({
          sector: 'Bancos',
          measures: Object.fromEntries(
            multipleKeys.map((key) => [key, measure(value)]),
          ) as Parameters<typeof sectorMedians>[0][number]['measures'],
        })),
      ).get('Bancos')?.medians.priceEarnings;
    expect(summary([30, 5, null, 10])).toEqual({ value: 10, count: 3 });
    expect(summary([30, 5, 8, 10])).toEqual({ value: 9, count: 4 });
    expect(summary([30, 5, null])).toEqual({ value: null, count: 2 });
  });

  it('mostra a mediana ao lado da empresa e avisa quando há poucas', () => {
    const [priceEarnings] = multipleColumns;
    if (!priceEarnings) throw new Error('P/L ausente.');
    const positive = peers.filter(({ netIncomeBrl }) => (netIncomeBrl ?? 0) > 0);
    const caps = (count: number) =>
      Object.fromEntries(
        positive
          .slice(0, count)
          .map(({ name, netIncomeBrl }, index) => [name, (netIncomeBrl ?? 0) * (index + 1)]),
      );
    const check = (count: number) => {
      const rows = rowsWith(caps(count));
      const row = rows.find(({ name }) => name === positive[0]?.name);
      return row && peerMedian(medians(rows), row, priceEarnings);
    };
    expect(check(5)).toMatchObject({ text: '3,00×', count: 5, solid: true });
    expect(check(4)).toMatchObject({ text: '2,50×', count: 4, solid: false });
    expect(check(2)).toBeNull();
  });

  it('publica o arquivo por setor com a contagem de empresas', () => {
    const caps = Object.fromEntries(base.companies.map(({ name }) => [name, 50e9]));
    const dataset = sectorDataset(marketFile(caps), trailingFrom2025(), readBase());
    const banks = dataset.setores.find(({ setor }) => setor === 'Bancos');
    expect(banks?.p_l).toBeGreaterThan(0);
    expect(banks).toMatchObject({ ev_ebitda: null, ev_ebitda_empresas: 0 });
    expect(dataset.setores.reduce((sum, { empresas }) => sum + Number(empresas), 0)).toBe(
      base.companies.length,
    );
    for (const row of dataset.setores)
      expect(Object.keys(row)).toEqual(Object.keys(dataset.campos));
    const prices = priceDataset(marketFile(caps), trailingFrom2025(), readBase(), costs);
    const sectors = new Set(dataset.setores.map(({ setor }) => setor));
    expect(prices.empresas.every(({ setor }) => sectors.has(setor))).toBe(true);
  });
});

describe('Arquivo público por empresa', () => {
  const dataset = companyDataset(readBase(), readCvm2025('cvm-sector-margins'));

  it('traz uma linha por empresa, com fonte, data e motivo de cada lacuna', () => {
    expect(dataset.empresas).toHaveLength(base.companies.length);
    expect(dataset.licenca.nome).toBe('ODbL-1.0');
    const weg = dataset.empresas.find(({ empresa }) => empresa === 'WEG S.A.');
    expect(weg).toMatchObject({
      grupo: 'ROIC',
      data_base: '2025-12-31',
      lucro_controladores: 6_376_219_000,
      acoes_em_circulacao: 4_195_695_973,
      lacunas: {},
    });
    expect(weg?.documento_cvm).toMatch(/^https:\/\/www\.rad\.cvm\.gov\.br\//);
    const bradsaude = dataset.empresas.find(({ empresa }) => empresa === 'BRADSAÚDE S.A.');
    expect(bradsaude?.lucro_controladores).toBeNull();
    expect(bradsaude?.lacunas.lucro_controladores).toContain('Odontoprev');
    for (const row of dataset.empresas) {
      expect(Object.keys(row)).toEqual(Object.keys(dataset.campos));
      for (const field of Object.keys(row.lacunas)) expect(row).toHaveProperty(field, null);
    }
  });

  it('não publica preço, valor de mercado nem múltiplo de preço', () => {
    const names = Object.keys(dataset.campos).join(' ');
    expect(names).not.toMatch(/preco|mercado|p_l|p_vp|ev_|yield|ticker/);
  });

  it('gera um CSV com o mesmo conteúdo', () => {
    const lines = datasetCsv(dataset).trimEnd().split('\n');
    expect(lines).toHaveLength(base.companies.length + 1);
    expect(lines[0]).toBe(Object.keys(dataset.campos).join(','));
    const weg = lines.find((line) => line.startsWith('WEG S.A.,ROIC,'));
    expect(weg).toContain(',6376219000,17417185000,');
    expect(lines.some((line) => line.startsWith('"B3 S.A. - BRASIL, BOLSA, BALCÃO",'))).toBe(true);
  });
});

describe('Arquivo público de preços', () => {
  const valuation = { metric: null, value: null, accounting: null, reason: 'Sem preço no teste.' };
  const market = {
    manifest: {
      schemaVersion: '1.0.0',
      valuationMethodologyVersion: 'market-yields-dfp.v1',
      tradeDate: '2026-12-23',
      selectionAsOf: base.manifest.asOf,
    },
    companies: [
      {
        name: 'WEG S.A.',
        ticker: 'WEGE3',
        closePriceBrl: 40,
        marketCapBrl: 63_762_190_000,
        valuation,
      },
      { name: 'VALE S.A.', marketCapBrl: null, valuation },
    ],
  };

  it('traz preço, múltiplos e o motivo de cada lacuna', () => {
    const dataset = priceDataset(market, trailingFrom2025(), readBase(), costs);
    expect(dataset.pregao).toBe('2026-12-23');
    const row = (name: string) => dataset.empresas.find(({ empresa }) => empresa === name);
    expect(row('WEG S.A.')).toMatchObject({
      codigo: 'WEGE3',
      preco: 40,
      p_l: 10,
      contas_ate: '2025-12-31',
      lucro_12m: 6_376_219_000,
      lacunas: {},
    });
    expect(row('VALE S.A.')).toMatchObject({
      valor_de_mercado: null,
      p_l: null,
      lacunas: { valor_de_mercado: 'Sem preço no teste.' },
    });
    for (const entry of dataset.empresas)
      expect(Object.keys(entry)).toEqual(Object.keys(dataset.campos));
    expect(datasetCsv(dataset).split('\n')[0]).toBe(Object.keys(dataset.campos).join(','));
  });

  it('traz os indicadores de 12 meses da página, no fim das colunas', () => {
    const dataset = priceDataset(market, trailingWithWeg(), readBase(), costs);
    const row = (name: string) => dataset.empresas.find(({ empresa }) => empresa === name);
    const weg = row('WEG S.A.');
    expect(weg?.contas_ate).toBe('2026-09-30');
    expect(weg?.roic_12m).toBeCloseTo(
      (7_884_487_000 * 0.66) / ((20_850_837_000 + 19_637_572_000) / 2),
      12,
    );
    expect(weg?.roe_12m).toBeNull();
    expect(weg?.margem_ebit_12m).toBeCloseTo(7_884_487 / 40_719_467, 12);
    expect(weg?.divida_liquida_ebitda_12m).toBeCloseTo(-1_729_571 / 8_952_604, 12);
    const bank = row('ITAU UNIBANCO HOLDING S.A.');
    expect(bank?.roe_12m).toBe(company('ITAU UNIBANCO HOLDING S.A.').returnRate);
    expect(bank?.lacunas.margem_ebit_12m).toBe('Sem uso em bancos e seguradoras.');
    const [header = ''] = datasetCsv(dataset).split('\n');
    expect(header).toMatch(
      /,lacunas,roic_12m,roe_12m,margem_ebit_12m,divida_liquida_ebitda_12m,beta,custo_capital_proprio,wacc,retorno_menos_custo_capital$/,
    );
    expect(weg?.wacc).toBeCloseTo(0.16297, 6);
    expect(weg?.retorno_menos_custo_capital).toBeCloseTo((weg?.roic_12m ?? 0) - 0.16297, 6);
    expect(bank).toMatchObject({ wacc: null, custo_capital_proprio: 0.197943 });
    expect(bank?.lacunas.wacc).toBe('Sem uso em bancos e seguradoras.');
    expect(row('NATURA COSMÉTICOS S.A.')?.lacunas.beta).toContain('104 semanas');
    expect(dataset.custo_do_capital).toMatchObject({ premio_de_risco: 0.0747, cdi: 0.1365 });
  });

  it('recusa preços de outra seleção', () => {
    const other = { ...market, manifest: { ...market.manifest, selectionAsOf: '2025-11-18' } };
    expect(() => priceDataset(other, trailingFrom2025(), readBase(), costs)).toThrow(
      'seleções diferentes',
    );
  });
});
