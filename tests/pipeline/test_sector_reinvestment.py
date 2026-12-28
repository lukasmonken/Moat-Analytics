"""Testa os insumos contábeis do NOPAT sobre reinvestimento."""

import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from test_sector_comparison import account_rows, csv_bytes, filing
from test_sector_roic import annual_statements

from apps.pipeline.src.moat_cvm.archives import archive_sha256
from apps.pipeline.src.moat_cvm.comparison_identity import classification_url
from apps.pipeline.src.moat_cvm.sector_roic import observe_roic
from apps.pipeline.src.moat_cvm.sector_reinvestment_notes import RENTAL_FLEETS
from apps.pipeline.src.moat_sector_reinvestment import (
    BLANK_BALANCE, _capex, _fleet, _infrastructure_revenue, _reinvestment, create_sector_reinvestment,
)


def cash_flows(document, accounts):
    return account_rows(document, accounts, start="2025-01-01")


def balance_accounts(document, *, inventories=8):
    opening = {"period": "PENÚLTIMO", "end": "2024-12-31"}
    assets = [
        *account_rows(document, [
            ("1.01.03", "Contas a Receber", 12), ("1.01.04", "Estoques", inventories),
        ], **opening),
        *account_rows(document, [("1.01.03", "Contas a Receber", 15), ("1.01.04", "Estoques", 9)]),
    ]
    liabilities = [
        *account_rows(document, [("2.01.02", "Fornecedores", 7)], **opening),
        *account_rows(document, [("2.01.02", "Fornecedores", 8)]),
    ]
    return assets, liabilities


class SectorReinvestmentTest(unittest.TestCase):
    def test_combined_capex_does_not_double_count_its_parts_or_net_disposals(self):
        rows = cash_flows(filing("000111"), [
            ("6.02.01", "Aquisições de imobilizado e intangível", -9),
            ("6.02.01.01", "Aquisição de imobilizado", -8),
            ("6.02.01.02", "Aquisição de intangível", -1),
            ("6.02.02", "Venda de imobilizado", 5),
            ("6.02.03", "Aquisição de controladas", -30),
        ])
        value, accounts = _capex([("DFC_MI", row) for row in rows])
        self.assertEqual(value, 9_000)
        self.assertEqual([(row["code"], row["amountBrl"]) for row in accounts], [("6.02.01", -9_000)])

    def test_separate_purchases_exclude_sale_proceeds_even_if_investments_are_named(self):
        document = filing("000111")
        sale = "Recebimento pela venda de imobilizado, investimento e intangíveis"
        purchases = [
            ("6.02.01", "Adições de imobilizado", -8),
            ("6.02.03", "Adições de outros ativos intangíveis", -2),
        ]
        rows = cash_flows(document, [purchases[0], ("6.02.02", sale, 7), purchases[1]])
        value, accounts = _capex([("DFC_MI", row) for row in rows])
        self.assertEqual(value, 10_000)
        self.assertEqual(
            [(row["code"], row["amountBrl"]) for row in accounts],
            [("6.02.01", -8_000), ("6.02.03", -2_000)],
        )
        for label, receipt in (
            (sale, -7),
            ("Recebimento pela venda de imobilizado e investimento em intangíveis", 7),
        ):
            with self.subTest(label=label, receipt=receipt), self.assertRaisesRegex(ValueError, "outros fluxos"):
                _capex([("DFC_MI", row) for row in cash_flows(document, [*purchases, ("6.02.02", label, receipt)])])

    def test_refuses_an_outflow_of_fixed_or_intangible_assets_left_out_of_capex(self):
        document = filing("000111")
        purchases = [
            ("6.02.01", "Adições de imobilizado", -8),
            ("6.02.03", "Adições de outros ativos intangíveis", -2),
        ]
        for value, refused in ((-900, True), (0, False)):
            rows = [("DFC_MI", row) for row in cash_flows(document, [*purchases, ("6.02.05", "Imobilizado em curso", value)])]
            with self.subTest(value=value):
                if refused:
                    with self.assertRaisesRegex(ValueError, "sem classificação"):
                        _capex(rows)
                else:
                    self.assertEqual(_capex(rows)[0], 10_000)
        detail = cash_flows(document, [*purchases, ("6.02.01.01", "Imobilizado em curso", -3)])
        self.assertEqual(_capex([("DFC_MI", row) for row in detail])[0], 10_000)

    def test_zero_aggregate_does_not_hide_complete_separate_purchases(self):
        document = filing("000111")
        details = [
            ("6.02.11", "Aquisição de Ativos Intangíveis", -7),
            ("6.02.12", "Aquisição de Ativos Imobilizados", -3),
        ]
        zero_total = ("6.02.05", "Compra de Ativos Intangíveis e Imobilizado", 0)
        rows = cash_flows(document, [zero_total, *details])
        value, accounts = _capex([("DFC_MI", row) for row in rows])
        self.assertEqual(value, 10_000)
        self.assertEqual([account["code"] for account in accounts], ["6.02.11", "6.02.12"])
        with self.assertRaisesRegex(ValueError, "sobrepostas"):
            _capex([("DFC_MD", rows[0]), *(("DFC_MI", row) for row in rows[1:])])
        with self.assertRaisesRegex(ValueError, "sobrepostas"):
            _capex([("DFC_MI", {**rows[0], "VL_CONTA": -10}), *(("DFC_MI", row) for row in rows[1:])])
        with self.assertRaisesRegex(ValueError, "zerado"):
            _capex([("DFC_MI", rows[0]), ("DFC_MI", {**rows[1], "CD_CONTA": "6.02.05.01"})])

    def test_recognizes_explicit_software_acquisition_and_development_as_intangible(self):
        document = filing("000111")
        label = "Aquisição e Desenvolvimento de Softwares"
        property_purchase = ("6.02.02", "Aquisição de Imobilizado", -145_242)
        rows = cash_flows(document, [property_purchase, ("6.02.03", label, -142_031)])
        value, accounts = _capex([("DFC_MI", row) for row in rows])
        self.assertEqual(value, 287_273_000)
        self.assertEqual(accounts[-1]["key"], "capexIntangible")
        self.assertEqual(accounts[-1]["amountBrl"], -142_031_000)

        for description, signed_value, reason in (
            (label, 142_031, "entrada de caixa"),
            (f"{label} e serviços de manutenção", -142_031, "indisponíveis"),
        ):
            with self.subTest(description=description), self.assertRaisesRegex(ValueError, reason):
                rows = cash_flows(document, [property_purchase, ("6.02.03", description, signed_value)])
                _capex([("DFC_MI", row) for row in rows])

    def test_requires_gross_capex_for_both_asset_classes_and_preserves_reported_zero(self):
        document = filing("000111")
        property_only = [("6.02.01", "Imobilizado", -9)]
        for rows, reason in (
            (property_only, "indisponíveis"),
            (property_only + [("6.02.02", "Aquisição e venda de intangível", -2)], "outros fluxos"),
            ([("6.02.01", "Adições ao imobilizado, intangível e investimentos", -14)], "outros fluxos"),
            (property_only + [("6.02.02", "Aquisição de intangível", 2)], "entrada de caixa"),
            (property_only + [("6.02.01", "Aquisição de intangível", -2)], "conflitantes"),
        ):
            with self.subTest(rows=rows), self.assertRaisesRegex(ValueError, reason):
                _capex([("DFC_MD", row) for row in cash_flows(document, rows)])
        value, _ = _capex([("DFC_MD", row) for row in cash_flows(document, [
            *property_only, ("6.02.02", "Aquisição de intangível", 0),
        ])])
        self.assertEqual(value, 9_000)

    def test_uses_exact_roic_archive_filing_scope_and_demonstrated_opening(self):
        document = {**filing("018627", version=1), "ID_DOC": "154938"}
        annual = annual_statements(document)
        for stage in ("opening", "closing"):
            annual[stage]["BPP"]["2.03"]["DS_CONTA"] = "Patrimônio Líquido"
        observation = observe_roic("018627", 2025, {
            **document, "LINK_DOC": classification_url(document["LINK_DOC"]),
        }, annual)
        roic = {
            "manifest": {"asOf": "2026-11-18", "years": [2024, 2025], "methodologyVersion": "roic-dfp-comparisons.v2"},
            "companies": [{"name": "COMPANHIA", "observations": [observation]}],
        }
        selection = {"schemaVersion": "1.0.0", "asOf": "2026-11-18", "companies": [{"cvmCode": 18627, "name": "COMPANHIA"}]}
        directory = {"schemaVersion": "1.0.0", "asOf": "2026-11-18", "companies": ["COMPANHIA"]}
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "dfp_cia_aberta_2025.zip"
            assets, liabilities = balance_accounts(document)
            target = cash_flows(document, [("6.02.02", "Aquisição de imobilizado e intangível", -4)])
            wrong_version = cash_flows({**document, "VERSAO": 2}, [("6.02.02", "Aquisição de imobilizado e intangível", -60)])
            wrong_period = [{**target[0], "ORDEM_EXERC": "PENÚLTIMO", "VL_CONTA": -100}]
            wrong_basis = [{**target[0], "VL_CONTA": -75}]
            with ZipFile(path, "w") as archive:
                archive.writestr("dfp_cia_aberta_2025.csv", csv_bytes([document], document))
                archive.writestr("dfp_cia_aberta_BPA_ind_2025.csv", csv_bytes(assets, assets[0]))
                archive.writestr("dfp_cia_aberta_BPP_ind_2025.csv", csv_bytes(liabilities, liabilities[0]))
                archive.writestr("dfp_cia_aberta_DFC_MD_ind_2025.csv", csv_bytes(target + wrong_version + wrong_period, target[0]))
                archive.writestr("dfp_cia_aberta_DFC_MI_con_2025.csv", csv_bytes(wrong_basis, wrong_basis[0]))
            roic["manifest"]["archives"] = [{"kind": "dfp", "year": 2025, "sha256": archive_sha256(path)}]
            snapshot = create_sector_reinvestment(selection, directory, roic, Path(tmp))
            roic["manifest"]["archives"][0]["sha256"] = "0" * 64
            with self.assertRaisesRegex(ValueError, "difere"):
                create_sector_reinvestment(selection, directory, roic, Path(tmp))
        result = snapshot["companies"][0]
        self.assertEqual(result["filing"], observation["filing"])
        self.assertEqual(result["inputs"]["nopatBrl"], 19_800)
        self.assertEqual(result["inputs"]["openingWorkingCapitalBrl"], 13_000)
        self.assertEqual(result["inputs"]["closingWorkingCapitalBrl"], 16_000)
        self.assertEqual(result["inputs"]["reinvestmentBrl"], 7_000)
        self.assertAlmostEqual(result["value"], 19_800 / 7_000)
        # O exercício de 2024 não tem arquivo no lote, e a janela fica só com o de 2025.
        self.assertEqual(result["inputs"]["workingCapitalHistory"], [
            {"year": 2025, "openingBrl": 13_000, "closingBrl": 16_000, "filingUrl": observation["filing"]["filingUrl"]},
        ])

    def test_retains_negative_reinvestment_amounts_and_requires_all_balance_lines(self):
        document = filing("000111")
        observation = observe_roic("000111", 2025, document, annual_statements(document))
        assets, liabilities = balance_accounts(document, inventories=30)
        account_keys = {"1.01.03": "Receivables", "1.01.04": "Inventories", "2.01.02": "Suppliers"}
        accounts = {}
        for statement, rows in (("BPA", assets), ("BPP", liabilities)):
            for row in rows:
                stage = "opening" if row["ORDEM_EXERC"] == "PENÚLTIMO" else "closing"
                accounts[stage + account_keys[row["CD_CONTA"]]] = (statement, row)
        capex = [("DFC_MI", row) for row in cash_flows(document, [("6.02.02", "Aquisição de imobilizado e intangível", -4)])]
        result = _reinvestment("COMPANHIA", observation, accounts, capex, False)
        self.assertIsNone(result["value"])
        self.assertEqual(result["inputs"]["reinvestmentBrl"], -15_000)
        self.assertIn("menor ou igual a zero", result["reason"])
        blank = {
            key: (statement, {**row, "VL_CONTA": "0"}) if key.startswith("opening") else (statement, row)
            for key, (statement, row) in accounts.items()
        }
        result = _reinvestment("COMPANHIA", observation, blank, capex, False)
        self.assertEqual((result["inputs"], result["reason"]), (None, BLANK_BALANCE))
        del accounts["openingInventories"]
        result = _reinvestment("COMPANHIA", observation, accounts, capex, False)
        self.assertIsNone(result["inputs"])
        self.assertIn("1.01.04", result["reason"])

    def test_uses_audited_capex_scope_only_for_the_exact_consolidated_filing_and_account(self):
        document = filing("006343", version=1)
        observation = observe_roic("006343", 2025, document, annual_statements(document))
        observation["filing"]["filingUrl"] = (
            "https://www.rad.cvm.gov.br/ENETCONSULTA/frmDownloadDocumento.aspx"
            "?CodigoInstituicao=1&NumeroSequencialDocumento=155493"
        )
        assets, liabilities = balance_accounts(document)
        accounts = {}
        account_keys = {"1.01.03": "Receivables", "1.01.04": "Inventories", "2.01.02": "Suppliers"}
        for statement, rows in (("BPA", assets), ("BPP", liabilities)):
            for row in rows:
                stage = "opening" if row["ORDEM_EXERC"] == "PENÚLTIMO" else "closing"
                accounts[stage + account_keys[row["CD_CONTA"]]] = (statement, row)
        purchases, sale = cash_flows(document, [
            ("6.02.02", "Adições ao Imobilizado", -447_934),
            ("6.02.04", "Venda de bens do imobilizado", 4_715),
        ])
        purchases["GRUPO_DFP"] = "DF Consolidado - Demonstração do Fluxo de Caixa (Método Indireto)"
        result = _reinvestment("TUPY S.A.", observation, accounts, [("DFC_MI", purchases), ("DFC_MI", sale)], False)
        inputs = result["inputs"]
        self.assertEqual(inputs["capexBrl"], 447_934_000)
        self.assertEqual(inputs["capexReview"], {
            "documentUrl": "https://api.mziq.com/mzfilemanager/v2/d/5ab6a371-dd2f-452a-b6b2-22c97ed0abbb/"
                           "e1a13af4-e0af-5e7e-c099-6a2d3ace78ea?origin=2",
            "page": 23,
            "accountCode": "6.02.02",
        })
        self.assertEqual(inputs["accounts"][-1]["label"], "Adições ao Imobilizado")
        self.assertEqual(inputs["accounts"][-1]["key"], "capex")

        for changes in (
            {"CD_CVM": "000111"},
            {"VERSAO": 2},
            {"DT_INI_EXERC": "2025-04-01"},
            {"GRUPO_DFP": "DF Individual - Demonstração do Fluxo de Caixa (Método Indireto)"},
            {"CD_CONTA": "6.02.03"},
            {"DS_CONTA": "Adições de imobilizado"},
            {"VL_CONTA": -447_933},
        ):
            with self.subTest(changes=changes):
                revised = _reinvestment("TUPY S.A.", observation, accounts, [("DFC_MI", {**purchases, **changes})], False)
                self.assertIsNone(revised["inputs"])

        for changes in ({"filingUrl": document["LINK_DOC"]}, {"version": 2}, {"basis": "individual"}):
            with self.subTest(changes=changes):
                superseded = {**observation, "filing": {**observation["filing"], **changes}}
                revised = _reinvestment("TUPY S.A.", superseded, accounts, [("DFC_MI", purchases)], False)
                self.assertIsNone(revised["inputs"])

        replacements = cash_flows(document, [("6.02.02", "Adições ao imobilizado e intangível", -447_934)])
        revised = _reinvestment("TUPY S.A.", observation, accounts, [("DFC_MI", replacements[0])], False)
        self.assertEqual(revised["inputs"]["capexBrl"], 447_934_000)
        self.assertNotIn("capexReview", revised["inputs"])


class SeparateAssetsTest(unittest.TestCase):
    document = filing("000111")

    def capex(self, *accounts):
        value, details = _capex([("DFC_MI", row) for row in cash_flows(self.document, accounts)])
        return value, [account["key"] for account in details]

    def test_adds_contract_property_and_biological_purchases_reported_separately(self):
        base = ("6.02.01", "Aquisição de imobilizado e intangível", -10)
        for label, key in (
            ("Em ativos de contrato - infraestrutura de distribuição e gás", "capexContract"),
            ("Infraestrutura da transmissão - ativo contratual", "capexContract"),
            ("Pagamentos para aquisição de propriedades para  investimentos (shopping centers)", "capexInvestmentProperty"),
            ("Aplicações em ativo biológico não corrente", "capexBiological"),
            ("Adição de plantio e compras de madeira em pé", "capexBiological"),
            ("Formação de ativo biológico", "capexBiological"),
        ):
            with self.subTest(label=label):
                self.assertEqual(self.capex(base, ("6.02.02", label, -4)), (14_000, ["capex", key]))
        self.assertEqual(self.capex(base, ("6.02.02", "Baixas em Propriedade para investimento", 5))[0], 10_000)

    def test_accepts_single_line_with_fixed_intangible_and_other_assets(self):
        for label in (
            "Aplicações no imobilizado, intangível e ativo contratual - Infra-estrutura em construção",
            "Aquisições no ativo intangível, ativos de contrato, imobilizado e obrigação especiais",
            "Aquisição de ativos imobilizados, intangível e propriedade para investimento",
            "Adições ao ativo imobilizado para investimento e intangível",
        ):
            with self.subTest(label=label):
                self.assertEqual(self.capex(("6.02.01", label, -7)), (7_000, ["capex"]))
        with self.assertRaisesRegex(ValueError, "outros fluxos"):
            self.capex(("6.02.01", "Adições ao imobilizado, intangível e investimentos", -7))

    def test_property_company_needs_no_fixed_asset_line_and_unknown_outflow_is_refused(self):
        only = ("6.02.01", "Aquisições de Propriedades Para Investimento", -7)
        self.assertEqual(self.capex(only), (7_000, ["capexInvestmentProperty"]))
        with self.assertRaisesRegex(ValueError, "indisponíveis"):
            self.capex(("6.02.01", "Aquisição de Ativos de Contrato", -7))
        with self.assertRaisesRegex(ValueError, "sem classificação"):
            self.capex(
                ("6.02.02", "Aquisição de imobilizado e intangível", -7),
                ("6.02.03", "Reclassificação de ativo de contrato", -7),
            )

    def test_fleet_counts_purchases_above_the_book_value_of_sold_vehicles(self):
        rows = [("DFC_MI", row) for row in cash_flows(self.document, [
            ("6.01.01.03", "Custo de venda de ativos desmobilizados (nota 10)", 60),
            ("6.01.03.02", "Compra de ativo imobilizado operacional para locação", -100),
        ])]
        value, accounts = _fleet(rows, RENTAL_FLEETS["024716"])
        self.assertEqual(value, 40_000)
        self.assertEqual([account["key"] for account in accounts], ["fleetPurchases", "fleetDisposals"])
        with self.assertRaisesRegex(ValueError, "conferência"):
            _fleet(rows[1:], RENTAL_FLEETS["024716"])
        with self.assertRaisesRegex(ValueError, "sem classificação"):
            _fleet(rows, None)
        self.assertEqual(_fleet(rows[:1], None), (0, []))

    def test_marks_concession_works_without_their_own_purchase_line(self):
        rows = [("DFC_MI", row) for row in cash_flows(self.document, [
            ("6.01.01.11", "Custo de implementação de infraestrutura", 17),
            ("6.01.01.14", "Receita de implementação de infraestrutura", -22),
        ])]
        self.assertEqual(_infrastructure_revenue(rows)["code"], "6.01.01.14")
        self.assertIsNone(_infrastructure_revenue(rows[:1]))
