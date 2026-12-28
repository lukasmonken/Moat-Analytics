// @vitest-environment node
import { readFileSync } from 'node:fs';
import { parseSectorLeverage, parseSectorRoicComparison } from '@moat/data-contracts';
import { describe, expect, it } from 'vitest';
import { debtNotice, investmentsBesideDebt } from '../apps/web/src/shared/analytics/debtNotes';
import {
  formatRatio,
  matchesRatioRange,
  ratioRangeOptions,
} from '../apps/web/src/shared/analytics/ratios';
import { readCvm2025 } from './fixtures/annual-cvm-2025';

function snapshot() {
  const value: unknown = readCvm2025('cvm-sector-leverage');
  return parseSectorLeverage(value);
}

describe('Dívida líquida/EBITDA da CVM', () => {
  it('confere o exercício da DFC e mantém dívida líquida negativa e lacunas', () => {
    const { manifest, companies } = snapshot();
    expect(manifest.year).toBe(2025);
    expect(companies).toHaveLength(129);
    const vale = companies.find(({ name }) => name === 'VALE S.A.');
    expect(vale?.value).toBeCloseTo(1.27638762);
    expect(vale?.inputs).toMatchObject({
      ebitBrl: 31_969_000_000,
      depreciationBrl: 17_306_000_000,
      ebitdaBrl: 49_275_000_000,
      netDebtBrl: 62_894_000_000,
      depreciationAccount: { statement: 'DFC_MI', referenceDate: '2025-12-31' },
    });
    expect(companies.find(({ name }) => name === 'WEG S.A.')?.value).toBeCloseTo(-0.18951878);
    expect(companies.find(({ name }) => name === 'CAMIL ALIMENTOS S.A.')).toMatchObject({
      value: null,
      inputs: null,
      reason: expect.stringContaining('Encerramento fiscal'),
    });
  });

  it('rejeita razão alterada, EBITDA incompatível e contas fora do exercício', () => {
    const data = snapshot();
    const vale = data.companies.find(({ name }) => name === 'VALE S.A.');
    if (!vale?.inputs?.depreciationAccount || vale.value === null)
      throw new Error('Vale precisa de insumos no lote.');
    const { value, inputs } = vale;
    vale.value = 10;
    expect(() => parseSectorLeverage(data)).toThrow();
    vale.value = value;
    const { ebitdaBrl } = inputs;
    inputs.ebitdaBrl = 1;
    expect(() => parseSectorLeverage(data)).toThrow();
    inputs.ebitdaBrl = ebitdaBrl;
    vale.inputs.depreciationAccount.referenceDate = '2024-12-31';
    expect(() => parseSectorLeverage(data)).toThrow();
  });

  it('mostra as aplicações ao lado da dívida sem mudar o indicador', () => {
    const data = snapshot();
    const vale = data.companies.find(({ name }) => name === 'VALE S.A.');
    if (!vale?.inputs) throw new Error('Vale precisa de insumos no lote.');
    delete vale.inputs.shortTermInvestments;
    expect(investmentsBesideDebt(vale)).toBeNull();
    const account = {
      statement: 'BPA',
      code: '1.01.02',
      label: 'Aplicações Financeiras',
      referenceDate: '2025-12-31',
      amountBrl: 13_619_000_000,
    } as const;
    vale.inputs.shortTermInvestments = { ...account };
    expect(parseSectorLeverage(data)).toEqual(data);
    expect(vale.value).toBeCloseTo(1.27638762);
    expect(investmentsBesideDebt(vale)).toEqual({ amountBrl: 13_619_000_000, ratio: 1 });
    for (const change of [
      { amountBrl: -1 },
      { referenceDate: '2024-12-31' },
      { code: '1.01.01' },
    ]) {
      Object.assign(vale.inputs, { shortTermInvestments: { ...account, ...change } });
      expect(() => parseSectorLeverage(data)).toThrow();
    }
  });

  it('explica a dívida ajustada só na Quero-Quero e na Axia', () => {
    const names = snapshot().companies.map(({ name }) => name);
    expect(names.filter((name) => debtNotice(name))).toEqual([
      'AXIA ENERGIA S.A.',
      'LOJAS QUERO QUERO S.A.',
    ]);
    expect(debtNotice('LOJAS QUERO QUERO S.A.')).toContain('FIDC Verdecard');
    expect(debtNotice('AXIA ENERGIA S.A.')).toContain('empréstimo compulsório');
  });

  it('publica as duas dívidas com as contas de fora dos empréstimos', () => {
    const read = (name: string): unknown =>
      JSON.parse(readFileSync(`data/public/${name}.json`, 'utf8'));
    const leverage = parseSectorLeverage(read('cvm-sector-leverage'));
    const roic = parseSectorRoicComparison(read('cvm-sector-roic'));
    for (const { name, inputs } of leverage.companies) {
      const observation = roic.companies
        .find((company) => company.name === name)
        ?.observations.find(({ year }) => year === leverage.manifest.year);
      const others = observation?.inputs?.accounts.filter(({ key }) => key.includes('OtherDebt'));
      if (!observation?.inputs || !inputs) continue;
      expect(Boolean(others?.length), name).toBe(debtNotice(name) !== null);
      const total = observation.inputs.accounts
        .filter(({ key }) => /^closing(Short|Long|Other)/.test(key))
        .reduce((sum, { amountBrl }) => sum + amountBrl, 0);
      const cash = observation.inputs.accounts.find(({ key }) => key === 'closingCash');
      expect(inputs.netDebtBrl, name).toBe(total - (cash?.amountBrl ?? 0));
    }
  });

  it('valida duas contas irmãs e preserva os insumos quando EBITDA não é positivo', () => {
    const data = snapshot();
    const issuer = data.companies.find(({ name }) => name === 'VALE S.A.');
    const account = issuer?.inputs?.depreciationAccount;
    if (!issuer?.inputs || !account) throw new Error('Conta de depreciação ausente.');
    const amountBrl = issuer.inputs.depreciationBrl;
    data.manifest.methodologyVersion = 'net-debt-ebitda-dfp.v2';
    const components = [
      { ...account, label: 'Depreciação', code: '6.01.01.02', amountBrl: amountBrl - 500_000 },
      { ...account, label: 'Amortização', code: '6.01.01.03', amountBrl: 500_000 },
    ];
    issuer.inputs = {
      ebitBrl: -amountBrl,
      ebitdaBrl: 0,
      netDebtBrl: issuer.inputs.netDebtBrl,
      depreciationBrl: amountBrl,
      depreciationAccounts: components,
    };
    issuer.value = null;
    issuer.reason = 'EBITDA estimado não positivo.';
    expect(() => parseSectorLeverage(data)).not.toThrow();
    const [depreciation, amortization] = components;
    if (!depreciation || !amortization) throw new Error('Componentes de D&A ausentes.');
    amortization.amountBrl += 1;
    expect(() => parseSectorLeverage(data)).toThrow();
    amortization.amountBrl -= 1;
    amortization.code = depreciation.code;
    expect(() => parseSectorLeverage(data)).toThrow();
    amortization.code = '6.01.01.03';
    issuer.value = 0;
    expect(() => parseSectorLeverage(data)).toThrow();
  });

  it('formata o múltiplo em português e mostra dados ausentes', () => {
    expect(formatRatio(-0.3)).toBe('-0,30×');
    expect(formatRatio(null)).toBe('Indisponível');
    expect(formatRatio(null, { ebitdaBrl: -1 })).toBe('Não se aplica');
  });

  it('confere a DVA do exercício quando corrobora a conta de D&A da DFC', () => {
    const data = snapshot();
    const ca = data.companies.find(({ name }) => name === 'C&A MODAS S.A.');
    const confirmation = ca?.inputs?.depreciationDvaAccount;
    if (!confirmation) throw new Error('DVA da C&A ausente.');
    expect(ca.inputs?.depreciationBrl).toBe(344_612_000);
    expect(confirmation).toMatchObject({
      statement: 'DVA',
      code: '7.04.01',
      referenceDate: '2025-12-31',
      amountBrl: -344_612_000,
    });
    confirmation.amountBrl -= 1;
    expect(() => parseSectorLeverage(data)).toThrow();
  });

  it('confere pela DVA a soma das linhas de depreciação, com os aluguéis', () => {
    const data = snapshot();
    const ca = data.companies.find(({ name }) => name === 'C&A MODAS S.A.');
    const account = ca?.inputs?.depreciationAccount;
    if (!ca?.inputs || !account) throw new Error('Conta da C&A ausente.');
    const { ebitBrl, netDebtBrl } = ca.inputs;
    const { referenceDate } = account;
    const main = {
      statement: 'DVA' as const,
      code: '7.04.01' as const,
      label: 'Depreciação, Amortização e Exaustão',
      referenceDate,
      amountBrl: -344_612_000,
    };
    const other = {
      ...main,
      code: '7.04.02' as const,
      label: 'Outras',
      amountBrl: -375_701_000,
    };
    const confirmation = [main, other];
    ca.inputs = {
      ebitBrl,
      netDebtBrl,
      depreciationBrl: 720_312_000,
      ebitdaBrl: ebitBrl + 720_312_000,
      depreciationAccounts: [
        { ...account, code: '6.01.01.02', amountBrl: 344_612_000 },
        { ...account, code: '6.01.01.03', amountBrl: 375_700_000 },
      ],
      depreciationDvaAccounts: confirmation,
    };
    ca.value = netDebtBrl / ca.inputs.ebitdaBrl;
    expect(() => parseSectorLeverage(data)).not.toThrow();
    // Diferença acima de 1% entre as duas demonstrações.
    main.amountBrl += 10_000_000;
    expect(() => parseSectorLeverage(data)).toThrow();
    main.amountBrl -= 10_000_000;
    confirmation.reverse();
    expect(() => parseSectorLeverage(data)).toThrow();
  });

  it('rejeita uma perda de ativos que não concilia com a DFC da Ambev', () => {
    const data = snapshot();
    const ambev = data.companies.find(({ name }) => name === 'AMBEV S.A.');
    const evidence = ambev?.inputs?.depreciationImpairmentReconciliation;
    if (!evidence) throw new Error('Conciliação da Ambev ausente.');
    expect(evidence.combinedDfcAmountBrl).toBe(6_832_085_000);
    expect(evidence.impairmentDvaAccount.amountBrl).toBe(-435_217_000);
    evidence.impairmentDvaAccount.amountBrl += 1;
    expect(() => parseSectorLeverage(data)).toThrow();
  });
});

describe('Faixas de múltiplos', () => {
  it.each([
    [-1.25, 'negative'],
    [-0.01, 'negative'],
    [0, '0-1'],
    [0.999, '0-1'],
    [1, '1-2'],
    [2, '2-3'],
    [3, '3-4'],
    [4, '4-5'],
    [4.999, '4-5'],
    [5, '5-plus'],
    [20, '5-plus'],
    [null, 'unavailable'],
    [undefined, 'unavailable'],
    [Infinity, 'unavailable'],
    [NaN, 'unavailable'],
  ] as const)('classifica %s de forma exclusiva em %s', (value, expected) => {
    const matching = ratioRangeOptions
      .map((option) => option.value)
      .filter((range) => matchesRatioRange(value, range));
    expect(matching).toEqual(['all', expected]);
  });
});
