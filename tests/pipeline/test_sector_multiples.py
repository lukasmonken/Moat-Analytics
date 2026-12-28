"""Testa as bases contábeis dos múltiplos: controladores, ações e dividendos."""

import unittest
from decimal import Decimal

from test_sector_comparison import account_rows, filing

from apps.pipeline.src.moat_cvm.sector_multiples import (
    OTHER_HOLDERS, PAYOUT, _company, _paid_dividends, _parent_equity, _parent_income, _shares,
)

DOCUMENT = filing("000111")
MILLION = 1_000_000


def grouped(entries):
    result = {}
    for row in account_rows(DOCUMENT, entries, start="2025-01-01"):
        result.setdefault(row["CD_CONTA"], []).append(row)
    return result


def income(total, parent=None, minority=None, own=None):
    consolidated = [("3.11", "Lucro/Prejuízo Consolidado do Período", total)]
    if parent is not None:
        consolidated += [
            ("3.11.01", "Atribuído a Sócios da Empresa Controladora", parent),
            ("3.11.02", "Atribuído a Sócios Não Controladores", minority),
        ]
    individual = [] if own is None else [("3.11", "Lucro/Prejuízo do Período", own)]
    return {"con": grouped(consolidated), "ind": grouped(individual)}


def composition(common, preferred=0, common_treasury=0, preferred_treasury=0):
    return [{
        "QT_ACAO_ORDIN_CAP_INTEGR": str(common), "QT_ACAO_ORDIN_TESOURO": str(common_treasury),
        "QT_ACAO_PREF_CAP_INTEGR": str(preferred), "QT_ACAO_PREF_TESOURO": str(preferred_treasury),
        "QT_ACAO_TOTAL_CAP_INTEGR": str(common + preferred),
        "QT_ACAO_TOTAL_TESOURO": str(common_treasury + preferred_treasury),
    }]


class SectorMultiplesTest(unittest.TestCase):
    def test_parent_income_uses_the_consolidated_split_or_the_parent_statement(self):
        self.assertEqual(_parent_income(income(100, 80, 20), False), 80_000)
        # A conta dos controladores zerada vem do lucro individual da controladora.
        self.assertEqual(_parent_income(income(100, 0, 0, own=70), False), 70_000)
        # Sinal trocado nos minoritários: a DRE individual confirma os controladores.
        self.assertEqual(_parent_income(income(100, 80, -20, own=80), False), 80_000)
        # Atribuição incompleta: o individual fecha com o total menos os minoritários, como na Eneva em 2026.
        self.assertEqual(_parent_income(income(100, 65, 30, own=70), False), 70_000)
        self.assertEqual(_parent_income({"con": {}, "ind": grouped([("3.11", "Lucro/Prejuízo do Período", 9)])}, True), 9_000)
        for rows in (income(100, 80, 5, own=75), income(100, 0, 0), income(100, 60, 20)):
            with self.assertRaisesRegex(ValueError, "não fecha"):
                _parent_income(rows, False)

    def test_equity_leaves_minority_holders_out_and_requires_the_account(self):
        total = ("2.03", "Patrimônio Líquido Consolidado", 500)
        minority = ("2.03.09", "Participação dos Acionistas Não Controladores", 40)
        self.assertEqual(_parent_equity(grouped([total, minority]), False), 460_000)
        self.assertEqual(_parent_equity(grouped([("2.03", "Patrimônio Líquido", 500)]), True), 500_000)
        with self.assertRaisesRegex(ValueError, "Patrimônio dos controladores"):
            _parent_equity(grouped([total]), False)

    def test_earnings_per_share_confirms_the_unpublished_scale(self):
        profit = Decimal(200 * MILLION)
        thousands = _shares(composition(60_000, 41_000, 1_000), [Decimal(2), Decimal("2.2")], profit)
        self.assertEqual(thousands, {"common": 59 * MILLION, "preferred": 41 * MILLION, "reportedScale": 1000})
        units = _shares(composition(100 * MILLION), [Decimal("-2")], -profit)
        self.assertEqual((units["common"], units["reportedScale"]), (100 * MILLION, 1))

    def test_refuses_share_counts_that_the_earnings_do_not_confirm(self):
        profit = Decimal(200 * MILLION)
        for rows, earnings, reason in (
            (composition(1_000 * MILLION), [Decimal(2)], "não confirma"),  # dez vezes fora, como na CSN Mineração
            (composition(650_000), [Decimal(300)], "não confirma"),  # quantidade e LPA na mesma escala errada
            (composition(100 * MILLION), [Decimal(-2)], "não confirma"),
            (composition(100 * MILLION), [], "Sem lucro por ação"),
            (composition(10, common_treasury=11), [Decimal(2)], "tesouraria"),
            ([], [Decimal(2)], "ausente ou repetida"),
        ):
            with self.subTest(reason=reason), self.assertRaisesRegex(ValueError, reason):
                _shares(rows, earnings, profit)

    def test_recognizes_payout_labels_published_by_the_companies(self):
        for label in (
            "pgto de dividendos/juros s/ capital proprio", "dividendos e jscp pagos", "pagamento de proventos",
            "jcp pago a investidores", "pagamentos de juros sobre capital proprio",
            "pagamento de dividendos e jcp bruto de imposto de renda", "distribuicao de lucros",
            "pagamento e remuneracao aos acionistas", "remuneracao paga aos acionistas",
        ):
            with self.subTest(label=label):
                self.assertTrue(PAYOUT.search(label) and not OTHER_HOLDERS.search(label))
        for label in (
            "juros sobre debentures", "proventos de emprestimos e mutuos", "aumento de capital proveniente da emissao de acoes",
            "pagamento aos acionistas dissidentes - incorporacao de acoes",
            "dividendos pagos a acionistas nao controladores", "dividendos pagos a minoritarios",
            "imposto de renda na fonte do juros sobre capital proprio pagos",
        ):
            with self.subTest(label=label):
                self.assertFalse(PAYOUT.search(label) and not OTHER_HOLDERS.search(label))

    def test_sums_payments_without_counting_details_twice(self):
        def paid(*entries, other=()):
            statements = {"DFC_MI": account_rows(DOCUMENT, entries, start="2025-01-01")}
            if other:
                statements["DFC_MD"] = account_rows(DOCUMENT, other, start="2025-01-01")
            return _paid_dividends(statements)

        self.assertEqual(paid(("6.03.01", "Dividendos pagos", -30), ("6.03.02", "JCP pagos", -20)), 50_000)
        self.assertEqual(paid(("6.03.01", "Dividendos", -30), ("6.03.01.01", "Dividendos", -30)), 30_000)
        self.assertEqual(paid(("6.03.01", "Dividendos recebidos", 90), ("6.03.02", "JCP pagos", -20)), 20_000)
        self.assertEqual(paid(("6.03.01", "Dividendos pagos", 0)), 0)
        # A sobra de arredondamento não é entrada de dinheiro.
        self.assertEqual(paid(("6.03.01", "Dividendos pagos", -30), ("6.03.02", "JCP pagos", 1)), 30_000)
        with self.assertRaisesRegex(ValueError, "sinal de saída"):
            paid(("6.03.01", "Dividendos pagos", 30))
        with self.assertRaisesRegex(ValueError, "pagos e recebidos"):
            paid(("6.03.01", "Dividendos recebidos (pagos)", -30))
        with self.assertRaisesRegex(ValueError, "divergem"):
            paid(("6.03.01", "Dividendos pagos", -30), other=[("6.03.01", "Dividendos pagos", -31)])
        with self.assertRaisesRegex(ValueError, "indisponível"):
            _paid_dividends({})

    def test_accounts_of_another_perimeter_become_gaps(self):
        note = "Este exercício reflete outra companhia."
        result = _company(
            {"name": "A", "sector": "Bancos", "comparisonContext": {"throughYear": 2025, "note": note}},
            "ROE", {"year": 2025, "roe": 0.4, "reason": None, "filing": {"referenceDate": "2025-12-31"}, "inputs": {}},
            None, None, {}, [], {},
        )
        self.assertIsNone(result["returnRate"])
        self.assertEqual(result["gaps"], dict.fromkeys(
            ("returnRate", "netIncomeBrl", "equityBrl", "dividendsJcpBrl", "shares"), note,
        ))
