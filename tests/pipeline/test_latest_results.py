"""Testa o último balanço e o anterior com ZIPs mínimos no formato da CVM."""

import tempfile
import unittest
from datetime import date

from test_trailing_accounts import BALANCE, CODE, Bundle, annual, results

from apps.pipeline.src.moat_cvm.latest_results import create_latest_results
from apps.pipeline.src.moat_cvm.sector_multiples import METHOD as BASE_METHOD
from apps.pipeline.src.moat_cvm.trailing_accounts import EMPTY

CUTOFF = date(2027, 3, 1)


def statements(*values):
    return {**results(*values), **BALANCE}


class LatestResultsTest(unittest.TestCase):
    def build(
        self, *, interims=("03-31", "06-30", "09-30"), closing=None, company=None, cutoff=CUTOFF, published=None,
        again=False,
    ):
        """Receita, EBIT e lucro acumulados crescem 100, 30 e 10 mil por trimestre."""
        dfp, old, new, late = Bundle("dfp", 2025), Bundle("itr", 2025), Bundle("itr", 2026), Bundle("dfp", 2026)
        dfp.filing(CODE, "2025-12-31", "2026-03-01", {
            ("ÚLTIMO", "2025-01-01", "2025-12-31"): statements(1000, 200, 100, 40, -50),
        })
        for index, end in enumerate(("03-31", "06-30", "09-30"), 1):
            before = statements(200 * index, 40 * index, 20 * index, 10 * index, -10)
            old.filing(CODE, f"2025-{end}", f"2025-1{index - 1}-15", {
                ("ÚLTIMO", "2025-01-01", f"2025-{end}"): before,
            })
            if end in interims:
                periods = {
                    ("ÚLTIMO", "2026-01-01", f"2026-{end}"):
                        statements(300 * index, 70 * index, 30 * index, 10 * index, -10),
                    ("PENÚLTIMO", "2025-01-01", f"2025-{end}"): before,
                }
                new.filing(CODE, f"2026-{end}", f"2026-1{index - 1}-15", periods)
                if again and end == "09-30":
                    new.filing(CODE, f"2026-{end}", "2026-12-28", periods, version=2)
        files = [dfp, old, new]
        if closing:
            late.filing(CODE, "2026-12-31", "2027-02-10", {
                ("ÚLTIMO", "2026-01-01", "2026-12-31"): closing,
                ("PENÚLTIMO", "2025-01-01", "2025-12-31"): statements(1000, 200, 100, 40, -50),
            })
            files.append(late)
        base = {
            "manifest": {"methodologyVersion": BASE_METHOD, "asOf": "2026-11-18", "year": 2025},
            "companies": [company or annual()],
        }
        with tempfile.TemporaryDirectory() as directory:
            archives = {(item.kind, item.year): item.write(directory) for item in files}
            snapshot = create_latest_results(base, {"A": CODE}, archives, cutoff, published)
        return snapshot["companies"][0]

    def test_puts_the_quarter_beside_the_one_before_it(self):
        row = self.build()
        current, previous = row["current"], row["previous"]
        self.assertEqual((current["referenceDate"], previous["referenceDate"]), ("2026-09-30", "2026-06-30"))
        # Ano + período novo − mesmo período do ano anterior.
        self.assertEqual((current["netIncomeBrl"], previous["netIncomeBrl"]), (130_000, 120_000))
        # EBIT de 290 e 260, alíquota de 34% e capital de 500 + 500 − 100 nas duas pontas.
        self.assertAlmostEqual(current["returnRate"], 290 * 0.66 / 900)
        self.assertAlmostEqual(previous["returnRate"], 260 * 0.66 / 900)
        self.assertAlmostEqual(current["leverage"], 400 / 330)
        self.assertEqual((current["gaps"], row["gap"]), ({}, None))

    def test_the_first_quarter_is_compared_with_the_published_year(self):
        row = self.build(interims=("03-31",))
        previous = row["previous"]
        self.assertEqual((previous["form"], previous["referenceDate"]), ("DFP", "2025-12-31"))
        self.assertEqual((previous["netIncomeBrl"], previous["returnRate"]), (100_000, 0.1))
        self.assertAlmostEqual(previous["leverage"], 300 / 240)

    def test_uses_the_new_annual_report_before_the_base_moves(self):
        row = self.build(closing=statements(1500, 300, 160, 60, -50))
        current = row["current"]
        self.assertEqual((current["form"], current["referenceDate"]), ("DFP", "2026-12-31"))
        self.assertEqual((current["startDate"], current["netIncomeBrl"]), ("2026-01-01", 160_000))
        self.assertAlmostEqual(current["returnRate"], 300 * 0.66 / 900)
        self.assertAlmostEqual(current["leverage"], 400 / 360)
        self.assertEqual(row["previous"]["referenceDate"], "2026-09-30")
        # Só entra depois de chegar à CVM.
        early = self.build(closing=statements(1500, 300, 160, 60, -50), cutoff=date(2027, 2, 9))
        self.assertEqual(early["current"]["referenceDate"], "2026-09-30")

    def test_the_new_annual_report_does_not_need_last_years_accounts(self):
        gaps = {"shares": "Sem escala.", "ebitdaBrl": "Sem depreciação.", "revenueBrl": "Ausente."}
        row = self.build(
            closing=statements(1500, 300, 160, 60, -50), company=annual(ebitdaBrl=None, revenueBrl=None, gaps=gaps),
        )
        self.assertAlmostEqual(row["current"]["leverage"], 400 / 360)
        self.assertEqual(row["previous"]["gaps"], {"leverage": "Sem depreciação."})

    def test_a_blank_annual_report_is_missing_data_and_not_zero_profit(self):
        row = self.build(closing=statements(0, 0, 0, 0, 0))
        self.assertIsNone(row["current"]["netIncomeBrl"])
        self.assertEqual(row["current"]["gaps"]["netIncomeBrl"], EMPTY)

    def test_a_restatement_keeps_the_first_delivery_date(self):
        current = self.build(again=True)["current"]
        self.assertEqual(
            (current["version"], current["firstReceivedAt"], current["receivedAt"]), (2, "2026-12-15", "2026-12-28"),
        )

    def test_the_published_batch_fills_what_the_new_base_no_longer_has(self):
        published = {"companies": [self.build()]}
        filing = {**annual()["filing"], "referenceDate": "2025-12-31"}
        # Base nova, ainda sem ITR posterior: o anterior é o último trimestre publicado.
        old = {**published["companies"][0]}
        old["current"] = {**old["current"], "referenceDate": "2025-09-30", "receivedAt": "2025-11-10"}
        row = self.build(interims=(), company=annual(filing=filing), published={"companies": [old]})
        self.assertEqual(
            (row["current"]["referenceDate"], row["previous"]["referenceDate"]), ("2025-12-31", "2025-09-30"),
        )
        # Na coleta seguinte, o anterior continua o mesmo.
        self.assertEqual(self.build(interims=(), published={"companies": [row]}), row)
        # Quem ainda não entregou a DFP da base nova mantém os dois balanços.
        waiting = annual(filing=None, gaps={"netIncomeBrl": "DFP indisponível."})
        self.assertEqual(self.build(company=waiting, published=published), published["companies"][0])
        self.assertEqual(self.build(company=waiting)["gap"], "DFP indisponível.")
        # Um arquivo da CVM ausente não faz a lista voltar ao trimestre anterior.
        self.assertEqual(self.build(interims=("03-31",), published=published), published["companies"][0])


if __name__ == "__main__":
    unittest.main()
