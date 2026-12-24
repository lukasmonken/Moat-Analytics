"""Escopo de contas de CAPEX por companhia."""

from typing import NamedTuple


class AuditedCapexReview(NamedTuple):
    document_id: str
    account_code: str
    csv_label: str
    amount_brl: int
    document_url: str
    page: int


AUDITED_CAPEX_REVIEWS = {
    # A DFC auditada da Vale identifica imobilizado e intangível no valor
    # de 6.02.05. A versão 2 da DFP reapresenta o relatório da administração.
    ("004170", "2025-12-31", 2): AuditedCapexReview(
        "155313", "6.02.05", "Adições ao Imobilizado", -33_390_000_000,
        "https://vipfiles.valor.com.br/BDEmpresas/3e5fc308-60c2-477c-a9e7-7d2cfc52d411.pdf",
        5,
    ),
    # A DFC auditada da Tupy identifica imobilizado e intangível na linha
    # de adições, com remissão às notas 13 e 14.
    ("006343", "2025-12-31", 1): AuditedCapexReview(
        "155493", "6.02.02", "Adições ao Imobilizado", -447_934_000,
        "https://api.mziq.com/mzfilemanager/v2/d/5ab6a371-dd2f-452a-b6b2-22c97ed0abbb/"
        "e1a13af4-e0af-5e7e-c099-6a2d3ace78ea?origin=2",
        23,
    ),
}


class RentalFleet(NamedTuple):
    """Rótulos da DFC, sem acentos nem remissão a notas. A soma das vendas é o valor contábil baixado."""

    purchases: str
    disposals: tuple[str, ...]


# As locadoras registram a frota nas atividades operacionais. A renovação só vira investimento
# pelo que excede o valor contábil dos bens vendidos. Um rótulo novo exige conferência.
RENTAL_FLEETS = {
    # Localiza: receita da venda menos o ganho reconhecido.
    "019739": RentalFleet(
        "aquisicao de carros liq da variacao do saldo a pagar a montadoras de carros",
        ("receita na venda dos carros desativados liquida de impostos",
         "ganho perda na venda ou baixa dos carros desativados"),
    ),
    # Armac: caixa da venda menos o ganho reconhecido.
    "026069": RentalFleet(
        "aquisicao de ativos imobilizados",
        ("caixa advindo da venda de imobilizados", "ganho residual na baixa de ativos desmobilizados"),
    ),
    # JSL.
    "022020": RentalFleet(
        "compra de ativo imobilizado operacional para locacao", ("custo da venda de ativos desmobilizados",),
    ),
    # Mills.
    "022012": RentalFleet(
        "aquisicao de bens do ativo imobilizado de locacao",
        ("valor residual dos ativos imobilizados e intangiveis vendidos e baixados",),
    ),
    # Movida.
    "023825": RentalFleet(
        "compra de ativo imobilizado para locacao caixa desembolsado",
        ("custo de venda de ativos utilizados na locacao e prestacao de servicos",),
    ),
    # Simpar.
    "025003": RentalFleet(
        "compra de ativo imobilizado operacional para locacao", ("custo de venda de ativos desmobilizados",),
    ),
    # Vamos.
    "024716": RentalFleet(
        "compra de ativo imobilizado operacional para locacao", ("custo de venda de ativos desmobilizados",),
    ),
}

EXCLUDED_ISSUERS = {
    # Itaúsa: R$ 17,5 bi dos R$ 18,1 bi de EBIT de 2025 são equivalência patrimonial (3.04.06).
    "007617": "O resultado operacional vem quase todo de participações, e o CAPEX é só das controladas.",
}
