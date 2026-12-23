import {
  parseSectorLeverage,
  parseSectorReinvestment,
  parseSectorRoicComparison,
} from '@moat/data-contracts';
import { describe, expect, it } from 'vitest';
import {
  buildAutomaticDcfBase,
  evaluateAutomaticValuation,
  type AutomaticValuationBase,
} from '../apps/web/src/features/valuation/automaticValuation';
import { buildAutomaticValuationReport } from '../apps/web/src/features/valuation/automaticValuationReport';
import {
  valuationMeasures,
  valuationNotes,
} from '../apps/web/src/features/valuation/automaticValuationSummary';
import { readCvm2025 } from './fixtures/annual-cvm-2025';

const reference = { referenceDate: '2025-12-31', filingUrl: 'https://example.test/dfp' };
const dcf = {
  ...reference,
  model: 'dcf',
  nopatBrl: 120,
  depreciationBrl: 15,
  capexBrl: 30,
  workingCapitalChangeBrl: 5,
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
    [{ ...dcf, capexBrl: 200 }, 0.04, 0.12, -476.29487054236, 'fluxo do exercício positivo'],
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

  it('combina as contas de uma mesma DFP e preserva caixa líquido e liberação de capital de giro', () => {
    const { company, roic, leverage, reinvestment } = sources();
    const result = buildAutomaticDcfBase(company, 2025, roic.manifest, leverage, reinvestment);
    if (result.status !== 'ready') throw new Error(result.reason);
    expect(result.base).toMatchObject({
      referenceDate: '2025-12-31',
      filingUrl: expect.stringContaining('NumeroSequencialDocumento=155236'),
      nopatBrl: 1_015_977_600,
      depreciationBrl: 634_825_000,
      capexBrl: 128_137_000,
      workingCapitalChangeBrl: -15_022_000,
      netDebtBrl: -60_570_000,
    });
    const valuation = evaluateAutomaticValuation(result.base, 0.04, 0.12);
    expect(valuation).toMatchObject({ status: 'ready', baseFlow: 1_537_687_600 });
    if (valuation.status !== 'ready' || valuation.enterpriseValue === null)
      throw new Error('EV ausente.');
    expect(valuation.equityValue).toBe(valuation.enterpriseValue + 60_570_000);
  });

  it('reaproveita CAPEX segregado e D&A documentada, inclusive com EBITDA não positivo', () => {
    const { roic, leverage, reinvestment } = sources();
    const cases = [
      ['AMBEV S.A.', 16_906_925_760],
      ['CYRELA BRAZIL REALTY S.A.EMPREEND E PART', -899_457_540],
      ['TUPY S.A.', 200_511_540],
      ['VALE S.A.', 7_227_540_000],
      ['B3 S.A. - BRASIL, BOLSA, BALCÃO', 4_425_259_420],
      ['C&A MODAS S.A.', -12_236_660],
      ['LAVVI EMPREENDIMENTOS IMOBILIÁRIOS S.A.', -434_962_740],
      ['SLC AGRICOLA S.A.', 687_030_720],
      ['TEGMA GESTAO LOGISTICA S.A.', 143_106_440],
      ['CONSTRUTORA TENDA S.A.', -225_741_000],
      ['EMBRAER S.A.', 1_866_098_240],
      ['JSL S.A.', 1_053_887_620],
      ['MÉLIUZ S.A.', -371_790_960],
      ['INTELBRAS S.A. IND. DE TELECOMUNICAÇÃO ELETRÔNICA BRASILEIRA', 489_279_320],
      ['VALID SOLUÇÕES S.A.', 251_150_980],
      ['LWSA S/A', -248_089_940],
      ['USINAS SID DE MINAS GERAIS S.A.-USIMINAS', 454_023_240],
      ['CIA SANEAMENTO DE MINAS GERAIS-COPASA MG', 1_369_489_940],
      ['GERDAU S.A.', 730_243_880],
      ['METALURGICA GERDAU S.A.', 722_858_480],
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
      expect(result.baseFlow, name).toBe(expectedFlow);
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
    expect(valuationNotes(dcf, ready(dcf)).notes.join(' ')).toContain('Frota, ativos de contrato');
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
      { value: cdi, provenance },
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
    expect(sheets[1]?.rows).toContainEqual(['Variação do capital de giro', -121]);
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
