"""Testa a separação dos trimestres com ZIPs mínimos no formato da CVM."""

import tempfile
import unittest
from datetime import date

from test_trailing_accounts import BANK, CODE, EBIT, INCOME, MINORITY, PARENT, REVENUE, Bundle, annual

from apps.pipeline.src.moat_cvm.quarterly_results import (
    EMPTY, MISSING, NEGATIVE, SCOPE, UNEVEN, create_quarterly_results,
)
from apps.pipeline.src.moat_cvm.sector_multiples import METHOD as BASE_METHOD

ENDS = ("03-31", "06-30", "09-30")
STARTS = ("01-01", "04-01", "07-01")
SOLD = ("3.10", "Resultado Líquido de Operações Descontinuadas")


def dre(revenue, sold=0):
    """EBIT de 20% e lucro de 10% da receita."""
    return {
        ("DRE", "con"): [
            (*REVENUE, revenue), (*EBIT, revenue // 5), (*SOLD, sold), (*INCOME, revenue // 10),
            (*PARENT, revenue // 10), (*MINORITY, 0),
        ],
        ("DRE", "ind"): [("3.11", "Lucro/Prejuízo do Período", revenue // 10)],
    }


class QuarterlyResultsTest(unittest.TestCase):
    def build(
        self, *, before=(100, 200, 300, 400), base=(200, 300, 400, 500), new=(300, 400, 500), sold=0,
        totals=None, column=True, company=None, published=None, code=CODE, missing=(), closing=None,
        cutoff=date(2026, 12, 23),
    ):
        """Receita de cada trimestre em milhares. `totals` troca os nove meses de um ano."""
        dfp, old, current = Bundle("dfp", 2025), Bundle("itr", 2025), Bundle("itr", 2026)
        dfp.filing(code, "2025-12-31", "2026-03-01", {
            ("ÚLTIMO", "2025-01-01", "2025-12-31"): dre(sum(base), sold),
            ("PENÚLTIMO", "2024-01-01", "2024-12-31"): dre(sum(before)),
        })

        def periods(order, year, values, index):
            total = (totals or {}).get((year, index), sum(values[: index + 1]))
            result = {(order, f"{year}-01-01", f"{year}-{ENDS[index]}"): dre(total)}
            if index and column:
                result[order, f"{year}-{STARTS[index]}", f"{year}-{ENDS[index]}"] = dre(values[index])
            return result

        for index in range(3):
            old.filing(code, f"2025-{ENDS[index]}", f"2025-1{index}-01", {
                **periods("ÚLTIMO", 2025, base, index), **periods("PENÚLTIMO", 2024, before, index),
            })
        for index in set(range(len(new))) - set(missing):
            current.filing(code, f"2026-{ENDS[index]}", f"2026-1{index}-10", periods("ÚLTIMO", 2026, new, index))
        files = [dfp, old, current]
        if closing:
            files.append(Bundle("dfp", 2026))
            files[-1].filing(code, "2026-12-31", "2027-02-10", {
                ("ÚLTIMO", "2026-01-01", "2026-12-31"): dre(closing),
            })
        company = company or annual(
            revenueBrl=sum(base) * 1000, ebitBrl=sum(base) * 200, netIncomeBrl=sum(base) * 100,
        )
        reference = {
            "manifest": {"methodologyVersion": BASE_METHOD, "asOf": "2026-11-18", "year": 2025},
            "companies": [company],
        }
        with tempfile.TemporaryDirectory() as directory:
            archives = {(item.kind, item.year): item.write(directory) for item in files}
            snapshot = create_quarterly_results(reference, {"A": code}, archives, cutoff, published)
        return snapshot["companies"][0]

    def revenue(self, **changes):
        return [
            quarter["revenueBrl"] if quarter["revenueBrl"] is None else quarter["revenueBrl"] // 1000
            for quarter in self.build(**changes)["quarters"]
        ]

    def test_separates_eleven_quarters_and_derives_the_fourth(self):
        company = self.build()
        self.assertEqual(self.revenue(), [100, 200, 300, 400, 200, 300, 400, 500, 300, 400, 500])
        last_of_year = company["quarters"][7]
        self.assertEqual((last_of_year["endDate"], last_of_year["form"]), ("2025-12-31", "DFP"))
        self.assertEqual((last_of_year["ebitBrl"], last_of_year["netIncomeBrl"]), (100_000, 50_000))
        self.assertTrue(last_of_year["filingUrl"].startswith("https://"))

    def test_adds_the_fourth_quarter_as_soon_as_the_next_annual_report_arrives(self):
        cutoff = date(2027, 3, 1)
        company = self.build(closing=1900, cutoff=cutoff)
        self.assertEqual(self.revenue(closing=1900, cutoff=cutoff)[-4:], [300, 400, 500, 700])
        last = company["quarters"][-1]
        # O lucro anual da base é o de 2025 e não pode entrar no 4º trimestre de 2026.
        self.assertEqual((last["endDate"], last["form"], last["netIncomeBrl"]), ("2026-12-31", "DFP", 70_000))
        # Se o arquivo da CVM faltar em uma coleta, a série publicada não perde o trimestre.
        published = {"manifest": {"asOf": "2026-11-18"}, "companies": [company]}
        self.assertEqual(self.build(published=published, cutoff=cutoff), company)

    def test_uses_the_difference_without_the_three_month_column(self):
        self.assertEqual(self.revenue(column=False), self.revenue())

    def test_ends_at_the_latest_filing(self):
        self.assertEqual(len(self.build(new=(300,))["quarters"]), 9)
        self.assertEqual(len(self.build(new=())["quarters"]), 8)

    def test_withholds_quarters_that_do_not_add_up(self):
        quarters = self.build(totals={(2025, 2): 1300}, base=(200, 300, 400, 900))["quarters"]
        self.assertEqual([quarter["gaps"].get("revenueBrl") for quarter in quarters[4:6]], [UNEVEN, UNEVEN])
        self.assertEqual(quarters[6]["revenueBrl"], 400_000)
        # No ano seguinte, a diferença só se confirma com os nove meses.
        partial = self.build(totals={(2025, 2): 1300}, base=(200, 300, 400, 900), new=(300,))["quarters"]
        self.assertEqual(partial[8]["gaps"]["revenueBrl"], UNEVEN)
        self.assertEqual(quarters[8]["revenueBrl"], 300_000)

    def test_withholds_the_fourth_quarter_when_a_business_leaves_the_year(self):
        quarter = self.build(sold=80)["quarters"][7]
        self.assertEqual((quarter["revenueBrl"], quarter["ebitBrl"]), (None, None))
        self.assertEqual(quarter["gaps"], {"revenueBrl": SCOPE, "ebitBrl": SCOPE})
        # O lucro inclui a operação vendida nos dois períodos.
        self.assertEqual(quarter["netIncomeBrl"], 50_000)

    def test_withholds_empty_and_impossible_values(self):
        empty = self.build(new=(0,))["quarters"][8]
        self.assertEqual(set(empty["gaps"].values()), {EMPTY})
        shrunk = self.build(before=(100, 200, 300, -100))["quarters"][3]
        self.assertEqual(shrunk["gaps"]["revenueBrl"], NEGATIVE)

    def test_banks_only_have_income(self):
        quarter = self.build(code=BANK, company=annual(
            metric="ROE", revenueBrl=None, ebitBrl=None, ebitdaBrl=None, netDebtBrl=None, netIncomeBrl=140_000,
        ))["quarters"][7]
        self.assertEqual((quarter["netIncomeBrl"], quarter["revenueBrl"], quarter["gaps"]), (50_000, None, {}))

    def test_keeps_the_published_series_until_the_new_annual_filing(self):
        waiting = annual(filing=None, gaps={"netIncomeBrl": "DFP ainda não entregue."})
        self.assertEqual(self.build(company=waiting)["gap"], "DFP ainda não entregue.")
        series = self.build()
        published = {"manifest": {"asOf": "2026-11-18"}, "companies": [series]}
        self.assertEqual(self.build(company=waiting, published=published), series)

    def test_marks_a_quarter_without_filing(self):
        quarters = self.build(missing=(1,))["quarters"]
        self.assertEqual(quarters[9]["gaps"], dict.fromkeys(("revenueBrl", "ebitBrl", "netIncomeBrl"), MISSING))
        self.assertIsNone(quarters[9]["filingUrl"])
        self.assertEqual(quarters[10]["revenueBrl"], 500_000)


if __name__ == "__main__":
    unittest.main()
