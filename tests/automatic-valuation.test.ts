import { readFileSync } from 'node:fs';
import {
  parseCostOfCapital,
  parseSectorComparison,
  parseSectorLeverage,
  parseSectorReinvestment,
  parseSectorRoicComparison,
} from '@moat/data-contracts';
import { describe, expect, it } from 'vitest';
import {
  buildAutomaticDcfBase,
  baseFlow,
  evaluateAutomaticValuation,
  type AutomaticValuationBase,
} from '../apps/web/src/features/valuation/automaticValuation';
import { capitalDiscount, type Discount } from '../apps/web/src/features/valuation/discount';
import { buildAutomaticValuationReport } from '../apps/web/src/features/valuation/automaticValuationReport';
import {
  valuationMeasures,
  valuationNotes,
} from '../apps/web/src/features/valuation/automaticValuationSummary';
import {
  buildGrowthRows,
  growthReport,
  growthText,
  realGrowthText,
} from '../apps/web/src/features/valuation/impliedGrowth';
import { combineSnapshots } from '../apps/web/src/features/company/companyQualityData';
import { impliedGrowth } from '../apps/web/src/shared/analytics/valuation';
import { readCvm2025 } from './fixtures/annual-cvm-2025';

const reference = { referenceDate: '2025-12-31', filingUrl: 'https://example.test/dfp' };
const dcf = {
  ...reference,
  model: 'dcf',
  nopatBrl: 120,
  depreciationBrl: 25,
  capexBrl: 35,
  workingCapitalChangeBrl: 10,
  netDebtBrl: 200,
} satisfies AutomaticValuationBase;
const ddm = { ...reference, model: 'ddm', dividendsJcpBrl: 100 } satisfies AutomaticValuationBase;

function sources() {
  const roic = parseSectorRoicComparison(readCvm2025('cvm-sector-roic'));
  const leverage = parseSectorLeverage(readCvm2025('cvm-sector-leverage'));
  const reinvestment = parseSectorReinvestment(readCvm2025('cvm-sector-reinvestment'));
  const issuer = roic.companies.find(({ name }) => name === 'ALLOS S.A.');
  if (!issuer) throw new Error('Companhia ausente na amostra.');
  const company = { ...issuer, metric: 'ROIC' as const };
  return { company, roic, leverage, reinvestment };
}

describe('Valuation automático', () => {
  it('reajusta os dez fluxos pelo IPCA e desconta os fluxos e a perpetuidade pelo CDI', () => {
    const result = evaluateAutomaticValuation(dcf, 0.04, 0.12);
    if (result.status !== 'ready') throw new Error(result.reason);
    expect(result.baseFlow).toBe(100);
    expect(result.years).toHaveLength(10);
    expect(result.years[0]).toEqual({ year: 1, flow: 104, presentValue: 104 / 1.12 });
    expect(result.years[9]?.flow).toBeCloseTo(148.0244284918344, 9);
    expect(result.presentYears).toBeCloseTo(680.4212436319482, 9);
    expect(result.terminal).toBeCloseTo(1924.317570393847, 9);
    expect(result.presentTerminal).toBeCloseTo(619.5787563680518, 9);
    expect(result.enterpriseValue).toBeCloseTo(1300, 9);
    expect(result.equityValue).toBeCloseTo(1100, 9);
  });

  it('usa os proventos realizados no DDM e preserva EV quando falta dívida líquida no DCF', () => {
    const bank = evaluateAutomaticValuation(ddm, 0.04, 0.12);
    const operating = evaluateAutomaticValuation({ ...dcf, netDebtBrl: null }, 0.04, 0.12);
    if (bank.status !== 'ready' || operating.status !== 'ready')
      throw new Error('Cálculo ausente.');
    expect(bank.baseFlow).toBe(ddm.dividendsJcpBrl);
    expect(bank.enterpriseValue).toBeNull();
    expect(bank.equityValue).toBeCloseTo(1300, 9);
    expect(operating.enterpriseValue).toBeCloseTo(1300, 9);
    expect(operating.equityValue).toBeNull();
  });

  it.each([
    [dcf, 0.12, 0.12, 1000, 'CDI superior ao IPCA'],
    [dcf, 0.04, 0.03, 1054.983955671297, 'CDI superior ao IPCA'],
    [{ ...dcf, capexBrl: 205 }, 0.04, 0.12, -476.29487054236, 'fluxo do exercício positivo'],
    [{ ...ddm, dividendsJcpBrl: 0 }, 0.04, 0.12, 0, 'fluxo do exercício positivo'],
  ] as const)(
    'separa fluxos explícitos de perpetuidade indisponível',
    (base, ipca, cdi, present, reason) => {
      const result = evaluateAutomaticValuation(base, ipca, cdi);
      if (result.status !== 'ready') throw new Error(result.reason);
      expect(result.years).toHaveLength(10);
      expect(result.presentYears).toBeCloseTo(present, 5);
      expect(result).toMatchObject({
        terminal: null,
        presentTerminal: null,
        enterpriseValue: null,
        equityValue: null,
        terminalReason: expect.stringContaining(reason),
      });
    },
  );

  it('indica a fonte ou a taxa ausente sem substituir por zero', () => {
    expect(evaluateAutomaticValuation(null, 0.04, 0.12)).toMatchObject({
      status: 'unavailable',
      reason: expect.stringContaining('Fluxo de caixa'),
    });
    expect(evaluateAutomaticValuation(dcf, null, 0.12)).toMatchObject({
      status: 'unavailable',
      reason: expect.stringContaining('IPCA'),
    });
    expect(evaluateAutomaticValuation(dcf, 0.04, null)).toMatchObject({
      status: 'unavailable',
      reason: expect.stringContaining('CDI'),
    });
  });

  it('combina as contas de uma mesma DFP e usa a média do capital de giro', () => {
    const { company, roic, leverage, reinvestment } = sources();
    const result = buildAutomaticDcfBase(company, 2025, roic.manifest, leverage, reinvestment);
    if (result.status !== 'ready') throw new Error(result.reason);
    expect(result.base).toMatchObject({
      referenceDate: '2025-12-31',
      filingUrl: expect.stringContaining('NumeroSequencialDocumento=155236'),
      nopatBrl: 1_015_977_600,
      depreciationBrl: 634_825_000,
      capexBrl: 514_218_000,
      separateCapex: [{ label: 'propriedades para investimento', amountBrl: 386_081_000 }],
      workingCapitalChangeBrl: 18_119_000,
      netDebtBrl: 5_818_740_000,
    });
    if (result.base.model !== 'dcf') throw new Error('Modelo inesperado.');
    expect(result.base.worksOutsideCapex).toBeUndefined();
    expect(
      result.base.workingCapitalYears?.map(({ year, changeBrl }) => [year, changeBrl]),
    ).toEqual([
      [2021, 69_131_000],
      [2022, -79_677_000],
      [2023, 268_830_000],
      [2024, -152_667_000],
      [2025, -15_022_000],
    ]);
    const valuation = evaluateAutomaticValuation(result.base, 0.04, 0.12);
    expect(valuation).toMatchObject({ status: 'ready', baseFlow: 1_118_465_600 });
    if (valuation.status !== 'ready' || valuation.enterpriseValue === null)
      throw new Error('EV ausente.');
    expect(valuation.equityValue).toBe(valuation.enterpriseValue - 5_818_740_000);
  });

  it('reaproveita CAPEX segregado e D&A documentada, inclusive com EBITDA não positivo', () => {
    const { roic, leverage, reinvestment } = sources();
    const cases = [
      ['AMBEV S.A.', 17_156_177_560],
      ['CYRELA BRAZIL REALTY S.A.EMPREEND E PART', -272_288_540],
      ['TUPY S.A.', -441_836_260],
      ['VALE S.A.', 8_246_878_600],
      ['B3 S.A. - BRASIL, BOLSA, BALCÃO', 4_473_666_420],
      ['C&A MODAS S.A.', 356_526_740],
      ['LAVVI EMPREENDIMENTOS IMOBILIÁRIOS S.A.', -102_226_540],
      ['SLC AGRICOLA S.A.', 344_953_720],
      ['TEGMA GESTAO LOGISTICA S.A.', 118_267_640],
      ['CONSTRUTORA TENDA S.A.', 76_318_200],
      ['EMBRAER S.A.', 577_976_440],
      ['JSL S.A.', 1_256_070_220],
      ['MÉLIUZ S.A.', -340_528_360],
      ['INTELBRAS S.A. IND. DE TELECOMUNICAÇÃO ELETRÔNICA BRASILEIRA', 71_105_320],
      ['VALID SOLUÇÕES S.A.', 172_517_580],
      ['LWSA S/A', -246_825_540],
      ['USINAS SID DE MINAS GERAIS S.A.-USIMINAS', -1_205_360_960],
      ['CIA SANEAMENTO DE MINAS GERAIS-COPASA MG', -522_338_660],
      ['GERDAU S.A.', -2_114_134_320],
      ['METALURGICA GERDAU S.A.', -2_121_527_320],
    ] as const;

    for (const [name, expectedFlow] of cases) {
      const company = roic.companies.find((entry) => entry.name === name);
      if (!company) throw new Error(`Companhia ausente na amostra: ${name}.`);
      const input = buildAutomaticDcfBase(
        { ...company, metric: 'ROIC' },
        2025,
        roic.manifest,
        leverage,
        reinvestment,
      );
      if (input.status !== 'ready') throw new Error(`${name} — ${input.reason}`);
      const result = evaluateAutomaticValuation(input.base, 0.04, 0.12);
      if (result.status !== 'ready') throw new Error(`${name} — ${result.reason}`);
      expect(result.baseFlow, name).toBeCloseTo(expectedFlow, 3);
      expect(result.years).toHaveLength(10);
      expect(result.equityValue !== null, name).toBe(expectedFlow > 0);
    }

    for (const name of ['LWSA S/A', 'USINAS SID DE MINAS GERAIS S.A.-USIMINAS']) {
      expect(leverage.companies.find((entry) => entry.name === name)?.value).toBeNull();
    }
  });

  it('recusa contas de outro exercício, arquivo, seleção, emissor ou versão da DFP', () => {
    const { company, roic, leverage, reinvestment } = sources();
    const otherYear = buildAutomaticDcfBase(company, 2024, roic.manifest, leverage, reinvestment);
    expect(otherYear).toMatchObject({ status: 'unavailable' });
    const anotherFile = structuredClone(reinvestment);
    anotherFile.manifest.archive.sha256 = '0'.repeat(64);
    const anotherSelection = structuredClone(reinvestment);
    anotherSelection.manifest.asOf = '2026-11-17';
    const anotherIssuer = structuredClone(reinvestment);
    anotherIssuer.companies = anotherIssuer.companies.filter(({ name }) => name !== company.name);
    const anotherVersion = structuredClone(reinvestment);
    const entry = anotherVersion.companies.find(({ name }) => name === company.name);
    if (!entry?.filing) throw new Error('DFP ausente.');
    entry.filing.version += 1;
    for (const mismatch of [anotherFile, anotherSelection, anotherIssuer, anotherVersion]) {
      expect(buildAutomaticDcfBase(company, 2025, roic.manifest, leverage, mismatch)).toMatchObject(
        { status: 'unavailable' },
      );
    }
  });
});

function ready(base: AutomaticValuationBase, ipca = 0.04, cdi = 0.12) {
  const result = evaluateAutomaticValuation(base, ipca, cdi);
  if (result.status !== 'ready') throw new Error(result.reason);
  return result;
}

describe('Avisos do Valuation automático', () => {
  const alerts = (base: AutomaticValuationBase) => valuationNotes(base, ready(base)).alerts;

  it('avisa do capital de giro só quando a variação supera o NOPAT em módulo', () => {
    expect(alerts({ ...dcf, workingCapitalChangeBrl: 120 })).toEqual([]);
    expect(alerts({ ...dcf, workingCapitalChangeBrl: -121 })).toEqual([
      expect.stringMatching(/^Capital de giro.*alta demais\.$/),
    ]);
    expect(alerts({ ...dcf, workingCapitalChangeBrl: 121 })).toEqual([
      expect.stringMatching(/^Capital de giro.*baixa demais\.$/),
    ]);
    expect(alerts({ ...dcf, nopatBrl: -10, workingCapitalChangeBrl: -9 })).toEqual([]);
  });

  it('destaca CAPEX abaixo de 35% da D&A e mantém o texto geral nos demais', () => {
    expect(alerts({ ...dcf, depreciationBrl: 100, capexBrl: 35 })).toEqual([]);
    expect(alerts({ ...dcf, depreciationBrl: 100, capexBrl: 34 })).toEqual([
      expect.stringMatching(/^CAPEX baixo: equivale a 34,0%.*não foi confirmada\.$/),
    ]);
    expect(alerts({ ...dcf, depreciationBrl: 0, capexBrl: 0 })).toEqual([]);
    expect(valuationNotes(dcf, ready(dcf)).notes.join(' ')).toContain('ativos de contrato');
  });

  it('avisa de CAPEX alto, obras fora da conta e histórico de giro incompleto', () => {
    expect(alerts({ ...dcf, depreciationBrl: 100, capexBrl: 150 })).toEqual([]);
    expect(alerts({ ...dcf, depreciationBrl: 100, capexBrl: 151 })).toEqual([
      expect.stringMatching(/^CAPEX alto: equivale a 151,0%.*baixa demais\.$/),
    ]);
    expect(alerts({ ...dcf, leaseDepreciationBrl: 50 })[0]).toContain('não desconta o pagamento');
    expect(alerts({ ...dcf, worksOutsideCapex: true })).toEqual([
      expect.stringMatching(/^Obras de transmissão fora do CAPEX.*alta demais\.$/),
    ]);
    const workingCapitalYears = [2021, 2022, 2023, 2024, 2025].map((year) => ({
      year,
      changeBrl: 10,
      filingUrl: reference.filingUrl,
    }));
    expect(alerts({ ...dcf, workingCapitalYears })).toEqual([]);
    expect(alerts({ ...dcf, workingCapitalYears: workingCapitalYears.slice(3) })).toEqual([
      expect.stringContaining('2 de 5 exercícios (2024, 2025)'),
    ]);
  });

  it('usa os exercícios disponíveis e marca as transmissoras nos dados de 2025', () => {
    const { roic, leverage, reinvestment } = sources();
    const base = (name: string) => {
      const company = roic.companies.find((entry) => entry.name === name);
      if (!company) throw new Error(`Companhia ausente: ${name}`);
      const built = buildAutomaticDcfBase(
        { ...company, metric: 'ROIC' },
        2025,
        roic.manifest,
        leverage,
        reinvestment,
      );
      if (built.status !== 'ready' || built.base.model !== 'dcf') throw new Error(name);
      return built.base;
    };
    expect(base('TIM S.A.').workingCapitalYears?.map(({ year }) => year)).toEqual([
      2022, 2023, 2024, 2025,
    ]);
    expect(base('ISA ENERGIA BRASIL').worksOutsideCapex).toBe(true);
    expect(base('CPFL ENERGIA S.A.').worksOutsideCapex).toBeUndefined();
    // Localiza: outros ativos e intangível, mais a frota comprada menos o valor contábil da vendida.
    const localiza = reinvestment.companies.find(({ name }) => name === 'LOCALIZA RENT A CAR S.A.');
    const fleet = localiza?.inputs?.accounts.filter(({ key }) => key.startsWith('fleet')) ?? [];
    expect(fleet).toHaveLength(3);
    const fleetCapex = -fleet.reduce((sum, { amountBrl }) => sum + amountBrl, 0);
    expect(base('LOCALIZA RENT A CAR S.A.').separateCapex?.[0]?.amountBrl).toBe(fleetCapex);
    expect(Math.round(fleetCapex / 1e6)).toBe(6104);
  });

  it('explica o patrimônio negativo e informa a data-base e os minoritários', () => {
    expect(alerts({ ...dcf, netDebtBrl: 1301 })).toEqual([
      expect.stringContaining('a dívida líquida supera o valor estimado da firma'),
    ]);
    const { notes } = valuationNotes(dcf, ready(dcf));
    expect(notes.join(' ')).toMatch(/data do balanço, 31\/12\/2025\..*acionistas minoritários/);
    const withoutDebt = { ...dcf, netDebtBrl: null };
    expect(valuationNotes(withoutDebt, ready(withoutDebt)).notes.join(' ')).not.toMatch(
      /dívida líquida é|minoritários/,
    );
    expect(valuationNotes(ddm, ready(ddm)).notes.join(' ')).not.toMatch(/CAPEX|minoritários/);
  });

  it('mostra o peso da perpetuidade só quando ela existe', () => {
    const weight = (cdi: number) =>
      valuationMeasures(dcf, ready(dcf, 0.04, cdi)).find(({ label }) => label.startsWith('Peso'));
    expect(weight(0.12)?.value).toBeCloseTo(619.5787563680518 / 1300, 12);
    expect(weight(0.04)).toBeUndefined();
  });
});

describe('Excel do Valuation automático', () => {
  const provenance = {
    source: 'Banco Central do Brasil',
    referenceDate: '2025-11-26',
    retrievedAt: '2025-11-27T12:00:00.000Z',
    publishedAt: null,
    methodologyVersion: 'teste.v1',
    qualityStatus: 'validated',
  } as const;
  const report = (base: AutomaticValuationBase, ipca: number, cdi: number) =>
    buildAutomaticValuationReport(
      'Companhia de teste',
      base,
      ready(base, ipca, cdi),
      { value: ipca, provenance },
      { kind: 'cdi', name: 'CDI', value: cdi, rate: { value: cdi, provenance } },
    );

  it('grava os números sem arredondar, com taxas, fonte, data-base e avisos', () => {
    const base = { ...dcf, workingCapitalChangeBrl: -121 };
    const result = ready(base);
    const { sheets, notes } = report(base, 0.04, 0.12);
    expect(sheets.map(({ name }) => name)).toEqual([
      'Resultado',
      'Contas da DFP',
      'Projeções anuais',
      'Taxas',
    ]);
    expect(sheets[0]?.rows[0]).toEqual([
      'Valor estimado do patrimônio',
      result.equityValue,
      null,
      null,
    ]);
    expect(sheets[1]?.rows).toContainEqual(['Variação média do capital de giro', -121]);
    expect(sheets[2]?.rows).toEqual(
      result.years.map(({ year, flow, presentValue }) => [year, flow, presentValue]),
    );
    expect(sheets[3]?.rows.map((row) => row[1])).toEqual([0.04, 0.12]);
    expect(notes).toContainEqual(['Data-base da DFP', new Date('2025-12-31')]);
    expect(notes).toContainEqual(['DFP na CVM', reference.filingUrl]);
    expect(notes).toContainEqual(['Atenção', expect.stringContaining('Capital de giro')]);
  });

  it('deixa vazio o que falta e informa o motivo', () => {
    const { sheets } = report(ddm, 0.12, 0.12);
    const reason = 'A perpetuidade exige CDI superior ao IPCA.';
    expect(sheets.map(({ name }) => name)).not.toContain('Contas da DFP');
    expect(sheets[0]?.rows).toContainEqual(['Valor estimado do patrimônio', null, null, reason]);
    expect(sheets[0]?.rows).toContainEqual(['Valor presente da perpetuidade', null, null, reason]);
    expect(report({ ...dcf, netDebtBrl: null }, 0.04, 0.12).sheets[0]?.rows).toContainEqual([
      'Dívida líquida na DFP',
      null,
      null,
      'Dívida líquida indisponível na DFP.',
    ]);
  });
});

describe('Valuation pelo custo do capital', () => {
  const costs = parseCostOfCapital(
    JSON.parse(readFileSync('tests/fixtures/cost-of-capital-2026-12.json', 'utf8')),
  );
  const { asOf } = costs.manifest;
  const chosen = (name: string, metric: 'ROIC' | 'ROE' = 'ROIC'): Discount => {
    const discount = capitalDiscount({ name, metric }, costs, asOf);
    if (discount.value === null) throw new Error(discount.reason);
    return discount;
  };

  it('usa o WACC no DCF e o custo do capital próprio no DDM', () => {
    expect(chosen('WEG S.A.')).toMatchObject({ kind: 'wacc', name: 'WACC', value: 0.16297 });
    expect(chosen('ITAU UNIBANCO HOLDING S.A.', 'ROE')).toMatchObject({
      name: 'Custo do capital próprio',
      value: 0.197943,
    });
  });

  it('informa o motivo quando falta o custo, sem usar outra taxa', () => {
    const natura = { name: 'NATURA COSMÉTICOS S.A.', metric: 'ROIC' } as const;
    expect(capitalDiscount(natura, costs, asOf)).toEqual({
      name: 'WACC',
      value: null,
      reason: 'Menos de 104 semanas de negociação para medir o beta.',
    });
    const weg = { name: 'WEG S.A.', metric: 'ROIC' } as const;
    for (const missing of [
      capitalDiscount(weg, null, asOf),
      capitalDiscount(weg, costs, '2020-01-01'),
      capitalDiscount({ ...weg, name: 'Outra' }, costs, asOf),
      capitalDiscount({ ...weg, metric: 'ROE' }, costs, asOf),
    ])
      expect(missing).toMatchObject({ value: null, reason: 'Custo do capital indisponível.' });
  });

  it('nomeia a taxa escolhida nos motivos, nas notas e no Excel', () => {
    const blocked = evaluateAutomaticValuation(dcf, 0.17, 0.16, 'WACC');
    expect(blocked).toMatchObject({
      terminalReason: 'A perpetuidade exige WACC superior ao IPCA.',
    });

    const discount = chosen('WEG S.A.');
    const result = ready(dcf, 0.04, discount.value);
    expect(valuationNotes(dcf, result, discount).notes.join(' ')).toContain(
      'depende só do IPCA e do WACC da companhia',
    );
    const provenance = {
      source: 'Banco Central do Brasil',
      referenceDate: '2025-11-26',
      retrievedAt: '2025-11-27T12:00:00.000Z',
      publishedAt: null,
      methodologyVersion: 'teste.v1',
      qualityStatus: 'validated',
    } as const;
    const { sheets, notes } = buildAutomaticValuationReport(
      'WEG S.A.',
      dcf,
      result,
      { value: 0.04, provenance },
      discount,
    );
    const rates = sheets.find(({ name }) => name === 'Taxas')?.rows ?? [];
    expect(rates.map(([label]) => label)).toEqual([
      'IPCA de 12 meses',
      'WACC',
      'Custo do capital próprio',
      'Tesouro Prefixado',
      'Risco do país',
      'Prêmio de risco',
      'Custo da dívida após imposto',
    ]);
    expect(rates[1]?.[1]).toBe(0.16297);
    expect(JSON.stringify(notes)).not.toContain('CDI');
  });
});

describe('Crescimento embutido no preço', () => {
  const costs = parseCostOfCapital(
    JSON.parse(readFileSync('tests/fixtures/cost-of-capital-2026-12.json', 'utf8')),
  );
  const data = {
    comparison: combineSnapshots(
      parseSectorComparison(readCvm2025('cvm-sector-comparison')),
      parseSectorRoicComparison(readCvm2025('cvm-sector-roic')),
    ),
    leverage: parseSectorLeverage(readCvm2025('cvm-sector-leverage')),
    reinvestment: parseSectorReinvestment(readCvm2025('cvm-sector-reinvestment')),
    costs,
  };
  const { asOf } = data.comparison.roic;
  const market = (caps: Record<string, number | null>, selectionAsOf = asOf) => ({
    tradeDate: '2026-12-23',
    selectionAsOf,
    companies: Object.entries(caps).map(([name, marketCapBrl]) => ({
      name,
      ticker: 'TEST3',
      marketCapBrl,
      valuation: {
        metric: 'operatingYield' as const,
        value: null,
        accounting: null,
        reason: 'Sem uso no teste.',
      },
    })),
  });

  it.each([dcf, ddm])('volta ao valor de mercado quando o modelo usa o crescimento', (base) => {
    const debt = base.model === 'dcf' ? base.netDebtBrl : 0;
    for (const cap of [500, 1100, 9000]) {
      const growth = impliedGrowth(cap + debt, baseFlow(base), 0.16);
      if (growth === null) throw new Error('Crescimento ausente.');
      expect(ready(base, growth, 0.16).equityValue).toBeCloseTo(cap, 6);
    }
  });

  it('recusa valor ou fluxo que não seja positivo', () => {
    expect(impliedGrowth(1000, 0, 0.16)).toBeNull();
    expect(impliedGrowth(1000, -10, 0.16)).toBeNull();
    expect(impliedGrowth(0, 10, 0.16)).toBeNull();
    expect(impliedGrowth(1000, 200, 0.16)).toBeCloseTo(-0.04 / 1.2, 12);
  });

  it('usa o custo do capital e mantém quem fica fora com o motivo', () => {
    const { rows, gaps } = buildGrowthRows(
      data,
      market({
        'WEG S.A.': 197_580_000_000,
        'ITAU UNIBANCO HOLDING S.A.': 450_000_000_000,
        'NATURA COSMÉTICOS S.A.': 10_000_000_000,
        'TUPY S.A.': 2_000_000_000,
        'PETROLEO BRASILEIRO S.A. PETROBRAS': null,
      }),
      0.1365,
    );
    expect(rows.map(({ name }) => name)).toEqual(['WEG S.A.', 'ITAU UNIBANCO HOLDING S.A.']);
    expect(rows.length + gaps.length).toBe(data.comparison.companies.length);
    const [weg, itau] = rows;
    if (!weg || !itau) throw new Error('Linha ausente.');
    const value = weg.marketCapBrl + (weg.netDebtBrl ?? 0);
    expect(weg.rate).toEqual({ name: 'WACC', value: 0.16297 });
    expect((weg.flowBrl * (1 + weg.growth)) / (0.16297 - weg.growth) / value).toBeCloseTo(1, 9);
    expect(weg.growthWithCdi).toBeLessThan(weg.growth);
    expect(weg.warnings.map(({ label }) => label)).toEqual(['CAPEX alto']);
    expect(itau).toMatchObject({ netDebtBrl: null, flowBrl: 48_299_000_000, warnings: [] });
    expect(itau.rate.name).toBe('Custo do capital próprio');
    const reason = (name: string) => gaps.find((gap) => gap.name === name)?.reason;
    expect(reason('TUPY S.A.')).toBe('O fluxo de caixa do exercício não é positivo.');
    expect(reason('PETROLEO BRASILEIRO S.A. PETROBRAS')).toBe('Valor de mercado indisponível.');
    expect(reason('BRADSAÚDE S.A.')).toContain('outro perímetro');
  });

  it('não calcula com preços de outra seleção', () => {
    const { rows } = buildGrowthRows(data, market({ 'WEG S.A.': 1e11 }, '2020-01-01'), 0.1365);
    expect(rows).toEqual([]);
  });

  it('leva os números e os avisos para o texto e o Excel', () => {
    const { rows, gaps } = buildGrowthRows(data, market({ 'WEG S.A.': 197_580_000_000 }), null);
    const context = { tradeDate: '2026-12-23', ipca: 0.0482, source: 'Fonte: teste.' };
    const text = growthText(rows, { ...context, url: 'https://example.test' });
    expect(text).toMatch(/WEG S\.A\. \(TEST3\): 15,\d\d% \| WACC 16,30% \| Atenção: CAPEX alto/);
    const { sheets } = growthReport(rows, gaps, context);
    expect(sheets[0]?.rows[0]?.slice(0, 5)).toEqual([
      'WEG S.A.',
      'TEST3',
      rows[0]?.growth,
      expect.closeTo((1 + (rows[0]?.growth ?? 0)) / 1.0482 - 1, 12),
      null,
    ]);
    expect(sheets[1]?.rows).toHaveLength(gaps.length);
    expect(realGrowthText(0.0482, 0.0482)).toBe('0,00% ao ano acima da inflação');
    expect(realGrowthText(0.01, 0.0482)).toBe('3,64% ao ano abaixo da inflação');
    expect(realGrowthText(0.01, null)).toBeNull();
  });
});
