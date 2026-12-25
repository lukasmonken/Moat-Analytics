import {
  parseSectorComparison,
  parseSectorLeverage,
  parseSectorReinvestment,
  parseSectorRoicComparison,
  parseTrailingAccounts,
  type MarketYieldsSnapshot,
} from '@moat/data-contracts';
import { describe, expect, it } from 'vitest';
import { combineSnapshots } from '../apps/web/src/features/company/companyQualityData';
import {
  accountingFactors,
  buildFundamentalRanks,
  orderFundamentalRanks,
  rankPositions,
} from '../apps/web/src/features/ranking/fundamentalRanks';
import {
  accountsNote,
  formatRankingValue,
  priceYearNotice,
  rankingGapReason,
} from '../apps/web/src/features/ranking/rankingPresentation';
import {
  drawdownReport,
  fundamentalRankingReport,
} from '../apps/web/src/features/ranking/rankingReport';
import { rankRoicDrawdown } from '../apps/web/src/features/ranking/roicDrawdown';
import { readCvm2025, trailingFrom2025 } from './fixtures/annual-cvm-2025';

function sources() {
  const roe = parseSectorComparison(readCvm2025('cvm-sector-comparison'));
  const roic = parseSectorRoicComparison(readCvm2025('cvm-sector-roic'));
  const leverage = parseSectorLeverage(readCvm2025('cvm-sector-leverage'));
  const reinvestment = parseSectorReinvestment(readCvm2025('cvm-sector-reinvestment'));
  return { roe, roic, leverage, reinvestment, data: combineSnapshots(roe, roic) };
}

describe('Rankings de fundamentos', () => {
  it('anualiza NOPAT e lucro atribuível na janela de cinco exercícios', () => {
    const { data, leverage, reinvestment } = sources();
    const { rows, years } = buildFundamentalRanks(data, leverage, reinvestment);
    expect(years).toEqual([2021, 2022, 2023, 2024, 2025]);
    const weg = rows.find(({ name }) => name === 'WEG S.A.');
    expect(weg?.growth).toBeCloseTo(0.1776746624, 8);
    expect(weg?.growthBaseBrl).toBe(2_744_506_380);
    const itau = rows.find(({ name }) => name === 'ITAU UNIBANCO HOLDING S.A.');
    expect(itau?.growth).toBeGreaterThan(0);
    expect(itau?.metric).toBe('ROE');
    expect(itau?.score).toBeNull();
    const camil = rows.find(({ name }) => name === 'CAMIL ALIMENTOS S.A.');
    expect(camil).toMatchObject({ growth: null, score: null, validYears: 0 });
  });

  it('usa somente a amostra completa na pontuação e ordena alavancagem e drawdown do menor para o maior', () => {
    const { data, leverage, reinvestment } = sources();
    const { rows } = buildFundamentalRanks(data, leverage, reinvestment);
    const included = rows.filter(({ accountingScore }) => accountingScore !== null);
    expect(included.length).toBeGreaterThan(2);
    expect(rows.every(({ score }) => score === null)).toBe(true);
    expect(
      included.every((row) => row.validYears === 5 && row.leverage !== null && row.moat !== null),
    ).toBe(true);
    for (const row of included) {
      const expected =
        accountingFactors.reduce((total, factor) => total + (row.zScores[factor] ?? NaN), 0) / 5;
      expect(row.accountingScore).toBeCloseTo(expected, 10);
    }
    for (const factor of ['leverage', 'risk'] as const) {
      const ranked = orderFundamentalRanks(rows, factor).flatMap((row) => row[factor] ?? []);
      expect(ranked).toEqual([...ranked].sort((a, b) => a - b));
    }
    const withoutReinvestment = buildFundamentalRanks(data, leverage, null);
    expect(withoutReinvestment.rows.every(({ accountingScore }) => accountingScore === null)).toBe(
      true,
    );
  });

  it('zera o Z-score de um fator constante mesmo com arredondamento na média', () => {
    const { data, leverage, reinvestment } = sources();
    const constant = {
      ...leverage,
      companies: leverage.companies.map((company) => ({ ...company, value: 0.1 })),
    };
    const { rows } = buildFundamentalRanks(data, constant, reinvestment);
    const scores = rows.flatMap(({ zScores }) => zScores.leverage ?? []);
    expect(scores.length).toBeGreaterThan(100);
    expect(new Set(scores)).toEqual(new Set([0]));
  });

  it('só calcula a pontuação final com preço, usa métricas distintas e inclui os mesmos Z-scores exibidos', () => {
    const { data, leverage, reinvestment } = sources();
    const base = buildFundamentalRanks(data, leverage, reinvestment).rows;
    const corporates = base.filter(({ accountingScore }) => accountingScore !== null).slice(0, 2);
    const financials = base
      .filter(({ metric, growth }) => metric === 'ROE' && growth !== null)
      .slice(0, 2);
    const market: MarketYieldsSnapshot = {
      selectionAsOf: data.roic.asOf,
      tradeDate: '2026-11-25',
      companies: [...corporates, ...financials].map(({ name, metric }, index) => ({
        name,
        valuation: {
          metric: metric === 'ROIC' ? 'operatingYield' : 'earningsYield',
          value: 0.1 + index * 0.01,
          accounting: { referenceDate: '2025-12-31' },
          reason: null,
        },
      })),
    };
    const result = buildFundamentalRanks(data, leverage, reinvestment, market);
    const rated = result.rows.filter(({ score }) => score !== null);
    expect(rated).toHaveLength(4);
    expect(result.marketTradeDate).toBe(market.tradeDate);
    for (const row of rated) {
      const factors =
        row.metric === 'ROIC'
          ? [...accountingFactors, 'price' as const]
          : (['profitability', 'growth', 'price'] as const);
      const expected =
        factors.reduce((total, factor) => total + (row.zScores[factor] ?? NaN), 0) / factors.length;
      expect(row.score).toBeCloseTo(expected, 10);
      expect(Math.abs(row.zScores.price ?? 0)).toBeCloseTo(1, 10);
    }
    expect(result.rows.find(({ name }) => name === corporates[0]?.name)?.zScores.price).toBeCloseTo(
      -1,
      10,
    );
  });

  it('separa "não se aplica" de dado ausente e informa o motivo de cada lacuna', () => {
    const { data, leverage, reinvestment } = sources();
    const { rows } = buildFundamentalRanks(data, leverage, reinvestment);
    const company = (name: string) => {
      const row = rows.find((entry) => entry.name === name);
      if (!row) throw new Error(`Companhia ausente: ${name}`);
      return row;
    };
    const unipar = company('UNIPAR CARBOCLORO S.A.');
    expect(formatRankingValue(unipar, 'leverage')).toBe('Indisponível');
    expect(rankingGapReason(unipar, 'leverage')).toMatch(/depreciação e amortização/);
    expect(rankingGapReason(unipar, 'accountingScore')).toBe('Falta: Dívida líquida/EBITDA.');
    const lwsa = company('LWSA S/A');
    expect(formatRankingValue(lwsa, 'leverage')).toBe('Não se aplica');
    expect(rankingGapReason(lwsa, 'leverage')).toBe('EBITDA estimado não positivo.');
    const bank = company('ITAU UNIBANCO HOLDING S.A.');
    expect(formatRankingValue(bank, 'moat')).toBe('Não se aplica');
    expect(rankingGapReason(bank, 'score')).toBe('Falta: Preço.');
    const vale = company('VALE S.A.');
    expect(formatRankingValue(vale, 'risk')).toBe('Indisponível');
    expect(formatRankingValue(company('CAMIL ALIMENTOS S.A.'), 'risk')).toBe(
      'Histórico incompleto',
    );
    expect(rankingGapReason(vale, 'risk')).toBe(
      '4 de 5 exercícios. 2021: A conta BPA 1 diverge de seus subtotais.',
    );
    for (const row of rows) {
      for (const factor of [...accountingFactors, 'price'] as const) {
        expect(row.gaps[factor] === undefined, `${row.name} · ${factor}`).toBe(
          row[factor] !== null,
        );
      }
    }
  });

  it('destaca o CAPEX baixo sem mudar a pontuação e deixa a Bradsaúde fora do grupo de ROE', () => {
    const { data, leverage, reinvestment } = sources();
    const { rows, excluded } = buildFundamentalRanks(data, leverage, reinvestment);
    const flagged = rows.filter(({ lowCapex }) => lowCapex).map(({ name }) => name);
    expect(flagged).toContain('DIAGNOSTICOS DA AMERICA S.A.');
    // Com ativos de contrato e frota na conta, as duas saem do aviso.
    expect(flagged).not.toContain('CPFL ENERGIA S.A.');
    expect(flagged).not.toContain('LOCALIZA RENT A CAR S.A.');
    const works = rows.filter(({ worksOutsideCapex }) => worksOutsideCapex);
    expect(works.map(({ name }) => name)).toEqual([
      'ALUPAR INVESTIMENTO S/A',
      'ENGIE BRASIL ENERGIA S.A.',
      'ISA ENERGIA BRASIL',
      'TRANSMISSORA ALIANÇA DE ENERGIA ELÉTRICA S.A.',
    ]);
    expect(flagged).not.toContain('ISA ENERGIA BRASIL');
    expect(flagged).not.toContain('WEG S.A.');
    expect(rows.map(({ name }) => name)).not.toContain('BRADSAÚDE S.A.');
    expect(excluded.map(({ name }) => name)).toEqual(['BRADSAÚDE S.A.']);
    expect(excluded[0]?.note).toContain('Odontoprev');
    // Fora também da média: os Z-scores do grupo somam zero sem ela.
    const banks = rows.filter(({ metric }) => metric === 'ROE');
    expect(banks).toHaveLength(14);
    expect(
      banks.reduce((total, { zScores }) => total + (zScores.profitability ?? 0), 0),
    ).toBeCloseTo(0, 10);
  });

  it('informa o exercício do preço quando difere do ano comum e exporta os mesmos números', () => {
    const { data, leverage, reinvestment } = sources();
    const sample = [
      ['BRADESPAR S.A.', '2023-12-31', 0.09],
      ['WEG S.A.', '2025-12-31', 0.05],
    ] as const;
    const ranks = buildFundamentalRanks(data, leverage, reinvestment, {
      selectionAsOf: data.roic.asOf,
      tradeDate: '2026-11-25',
      companies: sample.map(([name, referenceDate, value]) => ({
        name,
        valuation: {
          metric: 'operatingYield',
          value,
          accounting: { referenceDate },
          reason: null,
        },
      })),
    });
    const { years, rows } = ranks;
    const [bradespar, weg] = sample.map(([name]) => rows.find((row) => row.name === name));
    if (!bradespar || !weg) throw new Error('Companhia ausente.');
    expect(priceYearNotice(bradespar, years)).toBe(
      'Preço com balanço de 2023. O ano comum é 2025.',
    );
    expect(priceYearNotice(weg, years)).toBeNull();

    const ordered = orderFundamentalRanks([weg, bradespar], 'price');
    const report = fundamentalRankingReport(ranks, ordered, 'price', {
      scope: 'filtered',
      metric: 'ROIC',
      criterion: 'NOPAT/EV',
      filters: [['Busca aplicada', 'teste']],
      positions: rankPositions(ordered, 'price'),
    });
    const sheet = report.sheets[0];
    const labels = sheet?.columns.map(({ label }) => label) ?? [];
    const cell = (row: number, label: string) => {
      expect(labels).toContain(label);
      return sheet?.rows[row]?.[labels.indexOf(label)];
    };
    expect(cell(0, 'Companhia')).toBe('BRADESPAR S.A.');
    expect(cell(0, 'Posição')).toBe(1);
    expect(cell(0, 'NOPAT/EV')).toBe(0.09);
    expect(cell(0, 'ROIC')).toBeNull();
    expect(cell(0, 'Motivos das lacunas')).toContain('ROIC · Indisponível.');
    expect(cell(0, 'Avisos')).toContain('balanço de 2023');
    expect(cell(0, 'Balanço usado no preço')).toEqual(new Date('2023-12-31'));
    expect(cell(1, 'ROIC')).toBe(weg.profitability);
    expect(cell(1, 'Z-score · ROIC')).toBe(weg.zScores.profitability);
    expect(cell(1, 'Pontuação contábil')).toBe(weg.accountingScore);
    expect(cell(1, 'Motivos das lacunas')).toBeNull();
    expect(report.notes).toContainEqual(['Data-base da seleção', new Date(data.roic.asOf)]);
    expect(report.notes).toContainEqual(['Busca aplicada', 'teste']);
    expect(report.notes.filter(([label]) => label === 'Cobertura do CAPEX')).toHaveLength(3);

    const withoutPrice = fundamentalRankingReport(
      buildFundamentalRanks(data, leverage, reinvestment),
      ordered,
      'accountingScore',
      {
        scope: 'all',
        metric: 'ROIC',
        criterion: 'Pontuação contábil',
        filters: [],
        positions: new Map(),
      },
    );
    expect(withoutPrice.sheets[0]?.columns.map(({ label }) => label)).not.toContain('NOPAT/EV');
  });

  it('usa os últimos 12 meses em rentabilidade, dívida e preço e mantém o ano nos demais fatores', () => {
    const { data, leverage, reinvestment } = sources();
    const quarter = {
      startDate: '2025-10-01',
      filing: {
        form: 'ITR' as const,
        referenceDate: '2026-09-30',
        receivedAt: '2026-11-10',
        version: 1,
        filingUrl: 'https://www.rad.cvm.gov.br/a?NumeroSequencialDocumento=1',
      },
      capital: {
        openingDate: '2025-09-30',
        openingBrl: 900,
        closingBrl: 1100,
        openingFilingUrl: 'https://www.rad.cvm.gov.br/a?NumeroSequencialDocumento=2',
      },
    };
    const build = (change: object, tradeDate = '2026-12-23', name = 'WEG S.A.', cap = 1000) => {
      const input = trailingFrom2025();
      const trailing = parseTrailingAccounts({
        ...input,
        companies: input.companies.map((company) =>
          company.name === name ? { ...company, ...quarter, ...change } : company,
        ),
      });
      const market: MarketYieldsSnapshot = {
        tradeDate,
        selectionAsOf: data.roic.asOf,
        companies: [
          {
            name,
            marketCapBrl: cap,
            valuation: {
              metric: name === 'WEG S.A.' ? 'operatingYield' : 'earningsYield',
              value: 0.01,
              accounting: { referenceDate: '2025-12-31' },
              reason: null,
            },
          },
        ],
      };
      const ranks = buildFundamentalRanks(data, leverage, reinvestment, market, trailing);
      const row = ranks.rows.find((candidate) => candidate.name === name);
      if (!row) throw new Error('Companhia ausente.');
      return { ranks, row };
    };
    const annual = buildFundamentalRanks(data, leverage, reinvestment);
    const before = annual.rows.find(({ name }) => name === 'WEG S.A.');
    expect(annual.trailing).toBe(false);

    const accounts = { ebitBrl: 200, ebitdaBrl: 250, netDebtBrl: 500 };
    const { ranks, row } = build(accounts);
    expect(ranks.trailing).toBe(true);
    expect(row.profitability).toBeCloseTo(0.132, 12);
    expect(row.leverage).toBe(2);
    expect(row.price).toBeCloseTo(0.088, 12);
    expect([row.moat, row.risk, row.growth]).toEqual([before?.moat, before?.risk, before?.growth]);
    expect(accountsNote(row, 'price', ranks.years)).toBe('12 meses até 30/09/2026');
    expect(accountsNote(row, 'growth', ranks.years)).toBeNull();
    expect(priceYearNotice(row, ranks.years)).toBeNull();
    // Quem não tem ITR posterior à DFP continua com o exercício.
    const other = ranks.rows.find(({ name }) => name === 'TOTVS S.A.');
    expect(other?.profitability).toBe(
      annual.rows.find(({ name }) => name === 'TOTVS S.A.')?.profitability,
    );
    expect(other && accountsNote(other, 'profitability', ranks.years)).toBe('Exercício de 2025');

    const bank = build({ netIncomeBrl: 150 }, '2026-12-23', 'ITAU UNIBANCO HOLDING S.A.').row;
    expect([bank.profitability, bank.price]).toEqual([0.15, 0.15]);

    // A conta que falta vira lacuna, sem voltar ao ano em silêncio.
    const gap = build({
      ...accounts,
      ebitdaBrl: null,
      capital: null,
      capitalGap: 'Sem balanço comparável.',
      gaps: {
        ...trailingFrom2025().companies.find(({ name }) => name === 'WEG S.A.')?.gaps,
        ebitdaBrl: 'Sem depreciação.',
      },
    }).row;
    expect([gap.profitability, gap.leverage, gap.score]).toEqual([null, null, null]);
    expect(gap.gaps.profitability?.reason).toBe('Sem balanço comparável.');
    expect(gap.gaps.leverage?.reason).toBe('Sem depreciação.');
    expect(build({ ...accounts, ebitdaBrl: -1 }).row.gaps.leverage?.status).toBe('not-applicable');
    expect(build({ ...accounts, netDebtBrl: -2000 }).row.gaps.price?.status).toBe('not-applicable');
    // Um pregão anterior ao recebimento do ITR não usa as contas dele.
    const early = build(accounts, '2026-11-09').row;
    expect([early.price, early.priceReferenceDate]).toEqual([0.01, '2025-12-31']);

    expect(() => build({ capitalGap: 'Sobra.' })).toThrow('12 meses inválido');
    expect(() => build({ capital: { ...quarter.capital, openingDate: '2025-06-30' } })).toThrow(
      '12 meses inválido',
    );
  });

  it('exporta o drawdown com lacunas vazias e motivo', () => {
    const { roic, leverage } = sources();
    const { years, rows } = rankRoicDrawdown(roic);
    const report = drawdownReport(
      {
        years,
        rows,
        source: roic.manifest.source,
        asOf: roic.manifest.asOf,
        leverageByName: new Map(leverage.companies.map((company) => [company.name, company])),
      },
      'all',
      [],
    );
    const exported = report.sheets[0]?.rows ?? [];
    expect(exported).toHaveLength(129);
    expect(exported[0]?.[2]).toBe(rows[0]?.drawdownPp);
    const vale = exported.find(([name]) => name === 'VALE S.A.');
    expect(vale?.[2]).toBeNull();
    expect(vale?.[7]).toContain('A conta BPA 1 diverge de seus subtotais.');
  });
});
