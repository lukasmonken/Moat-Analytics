"""Dívida registrada fora das contas padrão e conferida na nota explicativa auditada."""

from typing import NamedTuple

# A Allos zera 2.01.04 e 2.02.01 e publica os empréstimos, financiamentos e
# debêntures nestas contas de "Outras Obrigações". Arrendamentos e derivativos
# ficam em contas próprias e não entram.
REVIEWED_DEBT_CODES = {"2.01.04": "2.01.05.02.05", "2.02.01": "2.02.02.02.07"}
REVIEWED_DEBT_LABELS = (
    "Empréstimos, financiamentos e debêntures",
    "Empréstimos e financiamentos, CCI/CRI's e debêntures",
)


class AuditedDebtReview(NamedTuple):
    opening_brl: int
    closing_brl: int
    page: int


# Chave: emissor, data-base, documento e versão. Os totais são a linha "Total
# Consolidado" da nota de empréstimos, na página indicada do PDF da própria DFP.
AUDITED_DEBT_REVIEWS = {
    ("022357", "2021-12-31", "113219", "1"): AuditedDebtReview(2_006_935_000, 2_023_592_000, 119),
    ("022357", "2022-12-31", "124844", "2"): AuditedDebtReview(2_023_592_000, 3_055_767_000, 118),
    ("022357", "2023-12-31", "134911", "1"): AuditedDebtReview(3_055_767_000, 5_678_931_000, 126),
    ("022357", "2024-12-31", "145461", "1"): AuditedDebtReview(5_678_931_000, 6_645_024_000, 112),
    ("022357", "2025-12-31", "155236", "1"): AuditedDebtReview(6_645_024_000, 5_879_310_000, 94),
}
