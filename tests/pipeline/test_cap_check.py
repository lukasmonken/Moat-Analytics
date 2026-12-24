"""Testa a comparação do valor de mercado com preço × ações da CVM."""

import unittest

from apps.pipeline.src.moat_cap_check import attach_cap_checks, check_company


def quote(ticker, cap, price):
    return {"ticker": ticker, "marketCapBrl": cap, "closePriceBrl": price}


SHARES = {"common": 100, "preferred": 200, "reportedScale": 1}


class CapCheckTest(unittest.TestCase):
    def test_prices_each_class_and_reports_the_ratio_of_each_ticker(self):
        result = check_company([quote("TEST4", 2500, 10), quote("TEST3", 1250, 5)], SHARES, None)
        self.assertEqual(result, {"expectedCapBrl": 2500, "ratios": {"TEST4": 1, "TEST3": 0.5}, "reason": None})

    def test_class_without_quote_uses_the_other_and_units_never_set_the_price(self):
        result = check_company([quote("TEST11", 3000, 50), quote("TEST3", None, 10)], SHARES, None)
        self.assertEqual((result["expectedCapBrl"], result["ratios"]), (3000, {"TEST11": 1}))
        only_unit = check_company([quote("TEST11", 3000, 50)], SHARES, None)
        self.assertEqual((only_unit["expectedCapBrl"], only_unit["ratios"]), (None, {}))
        self.assertIn("Sem preço", only_unit["reason"])

    def test_missing_shares_or_price_keep_the_reason(self):
        self.assertEqual(check_company([quote("TEST3", 1, 1)], None, "LPA não confirma.")["reason"], "LPA não confirma.")
        unavailable = {"ticker": "TEST3", "marketCapBrl": None}
        self.assertIn("Sem preço", check_company([unavailable], SHARES, None)["reason"])

    def test_only_records_the_comparison(self):
        base = {"manifest": {"asOf": "2026-11-18"}, "companies": [{"name": "A", "shares": SHARES, "gaps": {}}]}
        company = {"name": "A", "marketCapBrl": 300, "candidateQuotes": [quote("TEST3", 300, 10)]}
        snapshot = {"manifest": {"selectionAsOf": "2026-11-18"}, "companies": [company, {**company, "name": "B"}]}
        first, unknown = attach_cap_checks(snapshot, base)["companies"]
        self.assertEqual(first["capCheck"]["ratios"], {"TEST3": 0.1})
        self.assertEqual({key: first[key] for key in company}, company)
        self.assertIsNotNone(unknown["capCheck"]["reason"])
        with self.assertRaisesRegex(ValueError, "não correspondem"):
            attach_cap_checks({**snapshot, "manifest": {"selectionAsOf": "2027-01-01"}}, base)
