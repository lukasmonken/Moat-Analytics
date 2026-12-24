import type { SectorLeverageCompany } from '@moat/data-contracts';

/** Obrigações confirmadas na nota explicativa e fora das contas de dívida, por documento. */
const debtOutsideAccounts = new Map([
  [
    'https://www.rad.cvm.gov.br/ENETCONSULTA/frmDownloadDocumento.aspx?CodigoInstituicao=1&NumeroSequencialDocumento=155058',
    'A DFP de 2025 traz R$ 1,00 bi em cotas seniores do FIDC Verdecard, captação com juros que fica fora das contas de dívida usadas aqui. Segundo a nota 9, a exposição da companhia se limita às cotas subordinadas. Com as cotas seniores, a dívida seria maior.',
  ],
]);

export function debtNotice(filingUrl: string | null | undefined): string | null {
  return (filingUrl && debtOutsideAccounts.get(filingUrl)) || null;
}

/** Aplicações de curto prazo ao lado da dívida líquida. O indicador publicado não as desconta. */
export function investmentsBesideDebt(company: SectorLeverageCompany | undefined) {
  if (!company?.inputs?.shortTermInvestments) return null;
  const { inputs } = company;
  const { amountBrl } = company.inputs.shortTermInvestments;
  // Com dívida fora das contas, descontar só as aplicações sugeriria folga de caixa.
  const comparable = inputs.ebitdaBrl > 0 && !debtNotice(company.filing?.filingUrl);
  return {
    amountBrl,
    ratio: comparable ? (inputs.netDebtBrl - amountBrl) / inputs.ebitdaBrl : null,
  };
}
