import {
  parseSectorComparison,
  parseSectorLeverage,
  parseSectorReinvestment,
  parseSectorRoicComparison,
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
  formatRankingValue,
  priceYearNotice,
  rankingGapReason,
} from '../apps/web/src/features/ranking/rankingPresentation';
import {
  drawdownReport,
  fundamentalRankingReport,
} from '../apps/web/src/features/ranking/rankingReport';
import { rankRoicDrawdown } from '../apps/web/src/features/ranking/roicDrawdown';
import { readCvm2025 } from './fixtures/annual-cvm-2025';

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
