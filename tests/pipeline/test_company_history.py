"""Testa as séries dos gráficos da ficha com ZIPs mínimos no formato da CVM."""

import tempfile
import unittest
from datetime import date

from test_trailing_accounts import BALANCE, BANK, CODE, EBIT, INCOME, MINORITY, PARENT, REVENUE, Bundle, annual

from apps.pipeline.src.moat_cvm.company_history import (
    ALONE, BLANK_BALANCE, METHOD, NO_BALANCE, UNCLEAR_PAYMENT, create_company_history,
)
from apps.pipeline.src.moat_cvm.sector_multiples import METHOD as BASE_METHOD

GROSS = ("3.03", "Resultado Bruto")
CASH = ("6.01", "Caixa Líquido Atividades Operacionais")
ENDS = ("03-31", "06-30", "09-30", "12-31")


def flows(revenue, cash=None, basis="con"):
    """Resultado bruto de 40% da receita, EBIT de 20% e lucro de 10%, tudo em milhares."""
    accounts = [(*REVENUE, revenue), (*GROSS, revenue * 2 // 5), (*EBIT, revenue // 5), (*INCOME, revenue // 10)]
    return {
        ("DRE", basis): [*accounts, (*PARENT, revenue // 10), (*MINORITY, 0)],
        ("DFC_MI", basis): [(*CASH, revenue // 2 if cash is None else cash)],
    }


def balance(debt):
    """O balanço de base, com a dívida de curto prazo trocada e o patrimônio fechando a conta."""
    change = {"2.01.04": debt, "2.01": debt, "2.03": 700 - debt}
    return {
        **{key: rows for key, rows in BALANCE.items() if key[0] == "BPA"},
        ("BPP", "con"): [(code, label, change.get(code, value)) for code, label, value in BALANCE["BPP", "con"]],
    }


class CompanyHistoryTest(unittest.TestCase):
    def build(self, *, company=None, edit=None, incomes=None, published=None, code=CODE, older=True):
        files = {("dfp", year): Bundle("dfp", year) for year in range(2021, 2026)}
        for year in range(2021, 2026):
            files["dfp", year].filing(code, f"{year}-12-31", f"{year + 1}-03-01", {
                ("ÚLTIMO", f"{year}-01-01", f"{year}-12-31"): {**flows(year - 2020), **balance(year - 2000)}
                if year < 2025 else {**flows(1400), **balance(250)},
                ("PENÚLTIMO", f"{year - 1}-01-01", f"{year - 1}-12-31"): {**flows(1000), **balance(240)},
            })
        for year, values in ((2024, (100, 200, 300)), (2025, (200, 300, 400)), (2026, (300, 400, 500))):
            if year == 2024 and not older:
                continue
            files["itr", year] = Bundle("itr", year)
            for index in range(3):
                end = f"{year}-{ENDS[index]}"
                files["itr", year].filing(code, end, f"{year}-1{index}-10", {
                    ("ÚLTIMO", f"{year}-01-01", end): {**flows(sum(values[: index + 1])), **balance(100 + year - 2020 + index)},
                    ("PENÚLTIMO", f"{year - 1}-01-01", f"{year - 1}-{ENDS[index]}"): flows(
                        sum((100, 200, 300)[: index + 1]),
                    ),
                })
        if edit:
            edit(files)
        company = company or annual(revenueBrl=1_400_000, ebitBrl=280_000, netIncomeBrl=140_000)
        manifest = {"methodologyVersion": BASE_METHOD, "asOf": "2026-11-18", "year": 2025}
        roe = {"companies": [] if incomes is None else [{
            "name": "A", "observations": [
                {"year": year, "inputs": {"netIncomeBrl": value}} for year, value in incomes.items()
            ],
        }]}
        with tempfile.TemporaryDirectory() as directory:
            snapshot = create_company_history(
                {"manifest": manifest, "companies": [company]}, roe, {"A": code},
                {key: item.write(directory) for key, item in files.items()}, date(2026, 12, 23), published,
            )
        return snapshot["companies"][0]

    def test_years_come_from_each_filing(self):
        years = self.build()["years"]
        self.assertEqual([row["endDate"][:4] for row in years], ["2021", "2022", "2023", "2024", "2025"])
        last = years[-1]
        self.assertEqual(
            [last[key] for key in ("revenueBrl", "grossProfitBrl", "ebitBrl", "totalIncomeBrl", "operatingCashBrl")],
            [1_400_000, 560_000, 280_000, 140_000, 700_000],
        )
        # Dívida de 250 + 300 e caixa de 100. As aplicações de 900 não entram.
        self.assertEqual((last["grossDebtBrl"], last["netDebtBrl"]), (550_000, 450_000))
        self.assertEqual(set(last["gaps"]) - {"ebitdaBrl", "workingCapitalChangeBrl", "dividendsJcpBrl"}, set())

    def test_quarter_flows_subtract_and_balances_do_not(self):
        quarters = {row["endDate"]: row for row in self.build()["quarters"]}
        self.assertEqual(len(quarters), 11)
        self.assertEqual(quarters["2025-06-30"]["operatingCashBrl"], 150_000)
        self.assertEqual(quarters["2025-12-31"]["operatingCashBrl"], 700_000 - 450_000)
        self.assertEqual(quarters["2025-12-31"]["grossProfitBrl"], 560_000 - 360_000)
        self.assertEqual(quarters["2025-12-31"]["grossDebtBrl"], 550_000)
        self.assertEqual(quarters["2024-12-31"]["grossDebtBrl"], 540_000)
        self.assertEqual(quarters["2024-06-30"]["grossDebtBrl"], (100 + 4 + 1 + 300) * 1000)
        self.assertEqual(quarters["2026-09-30"]["grossDebtBrl"], (100 + 6 + 2 + 300) * 1000)

    def test_missing_old_quarterly_file_only_hides_its_balances(self):
        first = self.build(older=False)["quarters"][0]
        self.assertEqual(first["gaps"], {"grossDebtBrl": NO_BALANCE, "netDebtBrl": NO_BALANCE})
        self.assertEqual(first["grossProfitBrl"], 40_000)

    def test_individual_statement_does_not_replace_the_consolidated(self):
        def only_individual(files):
            files["dfp", 2022].rows = {
                (statement, "ind"): rows for (statement, _), rows in files["dfp", 2022].rows.items()
            }

        year = self.build(edit=only_individual)["years"][1]
        self.assertIsNone(year["revenueBrl"])
        self.assertIsNone(year["grossDebtBrl"])
        # Os dividendos já saem do balanço individual em todas as empresas.
        self.assertEqual({reason for field, reason in year["gaps"].items() if field != "dividendsJcpBrl"}, {ALONE})

    def test_individual_is_accepted_when_the_next_filing_repeats_it(self):
        def only_individual(revenue):
            labels = {INCOME[1]: "Lucro/Prejuízo do Período", "Patrimônio Líquido Consolidado": "Patrimônio Líquido"}

            def edit(files):
                files["dfp", 2022] = Bundle("dfp", 2022)
                files["dfp", 2022].filing(CODE, "2022-12-31", "2023-03-01", {
                    ("ÚLTIMO", "2022-01-01", "2022-12-31"): {
                        (statement, "ind"): [
                            (code, labels.get(label, label), value) for code, label, value in rows
                            if code not in (PARENT[0], MINORITY[0], "2.03.09")
                        ]
                        for (statement, _), rows in {**flows(revenue), **balance(240)}.items()
                    },
                })
            return edit

        # A DFP de 2023 traz 2022 consolidado com receita de 1.000 e o mesmo balanço.
        year = self.build(edit=only_individual(1000))["years"][1]
        self.assertEqual((year["revenueBrl"], year["ebitBrl"], year["netIncomeBrl"]), (1_000_000, 200_000, 100_000))
        self.assertIsNotNone(year["grossDebtBrl"])
        other = self.build(edit=only_individual(1100))["years"][1]
        self.assertIsNone(other["revenueBrl"])
        self.assertEqual(other["gaps"]["revenueBrl"], ALONE)

    def test_cash_flow_methods_must_agree(self):
        def disagree(files):
            rows = files["dfp", 2023].rows
            rows["DFC_MD", "con"] = [row.replace(";1\n", ";1") + "9" for row in rows["DFC_MI", "con"]]

        year = self.build(edit=disagree)["years"][2]
        self.assertIsNone(year["operatingCashBrl"])
        self.assertIn("divergente", year["gaps"]["operatingCashBrl"])
        self.assertIsNotNone(year["revenueBrl"])

    def test_banks_only_have_income(self):
        company = annual(
            metric="ROE", revenueBrl=None, ebitBrl=None, ebitdaBrl=None, netDebtBrl=None, netIncomeBrl=140_000,
        )
        result = self.build(company=company, incomes={2022: 77_000}, code=BANK)
        self.assertEqual(result["quarters"], [])
        self.assertEqual(result["years"][1]["netIncomeBrl"], 77_000)
        for year in result["years"]:
            self.assertIsNone(year["revenueBrl"])
            self.assertLessEqual(set(year["gaps"]), {"netIncomeBrl", "dividendsJcpBrl"})
            self.assertIsNone(year["ebitdaBrl"])

    def cash(
        self, *, label="Depreciação e amortização", working=True, dividends=-30, group=-30, consolidated=0, dva=60, blank=None, lease=None,
        renamed=None, **company,
    ):
        """Acrescenta depreciação de 60, giro de 80 para 110 e dividendos a todas as DFPs."""
        def add(files):
            for year in range(2021, 2026):
                rows = files["dfp", year].rows
                if year < 2025:
                    # As receitas de base são pequenas demais para ter EBIT.
                    rows["DRE", "con"] = [
                        line.rsplit(";", 1)[0] + ";20" if f";{EBIT[0]};" in line else line for line in rows["DRE", "con"]
                    ]
                more = Bundle("dfp", year)
                giro = lambda clients: {
                    ("BPA", "con"): [
                        ("1.01.03", "Contas a Receber", clients), ("1.01.04", "Estoques", 50 if clients else 0),
                    ],
                    ("BPP", "con"): [("2.01.02", "Fornecedores", 40 if clients else 0)],
                } if working else {}
                more.filing(CODE, f"{year}-12-31", f"{year + 1}-03-01", {
                    ("ÚLTIMO", f"{year}-01-01", f"{year}-12-31"): {
                        **giro(100),
                        ("DFC_MI", "con"): [
                            ("6.01.01.02", label if year == 2023 else "Depreciação e amortização", 60),
                            *([("6.01.01.03", renamed if renamed and year == 2023 else lease, 30)] if lease else []),
                            ("6.03.01", "Dividendos pagos", consolidated),
                        ],
                        ("DVA", "con"): [("7.04.01", "Depreciação, Amortização e Exaustão", -dva)],
                        ("DFC_MI", "ind"): [
                            ("6.03", "Caixa Líquido Atividades de Financiamento", group), ("6.03.01", "Dividendos pagos", dividends),
                        ],
                    },
                    ("PENÚLTIMO", f"{year - 1}-01-01", f"{year - 1}-12-31"): giro(0 if year == blank else 70),
                })
                for key, lines in more.rows.items():
                    rows.setdefault(key, []).extend(lines)

        values = {"revenueBrl": 1_400_000, "ebitBrl": 280_000, "ebitdaBrl": 340_000, "netIncomeBrl": 140_000, **company}
        return self.build(company=annual(**values), edit=add)["years"]

    def test_cash_accounts_follow_the_ebitda_and_working_capital_rules(self):
        years = self.cash()
        # EBIT de 20 mais 60 de depreciação.
        self.assertEqual(years[1]["ebitdaBrl"], (20 + 60) * 1000)
        self.assertEqual(years[-1]["ebitdaBrl"], 340_000)
        self.assertEqual([year["workingCapitalChangeBrl"] for year in years], [30_000] * 5)
        self.assertEqual(years[0]["dividendsJcpBrl"], 30_000)

    def test_unclear_depreciation_needs_an_account_that_matches_the_base_year(self):
        unclear = "Depreciação e impairment"
        self.assertEqual(self.cash(label=unclear)[2]["ebitdaBrl"], 80_000)
        other = self.cash(label=unclear, dva=75)[2]
        self.assertIsNone(other["ebitdaBrl"])
        self.assertIn("epreciação", other["gaps"]["ebitdaBrl"])

    def test_blank_working_capital_is_missing_and_not_zero(self):
        years = self.cash(blank=2022)
        self.assertIsNone(years[1]["workingCapitalChangeBrl"])
        self.assertEqual(years[1]["gaps"]["workingCapitalChangeBrl"], BLANK_BALANCE)
        self.assertEqual(years[2]["workingCapitalChangeBrl"], 30_000)

    def test_separate_depreciation_lines_are_summed_in_every_year(self):
        lease = "Depreciação de direito de uso"
        years = self.cash(lease=lease, dva=90, ebitdaBrl=370_000)
        self.assertEqual([year["ebitdaBrl"] for year in years], [110_000] * 4 + [370_000])
        # Em 2023 a linha muda para um nome que o site não reconhece. A DVA mostra que falta uma parcela.
        renamed = self.cash(lease=lease, renamed="Aluguéis IFRS", dva=90, ebitdaBrl=370_000)[2]
        self.assertEqual(renamed["ebitdaBrl"], 110_000)
        missing = self.cash(lease=lease, renamed="Aluguéis IFRS", dva=89, ebitdaBrl=370_000)[2]
        self.assertIsNone(missing["ebitdaBrl"])

    def test_zero_dividends_need_the_consolidated_to_agree(self):
        self.assertEqual(self.cash(dividends=0, group=0)[0]["dividendsJcpBrl"], 0)
        doubtful = self.cash(dividends=0, group=0, consolidated=-50)[0]
        self.assertIsNone(doubtful["dividendsJcpBrl"])
        self.assertEqual(doubtful["gaps"]["dividendsJcpBrl"], UNCLEAR_PAYMENT)

    def test_missing_working_capital_stays_missing(self):
        year = self.cash(working=False)[0]
        self.assertIsNone(year["workingCapitalChangeBrl"])
        self.assertIsNotNone(year["ebitdaBrl"])

    def test_company_waiting_for_the_new_base_keeps_the_published_series(self):
        published = {"manifest": {"asOf": "2026-11-18", "methodologyVersion": METHOD}, "companies": [self.build()]}
        waiting = annual(filing=None, gaps={"netIncomeBrl": "DFP anual indisponível."})
        self.assertEqual(self.build(company=waiting, published=published), published["companies"][0])
        self.assertEqual(self.build(company=waiting)["gap"], "DFP anual indisponível.")


if __name__ == "__main__":
    unittest.main()
