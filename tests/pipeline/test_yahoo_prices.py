import json
import sys
import tempfile
import unittest
from datetime import UTC, date, datetime
from pathlib import Path
from zipfile import ZipFile

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "apps/pipeline"))

from src.moat_yahoo_prices import closing_quote, collect_yahoo_caps, market_cap, outstanding_shares

DAY = date(2026, 12, 23)


def stamp(day):
    return int(datetime.fromisoformat(f"{day}T13:00:00+00:00").replace(tzinfo=UTC).timestamp())


def chart(ticker="TEST3", *, closes=((DAY, 10.0, 100),), splits=(), currency="BRL"):
    return {
        "meta": {"symbol": f"{ticker}.SA", "currency": currency},
        "timestamp": [stamp(day) for day, _, _ in closes],
        "indicators": {"quote": [{
            "close": [close for _, close, _ in closes], "volume": [volume for _, _, volume in closes],
        }]},
        "events": {"splits": {
            str(stamp(day)): {"date": stamp(day), "numerator": top, "denominator": bottom}
            for day, top, bottom in splits
        }},
    }


def quotes(*charts):
    result = {}
    for item in charts:
        ticker = item["meta"]["symbol"][:-3]
        result[ticker], _ = closing_quote(item, ticker, DAY)
    return result


def shares(common, preferred=0, reference="2026-09-30"):
    return {"common": common, "preferred": preferred, "referenceDate": reference, "documentUrl": "https://cvm"}


COMPANY = {"name": "A", "common": ["TEST3"], "preferred": ["TEST4", "TEST5"]}


class YahooPricesTest(unittest.TestCase):
    def test_uses_last_close_until_the_trade_date(self):
        history = chart(closes=((date(2026, 12, 22), 9.0, 5), (DAY, 10.0, 7), (date(2026, 12, 28), 99.0, 1)))
        quote, _ = closing_quote(history, "TEST3", DAY)
        self.assertEqual((quote["closePriceBrl"], quote["closeDate"], quote["recentVolume"]), (10.0, "2026-12-23", 12))
        for bad in (
            None, chart("WRNG3"), chart(currency="USD"), chart(closes=()),
            chart(closes=((DAY, None, 1),)), chart(closes=((date(2026, 12, 1), 10.0, 1),)),
        ):
            with self.subTest(bad=bad):
                quote, reason = closing_quote(bad, "TEST3", DAY)
                self.assertIsNone(quote)
                self.assertIn("TEST3", reason)

    def test_uses_the_header_price_when_the_series_lacks_the_trade_date(self):
        before = (date(2026, 12, 22), 9.0, 5)
        for closes in ((before,), (before, (DAY, None, None))):
            history = chart(closes=closes)
            history["meta"] |= {"regularMarketPrice": 10.0, "regularMarketTime": stamp(DAY), "regularMarketVolume": 7}
            quote, _ = closing_quote(history, "TEST3", DAY)
            self.assertEqual((quote["closePriceBrl"], quote["closeDate"], quote["recentVolume"]), (10.0, "2026-12-23", 12))
            # Cotação de outro dia, zerada ou ausente não vira fechamento.
            for change in (
                {"regularMarketTime": stamp(date(2026, 12, 28))}, {"regularMarketPrice": 0}, {"regularMarketPrice": None},
                {"regularMarketTime": None},
            ):
                other = {**history, "meta": {**history["meta"], **change}}
                self.assertEqual(closing_quote(other, "TEST3", DAY)[0]["closeDate"], "2026-12-22")
        full = chart()
        full["meta"] |= {"regularMarketPrice": 99.0, "regularMarketTime": stamp(DAY)}
        self.assertEqual(closing_quote(full, "TEST3", DAY)[0]["closePriceBrl"], 10.0)

    def test_sums_each_class_and_uses_the_most_traded_preferred(self):
        found = quotes(
            chart(), chart("TEST4", closes=((DAY, 5.0, 1),)), chart("TEST5", closes=((DAY, 20.0, 900),)),
        )
        result, _ = market_cap(COMPANY, shares(100, 50), 1_000, found)
        self.assertEqual((result["marketCapBrl"], result["ticker"]), (100 * 10 + 50 * 20, "TEST5"))
        result, _ = market_cap(COMPANY, shares(100, 50), 1_000, quotes(chart()))
        self.assertEqual(result["marketCapBrl"], 1_500)

    def test_applies_only_splits_after_the_balance_sheet(self):
        found = quotes(chart(splits=((date(2026, 4, 29), 5, 1), (date(2026, 11, 3), 2, 1))))
        self.assertEqual(market_cap(COMPANY, shares(100), 1_000, found)[0]["marketCapBrl"], 2_000)
        self.assertEqual(market_cap(COMPANY, shares(100, reference="2025-12-31"), 1_000, found)[0]["marketCapBrl"], 10_000)

    def test_confirms_the_scale_with_equity_and_refuses_without_it(self):
        found = quotes(chart())
        self.assertEqual(market_cap(COMPANY, shares(100), 2_000_000, found)[0]["marketCapBrl"], 1_000_000)
        for equity in (None, 0, -5, 1):
            with self.subTest(equity=equity):
                self.assertIsNone(market_cap(COMPANY, shares(100), equity, found)[0])
        self.assertIsNone(market_cap(COMPANY, None, 1_000, found)[0])
        self.assertIsNone(market_cap(COMPANY, shares(100), 1_000, {})[0])
        self.assertEqual(market_cap({**COMPANY, "review": "Em revisão."}, shares(100), 1_000, found), (None, "Em revisão."))

    def test_splits_the_unit_price_when_only_the_unit_trades(self):
        company = {"name": "A", "common": [], "preferred": [], "unit": {"ticker": "TEST11", "shares": 3}}
        found = quotes(chart("TEST11", closes=((DAY, 9.0, 10),)))
        self.assertEqual(market_cap(company, shares(100, 200), 1_000, found)[0]["marketCapBrl"], 900)

    def test_reads_the_latest_filing_received_until_the_trade_date(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "itr_cia_aberta_2026.zip"
            filings = "CNPJ_CIA;DT_REFER;VERSAO;DENOM_CIA;DT_RECEB;LINK_DOC\n"
            capital = (
                "CNPJ_CIA;DT_REFER;VERSAO;DENOM_CIA;QT_ACAO_ORDIN_CAP_INTEGR;QT_ACAO_PREF_CAP_INTEGR;"
                "QT_ACAO_ORDIN_TESOURO;QT_ACAO_PREF_TESOURO\n"
            )
            for reference, received, total in (
                ("2026-06-30", "2026-08-10", 100), ("2026-09-30", "2026-11-10", 120), ("2026-09-30", "2026-12-28", 999),
            ):
                version = 2 if total == 999 else 1
                filings += f"1;{reference};{version};A;{received};http://www.rad.cvm.gov.br/{total}\n"
                capital += f"1;{reference};{version};A;{total};50;20;5\n"
            with ZipFile(path, "w") as archive:
                archive.writestr("itr_cia_aberta_2026.csv", filings)
                archive.writestr("itr_cia_aberta_composicao_capital_2026.csv", capital)
            self.assertEqual(outstanding_shares([path], {"A"}, DAY), {"A": {
                "common": 100, "preferred": 45, "referenceDate": "2026-09-30",
                "documentUrl": "https://www.rad.cvm.gov.br/120",
            }})

    def collect_one(self, company, charts, units, trade_date=DAY):
        others = [{"name": name, "common": [f"TES{name}3"], "preferred": []} for name in "BCDE"]
        reference = {"asOf": "2026-11-18", "companies": [company, *others]}
        names = [row["name"] for row in reference["companies"]]
        accounts = {"manifest": {"asOf": "2026-11-18"}, "companies": [{"name": name, "equityBrl": 1_000} for name in names]}
        found = {item["meta"]["symbol"][:-3]: item for item in charts}
        batch = collect_yahoo_caps(
            reference, accounts, {name: shares(100, 100) for name in names}, trade_date,
            lambda ticker: found.get(ticker) or (chart(ticker) if ticker[3] in "BCDE" else None), units,
        )
        return batch["companies"][0]

    def test_shows_the_most_traded_unit_without_changing_the_market_value(self):
        # A unit troca menos papéis e movimenta mais dinheiro: 90 × R$ 30 contra 200 × R$ 10.
        charts = [
            chart(closes=((DAY, 10.0, 200),)), chart("TEST4", closes=((DAY, 9.0, 1),)),
            chart("TEST11", closes=((DAY, 30.0, 90),)),
        ]
        company = {"name": "A", "common": ["TEST3"], "preferred": ["TEST4"]}
        plain = self.collect_one(company, charts, {})
        unit = self.collect_one(company, charts, {"A": "TEST11"})
        self.assertEqual((plain["ticker"], plain["closePriceBrl"]), ("TEST3", 10.0))
        self.assertEqual((unit["ticker"], unit["closePriceBrl"]), ("TEST11", 30.0))
        self.assertEqual((plain["marketCapBrl"], unit["marketCapBrl"]), (1_900, 1_900))
        charts[2] = chart("TEST11", closes=((DAY, 30.0, 10),))
        self.assertEqual(self.collect_one(company, charts, {"A": "TEST11"})["ticker"], "TEST3")
        with self.assertRaisesRegex(ValueError, "units"):
            self.collect_one(company, charts, {"Z": "TEST11"})

    def test_shows_the_real_unit_price_when_only_the_unit_trades(self):
        company = {"name": "A", "common": [], "preferred": [], "unit": {"ticker": "TEST11", "shares": 3}}
        row = self.collect_one(company, [chart("TEST11", closes=((DAY, 9.0, 10),))], {})
        self.assertEqual((row["ticker"], row["closePriceBrl"], row["marketCapBrl"]), ("TEST11", 9.0, 600))

    def test_keeps_code_and_price_without_market_value(self):
        company = {**COMPANY, "review": "Em revisão."}
        row = self.collect_one(company, [chart()], {})
        self.assertEqual(
            (row["ticker"], row["closePriceBrl"], row["marketCapBrl"], row["sharesDate"]), ("TEST3", 10.0, None, None),
        )
        self.assertIn("Em revisão.", row["reason"])
        old = self.collect_one(COMPANY, [chart(closes=((date(2026, 12, 22), 10.0, 1),))], {})
        self.assertEqual((old["ticker"], old["closePriceBrl"], old["closeDate"], old["marketCapBrl"]), ("TEST3", None, None, None))
        self.assertIsNone(self.collect_one(COMPANY, [], {})["ticker"])

    def test_refuses_a_batch_with_low_coverage(self):
        names = ["A", "B", "C", "D", "E"]
        reference = {"asOf": "2026-11-18", "companies": [
            {"name": name, "common": [f"TES{name}3"], "preferred": []} for name in names
        ]}
        accounts = {"manifest": {"asOf": "2026-11-18"}, "companies": [{"name": name, "equityBrl": 1_000} for name in names]}
        known = {name: shares(100) for name in names}

        def collect(missing):
            return collect_yahoo_caps(
                reference, accounts, known, DAY, lambda ticker: None if ticker in missing else chart(ticker), {},
            )

        batch = collect({"TESA3"})
        self.assertEqual(batch["manifest"]["coverage"], {"includedCompanies": 5, "availableCompanies": 4})
        self.assertIn("TESA3 sem cotação", batch["companies"][0]["reason"])
        with self.assertRaisesRegex(ValueError, "mínimo é 80%.*2026-12-23 em 3 códigos.*nenhuma em 3"):
            collect({"TESA3", "TESB3"})

    def test_ticker_map_covers_the_published_selection(self):
        reference = json.loads((REPO / "data/reference/market-tickers.json").read_text(encoding="utf-8"))
        selection = json.loads((REPO / "data/public/cvm-company-selection.json").read_text(encoding="utf-8"))
        self.assertEqual(reference["asOf"], selection["asOf"])
        self.assertEqual({company["name"] for company in reference["companies"]}, set(selection["companies"]))
        tickers = [t for company in reference["companies"] for t in company["common"] + company["preferred"]]
        self.assertEqual(len(tickers), len(set(tickers)))


if __name__ == "__main__":
    unittest.main()
