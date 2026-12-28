import {
  isHighCapex,
  isLowCapexCoverage,
  worksOutsideCapexNotice,
} from '../../shared/analytics/capexCoverage';
import { formatCurrency, formatDate } from '../company/financialPresentation';
import {
  leaseNotice,
  type AutomaticValuationBase,
  type AutomaticValuationResult,
} from './automaticValuation';
import type { Discount } from './discount';

export type ReadyValuation = Extract<AutomaticValuationResult, { status: 'ready' }>;

export interface ValuationMeasure {
  label: string;
  value: number | null;
  format: 'currency' | 'percent';
  /** Motivo quando o valor está ausente. */
  reason: string | null;
}

const share = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function baseFlowLabel(base: AutomaticValuationBase) {
  return base.model === 'dcf' ? 'Fluxo de caixa livre da firma' : 'Dividendos e JCP pagos';
}

function money(label: string, value: number | null, reason: string | null = null) {
  return { label, value, format: 'currency', reason: value === null ? reason : null } as const;
}

export function valuationMeasures(
  base: AutomaticValuationBase,
  result: ReadyValuation,
): ValuationMeasure[] {
  const { presentYears, presentTerminal, terminalReason } = result;
  const missingDebt = 'Dívida líquida indisponível na DFP.';
  return [
    money(
      'Valor estimado do patrimônio',
      result.equityValue,
      terminalReason ?? 'Dívida líquida indisponível para estimar o patrimônio.',
    ),
    money('Valor presente dos dez anos', presentYears),
    money('Valor presente da perpetuidade', presentTerminal, terminalReason),
    ...(presentTerminal === null
      ? []
      : [
          {
            label: `Peso da perpetuidade no valor ${base.model === 'dcf' ? 'da firma' : 'estimado'}`,
            value: presentTerminal / (presentYears + presentTerminal),
            format: 'percent',
            reason: null,
          } as const,
        ]),
    money(`${baseFlowLabel(base)} na DFP`, result.baseFlow),
    ...(base.model === 'dcf'
      ? [
          money('Valor estimado da firma', result.enterpriseValue, terminalReason),
          money('Dívida líquida na DFP', base.netDebtBrl, missingDebt),
        ]
      : []),
  ];
}

export function dcfAccounts(base: AutomaticValuationBase): ValuationMeasure[] {
  if (base.model !== 'dcf') return [];
  return [
    money('NOPAT', base.nopatBrl),
    money('Depreciação e amortização', base.depreciationBrl),
    money('CAPEX', base.capexBrl),
    ...(base.separateCapex ?? []).map(({ label, amountBrl }) =>
      money(`Parte do CAPEX em ${label}`, amountBrl),
    ),
    money('Variação média do capital de giro', base.workingCapitalChangeBrl),
    ...(base.workingCapitalYears ?? []).map(({ year, changeBrl }) =>
      money(`Variação do capital de giro em ${year}`, changeBrl),
    ),
  ];
}

/** Frase sobre a taxa usada, igual na tela e no Excel. */
export function discountText({ kind, name }: Pick<Discount, 'kind' | 'name'>) {
  return kind === 'cdi'
    ? 'O CDI anualizado desconta os valores sem prêmio de risco.'
    : `O desconto usa o ${name.replace('Custo', 'custo')}, que inclui o risco da companhia.`;
}

/** Alertas dependem dos números da companhia. Observações valem para o modelo. */
export function valuationNotes(
  base: AutomaticValuationBase,
  result: ReadyValuation,
  discount?: Pick<Discount, 'kind' | 'name'>,
) {
  const date = formatDate(base.referenceDate);
  const terminalNote =
    result.presentTerminal === null
      ? []
      : [
          discount?.kind === 'wacc'
            ? `O peso da perpetuidade depende só do IPCA e do ${discount.name.replace('Custo', 'custo')} da companhia.`
            : 'O peso da perpetuidade depende só do IPCA e do CDI. Por isso é igual em todas as companhias.',
        ];
  if (base.model === 'ddm') {
    return {
      alerts: [],
      notes: [`O valor estimado está na data do balanço, ${date}.`, ...terminalNote],
    };
  }

  const alerts: string[] = [];
  const notes: string[] = base.debtNote ? [`Dívida ajustada. ${base.debtNote}`] : [];
  const { nopatBrl, depreciationBrl, capexBrl, workingCapitalChangeBrl, netDebtBrl } = base;
  if (result.equityValue !== null && result.equityValue < 0) {
    alerts.push(
      'Patrimônio negativo: a dívida líquida supera o valor estimado da firma. O resultado vem das premissas deste modelo e não é um preço para a ação.',
    );
  }
  if (Math.abs(workingCapitalChangeBrl) > Math.abs(nopatBrl)) {
    alerts.push(
      `Capital de giro com peso alto: a variação média (${formatCurrency(workingCapitalChangeBrl)}) supera o NOPAT do exercício (${formatCurrency(nopatBrl)}) em módulo. O modelo repete essa média todos os anos, corrigida pelo IPCA. ` +
        (workingCapitalChangeBrl < 0
          ? 'Como o giro liberou caixa, a estimativa pode estar alta demais.'
          : 'Como o giro consumiu caixa, a estimativa pode estar baixa demais.'),
    );
  }
  if (isLowCapexCoverage(capexBrl, depreciationBrl)) {
    alerts.push(
      `CAPEX baixo: equivale a ${share.format(capexBrl / depreciationBrl)} da depreciação e amortização. Parte dos investimentos pode estar fora da conta, o que deixaria a estimativa alta demais. A causa nesta empresa não foi confirmada.`,
    );
  }

  if (isHighCapex(capexBrl, depreciationBrl)) {
    alerts.push(
      `CAPEX alto: equivale a ${share.format(capexBrl / depreciationBrl)} da depreciação e amortização. O modelo repete esse investimento todos os anos e corrige o fluxo só pelo IPCA. Se parte dele for expansão, a estimativa pode estar baixa demais.`,
    );
  }
  if (base.worksOutsideCapex) {
    alerts.push(`${worksOutsideCapexNotice} A estimativa pode estar alta demais.`);
  }
  const workingCapitalYears = base.workingCapitalYears ?? [];
  if (workingCapitalYears.length > 0 && workingCapitalYears.length < 5) {
    const years = workingCapitalYears.map(({ year }) => year).join(', ');
    alerts.push(
      `Capital de giro com histórico incompleto: a média usa ${workingCapitalYears.length} de 5 exercícios (${years}).`,
    );
  }

  notes.push(
    'O CAPEX soma as compras de imobilizado, intangível, ativos de contrato, propriedades para investimento, ativos biológicos e frota identificadas na DFC. A frota entra pelo que supera o valor contábil dos bens vendidos.',
    'O capital de giro usa a média das variações dos cinco últimos exercícios. Aquisições e fusões desse período também entram na média.',
    `Os valores estão na data do balanço, ${date}.` +
      (netDebtBrl === null ? '' : ' A dívida líquida é dessa data.') +
      (result.equityValue === null
        ? ''
        : ' O patrimônio estimado não desconta a parte dos acionistas minoritários das controladas.'),
    ...(base.investmentsBrl
      ? [
          `As aplicações financeiras de curto prazo, de ${formatCurrency(base.investmentsBrl)}, ficam fora da dívida líquida.`,
        ]
      : []),
    ...terminalNote,
  );
  if (base.leaseDepreciationBrl) {
    alerts.push(
      `${leaseNotice} São ${formatCurrency(base.leaseDepreciationBrl)} por ano, e a estimativa pode estar alta demais.`,
    );
  }
  if (base.depreciationAdjustment === 'separate-right-of-use') {
    notes.push('A D&A do fluxo exclui a parcela de direito de uso apresentada em separado na DFC.');
  }
  if (base.depreciationAdjustment === 'impairment') {
    notes.push(
      'A D&A do fluxo separa a perda de valor da rubrica agregada da DFC, conforme a DVA.',
    );
  }
  return { alerts, notes };
}
