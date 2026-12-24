"""Testa os múltiplos privados com os mesmos casos usados pelo site."""

import json
import unittest
from pathlib import Path

from apps.pipeline.src.moat_multiples import attach_multiples, price_multiples

CASES = json.loads((Path(__file__).parents[1] / "fixtures/multiples-cases.json").read_text(encoding="utf-8"))


class MultiplesTest(unittest.TestCase):
    def test_shared_cases_match_the_site(self):
        for case in CASES:
            with self.subTest(case["name"]):
                results = price_multiples(case["base"], case["marketCapBrl"])
                self.assertEqual(results.keys(), case["expected"].keys())
                for key, expected in case["expected"].items():
                    result = results[key]
                    if isinstance(expected, str):
                        self.assertEqual((result["status"], result["value"]), (expected, None))
                        self.assertTrue(result["reason"])
                    else:
                        self.assertAlmostEqual(result["value"], expected)
                        self.assertEqual((result["status"], result["reason"]), ("ok", None))

    def test_attaches_only_accounts_known_on_the_trade_date(self):
        def company(name, received):
            return {**CASES[0]["base"], "name": name, "startDate": "2025-01-01", "filing": {
                "referenceDate": "2025-12-31", "receivedAt": received, "filingUrl": "https://www.rad.cvm.gov.br/x",
            }}

        base = {
            "manifest": {"methodologyVersion": "multiples-base-ltm.v1", "asOf": "2026-11-18"},
            "companies": [company("A", "2026-03-01"), company("B", "2026-12-20")],
        }
        snapshot = {
            "manifest": {"tradeDate": "2026-12-11", "selectionAsOf": "2026-11-18"},
            "companies": [{"name": name, "marketCapBrl": 1000} for name in ("A", "B", "C")],
        }
        first, late, unknown = attach_multiples(snapshot, base)["companies"]
        self.assertEqual(first["multiples"]["priceEarnings"]["value"], 10)
        self.assertEqual(first["multiples"]["accountingDate"], "2025-12-31")
        self.assertEqual(first["multiples"]["startDate"], "2025-01-01")
        self.assertIsNone(late["multiples"])
        self.assertIsNone(unknown["multiples"])
        with self.assertRaisesRegex(ValueError, "não correspondem"):
            attach_multiples({**snapshot, "manifest": {**snapshot["manifest"], "selectionAsOf": "2027-01-01"}}, base)
