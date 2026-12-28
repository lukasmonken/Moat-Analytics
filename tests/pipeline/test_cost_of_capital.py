import sys
import unittest
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "apps/pipeline"), str(ROOT / "packages/finance-core/src")]

from src.moat_cost_of_capital import (  # noqa: E402
    MINIMUM_WEEKS,
    company_cost,
    create_cost_of_capital,
    estimate_beta,
    last_full_week,
    latest_cdi,
    long_bond,
    weekly_closes,
)

HEADER = "Tipo Titulo;Data Vencimento;Data Base;Taxa Compra Manha;Taxa Venda Manha;PU Compra Manha\n"
BOND = "Tesouro Prefixado com Juros Semestrais"
RATES = {"riskFree": 0.1178, "premium": 0.0747, "debt": 0.10329}
QUOTE = {"ticker": "AAAA3", "marketCapBrl": 75, "reason": None}
FIRST = date(2021, 12, 20)


def closes(returns):
    """Fechamentos semanais a partir de uma lista de retornos."""
    value, weeks = 100.0, {FIRST: 100.0}
    for number, change in enumerate(returns, 1):
        value *= 1 + change
        weeks[FIRST + timedelta(weeks=number)] = value
    return weeks


def chart(prices):
    days = {day: price for day, price in prices.items()}
    return {
        "timestamp": [int(datetime(day.year, day.month, day.day, 15, tzinfo=UTC).timestamp()) for day in days],
        "indicators": {"adjclose": [{"adjclose": list(days.values())}]},
    }


INDEX_RETURNS = [0.03 if week % 3 == 0 else -0.01 + (week % 5) / 500 for week in range(260)]


class Beta(unittest.TestCase):
    def test_recovers_a_known_slope_and_applies_the_adjustment(self):
        beta = estimate_beta(closes([0.001 + 1.5 * value for value in INDEX_RETURNS]), closes(INDEX_RETURNS))
        self.assertAlmostEqual(beta["raw"], 1.5, places=5)
        self.assertAlmostEqual(beta["adjusted"], 1.5 * 2 / 3 + 1 / 3, places=5)
        self.assertAlmostEqual(beta["standardError"], 0, places=5)
        self.assertEqual(beta["weeks"], 260)

    def test_requires_two_years_and_skips_weeks_without_trades(self):
        index = closes(INDEX_RETURNS)
        stock = closes(INDEX_RETURNS)
        recent = dict(sorted(stock.items())[-MINIMUM_WEEKS:])
        self.assertIsNone(estimate_beta(recent, index))
        del stock[sorted(stock)[100]]
        # Uma semana sem negócio tira os dois retornos que dependem dela.
        self.assertEqual(estimate_beta(stock, index)["weeks"], 258)

    def test_uses_the_last_close_of_each_finished_week(self):
        self.assertEqual(last_full_week(date(2026, 12, 23)), date(2026, 12, 14))
        self.assertEqual(last_full_week(date(2026, 12, 18)), date(2026, 12, 14))
        prices = chart({date(2026, 12, 14): 10.0, date(2026, 12, 18): 11.0, date(2026, 12, 21): 50.0, date(2026, 12, 11): None})
        self.assertEqual(weekly_closes(prices, date(2026, 12, 14)), {date(2026, 12, 14): 11.0})
        self.assertEqual(weekly_closes(None, date(2026, 12, 14)), {})


class Rates(unittest.TestCase):
    def test_reads_the_bond_closest_to_ten_years_on_the_last_day(self):
        rows = [
            "Tesouro Prefixado;01/01/2032;23/12/2026;13,79;13,91;1", f"{BOND};01/01/2033;23/12/2026;13,86;13,98;1",
            f"{BOND};01/01/2037;23/12/2026;13,91;14,03;1", f"{BOND};01/01/2037;22/12/2026;13,80;13,92;1",
            f"{BOND};01/01/2037;28/12/2026;15,00;15,12;1", f"{BOND};01/01/2035;23/12/2026;0,00;0,00;0",
        ]
        payload = (HEADER + "\n".join(rows)).encode("latin1")
        self.assertEqual(
            long_bond(payload, date(2026, 12, 23)), {"rate": 0.1391, "date": "2026-12-23", "maturity": "2037-01-01"},
        )
        with self.assertRaisesRegex(ValueError, "indisponível"):
            long_bond(payload, date(2027, 3, 1))
        with self.assertRaisesRegex(ValueError, "dez anos"):
            long_bond((HEADER + f"{BOND};01/01/2029;23/12/2026;13,35;13,47;1").encode(), date(2026, 12, 23))

    def test_reads_the_cdi_up_to_the_trade_date(self):
        payload = b'[{"data":"22/12/2026","valor":"13.65"},{"data":"28/12/2026","valor":"14.00"}]'
        self.assertEqual(latest_cdi(payload, date(2026, 12, 23)), {"rate": 0.1365, "date": "2026-12-22"})
        with self.assertRaises(ValueError):
            latest_cdi(payload, date(2027, 2, 1))


class Cost(unittest.TestCase):
    beta = {"raw": 1.0, "adjusted": 1.0, "standardError": 0.1, "weeks": 260}

    def cost(self, metric="ROIC", market=QUOTE, beta=beta, debt=(25, "2026-09-30"), gap=""):
        return company_cost({"name": "A", "metric": metric}, market, market["ticker"], beta, debt, gap, RATES)

    def test_weighs_equity_and_debt(self):
        row = self.cost()
        self.assertAlmostEqual(row["costOfEquity"], 0.1925)
        self.assertEqual(row["equityWeight"], 0.75)
        self.assertAlmostEqual(row["costOfCapital"], 0.75 * 0.1925 + 0.25 * 0.10329, places=6)
        self.assertIsNone(row["gap"])

    def test_banks_use_only_the_cost_of_equity(self):
        row = self.cost(metric="ROE", debt=None)
        self.assertEqual(row["costOfCapital"], row["costOfEquity"])
        self.assertIsNone(row["equityWeight"])

    def test_explains_every_gap(self):
        self.assertEqual(self.cost(debt=None, gap="Dívida em revisão.")["gap"], "Dívida em revisão.")
        without_price = self.cost(market={"ticker": None, "marketCapBrl": None, "reason": "Sem preço."}, beta=None)
        self.assertEqual((without_price["gap"], without_price["betaGap"]), ("Sem preço.", "Sem preço."))
        recent = self.cost(beta=None)
        self.assertIn("104 semanas", recent["gap"])
        self.assertIsNone(recent["costOfEquity"])


class Batch(unittest.TestCase):
    def batch(self, charts, units=None):
        names = ["Banco A", "Banco B"]
        last = FIRST + timedelta(weeks=260)
        return create_cost_of_capital(
            base={"manifest": {"methodologyVersion": "multiples-base-dfp.v1", "asOf": "2026-11-18"}, "companies": [{"name": name} for name in names]},
            trailing={"manifest": {"asOf": "2026-11-18"}, "companies": [{"name": name, "metric": "ROE"} for name in names]},
            market={
                "manifest": {"selectionAsOf": "2026-11-18", "tradeDate": (last + timedelta(days=4)).isoformat()},
                "companies": [{"name": name, "ticker": f"AAA{number}", "marketCapBrl": 1, "reason": None} for number, name in enumerate(names)],
            },
            country={"asOf": "2026-01-05", "source": {}, "defaultSpread": 0.0213, "equityRiskPremium": 0.0747},
            codes=dict.fromkeys(names, "000001"), archives={}, units=units or {},
            bond={"rate": 0.1391, "date": "2026-12-18", "maturity": "2037-01-01"}, cdi={"rate": 0.1365, "date": "2026-12-18"},
            read_charts=lambda tickers: {ticker: charts.get(ticker) for ticker in tickers},
        )

    def test_removes_the_country_risk_already_in_the_premium(self):
        index = chart(closes(INDEX_RETURNS))
        snapshot = self.batch({"^BVSP": index, "AAA0": index, "AAA1": index})
        self.assertEqual(snapshot["manifest"]["riskFree"]["rate"], 0.1178)
        self.assertEqual(snapshot["manifest"]["debt"]["rate"], 0.10329)
        self.assertAlmostEqual(snapshot["companies"][0]["costOfCapital"], 0.1925)

    def test_measures_the_unit_when_it_trades_more(self):
        index = chart(closes(INDEX_RETURNS))
        unit = chart(closes([2 * value for value in INDEX_RETURNS]))
        snapshot = self.batch({"^BVSP": index, "AAA0": index, "AAA1": index, "AAA11": unit}, {"Banco A": "AAA11"})
        first, second = snapshot["companies"]
        self.assertEqual((first["ticker"], second["ticker"]), ("AAA11", "AAA1"))
        self.assertAlmostEqual(first["beta"]["raw"], 2, places=5)

    def test_keeps_the_published_batch_when_the_source_fails(self):
        index = chart(closes(INDEX_RETURNS))
        with self.assertRaisesRegex(ValueError, "mínimo é 80%"):
            self.batch({"^BVSP": index, "AAA0": index})
        with self.assertRaisesRegex(ValueError, "Ibovespa incompleto"):
            self.batch({"AAA0": index, "AAA1": index})


if __name__ == "__main__":
    unittest.main()
