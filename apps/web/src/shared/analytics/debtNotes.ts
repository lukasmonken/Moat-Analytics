import type { SectorLeverageCompany } from '@moat/data-contracts';

export const adjustedDebtLabel = 'Dívida ajustada';

/** Companhias cuja dívida soma contas fora dos empréstimos. As contas ficam em sector_debt_notes.py. */
const adjustedDebt = new Map([
  [
    'LOJAS QUERO QUERO S.A.',
    'Aqui a dívida soma as cotas seniores do FIDC Verdecard, o fundo que financia o cartão da loja. A empresa paga juros aos investidores do fundo e publica esse valor fora dos empréstimos: R$ 1,00 bi em 31/12/2025. Segundo o balanço, a perda da companhia se limita às cotas subordinadas dela. Nas outras empresas, a dívida usa só as contas de empréstimos, sem essa revisão.',
  ],
  [
    'AXIA ENERGIA S.A.',
    'Aqui a dívida soma o empréstimo compulsório, cobrado dos consumidores de energia no passado e ainda em devolução, e os acordos sobre ele. A empresa publica esse valor fora dos empréstimos: R$ 2,48 bi em 31/12/2025. As obrigações da privatização (Lei 14.182) continuam fora. Nas outras empresas, a dívida usa só as contas de empréstimos, sem essa revisão.',
  ],
]);

export function debtNotice(companyName: string): string | null {
  return adjustedDebt.get(companyName) ?? null;
}

/** Aplicações de curto prazo ao lado da dívida líquida. O indicador publicado não as desconta. */
export function investmentsBesideDebt(company: SectorLeverageCompany | undefined) {
  if (!company?.inputs?.shortTermInvestments) return null;
  const { inputs } = company;
  const { amountBrl } = company.inputs.shortTermInvestments;
  return {
    amountBrl,
    ratio: inputs.ebitdaBrl > 0 ? (inputs.netDebtBrl - amountBrl) / inputs.ebitdaBrl : null,
  };
}
