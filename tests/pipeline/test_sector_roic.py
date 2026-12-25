"""Testa o ROIC anual com demonstrações financeiras sintéticas."""

import json
import unittest
from unittest import mock
from pathlib import Path

from test_sector_comparison import account_rows, filing

from apps.pipeline.src.moat_cvm.sector_roic import (
    DEBT_UNDER_REVIEW,
    balance_capital,
    observe_roic,
    closing_net_debt,
    withhold_unreported_debt,
    zero_debt_companies,
)
from apps.pipeline.src.moat_cvm.sector_debt_notes import AUDITED_DEBT_REVIEWS, AuditedDebtReview
from apps.pipeline.src.moat_cvm.sector_leverage import _leverage
from apps.pipeline.src.moat_sector_reinvestment import _reinvestment

PUBLIC = Path(__file__).resolve().parents[2] / "data/public"
ALLOS = "022357"


def by_code(document, accounts, *, end="2025-12-31"):
    return {row["CD_CONTA"]: row for row in account_rows(document, accounts, end=end)}


def balance(document, *, end="2025-12-31"):
    return {
        "BPA": by_code(document, [
            ("1", "Ativo Total", 210),
            ("1.01", "Ativo Circulante", 100),
            ("1.01.01", "Caixa e Equivalentes de Caixa", 20),
            ("1.01.02", "Aplicações Financeiras", 80),
            ("1.02", "Ativo Não Circulante", 110),
        ], end=end),
        "BPP": by_code(document, [
            ("2", "Passivo Total", 210),
            ("2.01", "Passivo Circulante", 40),
            ("2.01.02", "Fornecedores", 10),
            ("2.01.04", "Empréstimos e Financiamentos", 30),
            ("2.01.04.01", "Empréstimos e Financiamentos", 24),
            ("2.01.04.03", "Financiamento por Arrendamento", 6),
            ("2.02", "Passivo Não Circulante", 50),
            ("2.02.01", "Empréstimos e Financiamentos", 50),
            ("2.02.01.01", "Empréstimos e Financiamentos", 40),
            ("2.02.01.03", "Financiamento por Arrendamento", 10),
            ("2.03", "Patrimônio Líquido Consolidado", 120),
            ("2.03.01", "Capital Social Realizado", 120),
        ], end=end),
    }


def annual_statements(document):
    return {
        "income": {"DRE": by_code(document, [
            ("3.03", "Resultado Bruto", 100),
            ("3.04", "Despesas/Receitas Operacionais", -70),
            ("3.05", "Resultado Antes do Resultado Financeiro e dos Tributos", 30),
        ])},
        "opening": balance(document, end="2024-12-31"),
        "closing": balance(document),
    }


class SectorRoicTest(unittest.TestCase):
    def test_reconciles_ebit_and_uses_reported_equity_debt_and_cash(self):
        document = filing("000111")
        rows = annual_statements(document)
        opening_assets = rows["opening"]["BPA"]
        opening_assets["1.01.01"]["VL_CONTA"] = 40
        opening_assets["1.01.02"]["VL_CONTA"] = 60
        result = observe_roic("000111", 2025, document, rows)
        self.assertAlmostEqual(result["roic"], 19_800 / 170_000)
        inputs = result["inputs"]
        self.assertEqual(inputs["ebitBrl"], 30_000)
        self.assertEqual(inputs["nopatBrl"], 19_800)
        self.assertEqual(inputs["openingCapitalBrl"], 160_000)
        self.assertEqual(inputs["closingCapitalBrl"], 180_000)
        self.assertEqual([(row["key"], row["code"], row["referenceDate"]) for row in inputs["accounts"]], [
            ("ebit", "3.05", "2025-12-31"),
            ("openingEquity", "2.03", "2024-12-31"),
            ("openingShortBorrowings", "2.01.04", "2024-12-31"),
            ("openingLongBorrowings", "2.02.01", "2024-12-31"),
            ("openingCash", "1.01.01", "2024-12-31"),
            ("closingEquity", "2.03", "2025-12-31"),
            ("closingShortBorrowings", "2.01.04", "2025-12-31"),
            ("closingLongBorrowings", "2.02.01", "2025-12-31"),
            ("closingCash", "1.01.01", "2025-12-31"),
        ])

        rows["income"]["DRE"]["3.05"]["VL_CONTA"] = 32
        result = observe_roic("000111", 2025, document, rows)
        self.assertIsNone(result["roic"])
        self.assertIn("diverge dos subtotais da DRE", result["reason"])

    def test_keeps_embedded_leases_and_ignores_other_liabilities(self):
        document = filing("000111")
        statements = balance(document)
        liabilities = statements["BPP"]
        liabilities["2.01.02"]["VL_CONTA"] = 0
        liabilities.update(by_code(document, [
            ("2.01.05", "Outras Obrigações", 10),
            ("2.01.05.02.01", "Arrendamento a pagar", 4),
            ("2.01.05.02.02", "Instrumentos financeiros derivativos", 2),
            ("2.01.05.02.03", "Contas a Pagar por Aquisições", 4),
        ]))
        capital, evidence = balance_capital("closing", statements)
        self.assertEqual(capital, 180_000)
        self.assertEqual([item["amountBrl"] for item in evidence], [120_000, 30_000, 50_000, 20_000])

    def test_accepts_reported_debt_total_without_a_detail_breakdown(self):
        statements = balance(filing("000111"))
        liabilities = statements["BPP"]
        del liabilities["2.01.04.03"]
        liabilities["2.01.04.01"]["VL_CONTA"] = 0
        capital, _ = balance_capital("closing", statements)
        self.assertEqual(capital, 180_000)

    def test_requires_explicit_zero_debt_and_rejects_conflicting_children(self):
        statements = balance(filing("000111"))
        liabilities = statements["BPP"]
        liabilities["2.01.02"]["VL_CONTA"] = 40
        liabilities["2.01.04"]["VL_CONTA"] = 0
        liabilities["2.01.04.01"]["VL_CONTA"] = 0
        liabilities["2.01.04.03"]["VL_CONTA"] = 0
        capital, _ = balance_capital("closing", statements)
        self.assertEqual(capital, 150_000)

        liabilities["2.01.04.03"]["VL_CONTA"] = 6
        with self.assertRaisesRegex(ValueError, "Saldo zerado em BPP 2.01.04"):
            balance_capital("closing", statements)

        del liabilities["2.01.04"]
        with self.assertRaisesRegex(ValueError, "Conta ausente.* BPP 2.01.04"):
            balance_capital("closing", statements)

    def test_keeps_missing_inputs_nonpositive_capital_and_duplicates_unavailable(self):
        document = filing("000111")
        rows = annual_statements(document)
        assets = rows["opening"]["BPA"]
        assets["1.01.01"]["VL_CONTA"] = 200
        assets["1.01.02"]["VL_CONTA"] = 0
        assets["1.01"]["VL_CONTA"] = 200
        assets["1.02"]["VL_CONTA"] = 10
        result = observe_roic("000111", 2025, document, rows)
        self.assertIsNone(result["inputs"])
        self.assertIn("Capital investido incompatível", result["reason"])

        del assets["1.01.01"]
        result = observe_roic("000111", 2025, document, rows)
        self.assertIsNone(result["roic"])
        self.assertIn("BPA 1.01.01", result["reason"])
        self.assertEqual(result["filing"]["filingUrl"], document["LINK_DOC"])

        result = observe_roic("000111", 2025, document, rows, duplicate=True)
        self.assertIsNone(result["roic"])
        self.assertIn("Conta duplicada", result["reason"])

    def test_uses_the_individual_balance_only_for_the_verified_filing(self):
        document = {**filing("018627", version=1), "ID_DOC": "154938"}
        rows = annual_statements(document)
        for period in ("opening", "closing"):
            rows[period]["BPP"]["2.03"]["DS_CONTA"] = "Patrimônio Líquido"
        result = observe_roic("018627", 2025, document, rows)
        self.assertEqual(result["roic"], 0.11)
        self.assertEqual(result["filing"]["basis"], "individual")
        self.assertEqual(result["filing"]["filingUrl"], document["LINK_DOC"])
        self.assertIn("ri.sanepar.com.br", result["filing"]["supportingDocumentUrl"])

        result = observe_roic("018627", 2025, {**document, "ID_DOC": "0"}, rows)
        self.assertIsNone(result["roic"])
        self.assertNotIn("basis", result["filing"])

    def test_withholds_zero_debt_that_contradicts_the_company_disclosures(self):
        def observed(issuer, *, version=1, zero=("opening", "closing")):
            document = filing(issuer, version=version)
            rows = annual_statements(document)
            for period in zero:
                liabilities = rows[period]["BPP"]
                for parent, equivalent in (("2.01", "2.01.02"), ("2.02", "2.02.03")):
                    code = "2.01.04" if parent == "2.01" else "2.02.01"
                    for account, row in liabilities.items():
                        if account == code or account.startswith(code + "."):
                            row["VL_CONTA"] = 0
                    liabilities.update(by_code(document, [
                        (equivalent, "Outras Obrigações", liabilities[parent]["VL_CONTA"]),
                    ], end=liabilities[parent]["DT_FIM_EXERC"]))
            return observe_roic(issuer, 2025, document, rows)

        for version in (1, 2):
            for zero in (("opening", "closing"), ("opening",), ("closing",)):
                with self.subTest(version=version, zero=zero):
                    result = observed(ALLOS, version=version, zero=zero)
                    self.assertIsNone(result["roic"])
                    self.assertIsNone(result["inputs"])
                    self.assertEqual(result["reason"], DEBT_UNDER_REVIEW[ALLOS])
                    self.assertEqual(result["filing"]["version"], version)
        self.assertIsNotNone(observed(ALLOS, zero=())["roic"])
        self.assertIsNotNone(observed("000111")["roic"])

    def test_reads_debt_from_the_accounts_confirmed_by_the_audited_note(self):
        def observed(*, document_id="1", note=(80_000, 80_000), label="Empréstimos, financiamentos e debêntures"):
            document = {**filing(ALLOS, version=1), "ID_DOC": document_id}
            rows = annual_statements(document)
            for period in ("opening", "closing"):
                liabilities = rows[period]["BPP"]
                end = liabilities["2"]["DT_FIM_EXERC"]
                for code in ("2.01.04", "2.01.04.01", "2.01.04.03", "2.02.01", "2.02.01.01", "2.02.01.03"):
                    liabilities[code]["VL_CONTA"] = 0
                liabilities.update(by_code(document, [
                    ("2.01.05", "Outras Obrigações", 30),
                    ("2.01.05.02", "Outros", 30),
                    ("2.01.05.02.05", label, 30),
                    ("2.02.02", "Outras Obrigações", 50),
                    ("2.02.02.02", "Outros", 50),
                    ("2.02.02.02.07", label, 50),
                ], end=end))
            reviews = {(ALLOS, "2025-12-31", "1", "1"): AuditedDebtReview(*note, 94)}
            with mock.patch.dict(AUDITED_DEBT_REVIEWS, reviews, clear=True):
                return observe_roic(ALLOS, 2025, document, rows)

        result = observed()
        # Mesma dívida do balanço de referência: capital de 120 + 80 - 20.
        self.assertEqual(result["roic"], 0.11)
        self.assertEqual(closing_net_debt(result["inputs"], "2025-12-31"), 60_000)
        codes = {item["key"]: item["code"] for item in result["inputs"]["accounts"]}
        self.assertEqual(codes["closingShortBorrowings"], "2.01.05.02.05")
        self.assertEqual(codes["openingLongBorrowings"], "2.02.02.02.07")

        self.assertEqual(observed(document_id="2")["reason"], DEBT_UNDER_REVIEW[ALLOS])
        for note in ((80_000, 79_000), (79_000, 80_000)):
            result = observed(note=note)
            self.assertIsNone(result["roic"])
            self.assertIn("nota explicativa auditada", result["reason"])
        self.assertIn("BPP 2.01.05.02.05", observed(label="Outras Obrigações")["reason"])

    def test_adds_debt_published_outside_borrowings_only_for_mapped_companies(self):
        def rows(document, label="Cotas seniores FIDC Verdecard", value=20):
            statements = annual_statements(document)
            for stage in ("opening", "closing"):
                entry = dict(statements[stage]["BPP"]["2.02.01"])
                statements[stage]["BPP"]["2.02.02.02.03"] = {
                    **entry, "CD_CONTA": "2.02.02.02.03", "DS_CONTA": label, "VL_CONTA": value,
                }
            return statements

        document = filing("025038")
        plain = observe_roic("000111", 2025, document, rows(document))
        self.assertFalse([item for item in plain["inputs"]["accounts"] if "OtherDebt" in item["key"]])
        adjusted = observe_roic("025038", 2025, document, rows(document))
        inputs = adjusted["inputs"]
        self.assertEqual(inputs["closingCapitalBrl"], plain["inputs"]["closingCapitalBrl"] + 20_000)
        self.assertEqual(inputs["openingCapitalBrl"], plain["inputs"]["openingCapitalBrl"] + 20_000)
        self.assertEqual(
            closing_net_debt(inputs, "2025-12-31"), closing_net_debt(plain["inputs"], "2025-12-31") + 20_000,
        )
        for change in ({"label": "Outra conta"}, {"value": -1}):
            withheld = observe_roic("025038", 2025, document, rows(document, **change))
            self.assertIsNone(withheld["roic"])
            self.assertIn("dívida revisada", withheld["reason"])

    def test_audited_debt_notes_are_continuous_and_point_to_a_page(self):
        reviews = sorted(AUDITED_DEBT_REVIEWS.items(), key=lambda item: item[0][1])
        for (_, previous), (_, current) in zip(reviews, reviews[1:]):
            self.assertEqual(previous.closing_brl, current.opening_brl)
        self.assertTrue(all(review.page > 0 for _, review in reviews))

    def test_lists_published_zero_debt_for_manual_review(self):
        def company(name, debt, *, year=2025, inputs=True):
            accounts = [
                {"key": "closingShortBorrowings", "amountBrl": debt},
                {"key": "closingLongBorrowings", "amountBrl": 0},
            ]
            return {"name": name, "observations": [
                {"year": year, "inputs": {"accounts": accounts} if inputs else None},
            ]}

        self.assertEqual(zero_debt_companies({
            "manifest": {"years": [2024, 2025]},
            "companies": [
                company("SEM DÍVIDA", 0), company("COM DÍVIDA", 5),
                company("ANO ANTERIOR", 0, year=2024), company("SEM ROIC", 0, inputs=False),
            ],
        }), ["SEM DÍVIDA"])

    def test_published_batches_match_the_debt_review(self):
        def companies(name):
            batch = json.loads((PUBLIC / f"cvm-sector-{name}.json").read_text(encoding="utf-8"))
            return {company["name"]: company for company in batch["companies"]}

        allos = companies("roic")["ALLOS S.A."]
        for observation in allos["observations"]:
            self.assertEqual(withhold_unreported_debt(ALLOS, observation), observation)
        latest = allos["observations"][-1]
        if latest["inputs"] is not None:
            return
        self.assertEqual(companies("leverage")["ALLOS S.A."], _leverage("ALLOS S.A.", latest, []))
        self.assertEqual(companies("reinvestment")["ALLOS S.A."], _reinvestment("ALLOS S.A.", latest, {}, [], False))
