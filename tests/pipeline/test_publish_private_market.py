import json
import sys
import unittest
from copy import deepcopy
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import Mock, patch

PIPELINE = Path(__file__).resolve().parents[2] / "apps/pipeline"
sys.path.insert(0, str(PIPELINE))

import publish_private_market as publisher

TOKEN = "secret-for-fixture-" + "0" * 32
NOW = datetime(2026, 12, 5, 5, tzinfo=UTC)
DIRECTORY = {"asOf": "2026-11-18", "companies": ["EMPRESA A"]}
SOURCE = {
    "manifest": {
        "schemaVersion": "1.0.0",
        "valuationMethodologyVersion": "market-yields-dfp.v1",
        "tradeDate": "2026-12-04",
        "selectionAsOf": "2026-11-18",
        "generatedAt": "2026-12-05T04:32:19+00:00",
        "source": {"name": "brapi"},
    },
    "companies": [{
        "name": "EMPRESA A",
        "ticker": "TEST3",
        "marketCapBrl": 2_000_000,
        "valuation": {
            "metric": "operatingYield",
            "value": 0.02,
            "reason": None,
            "accounting": {"referenceDate": "2025-12-31", "sourceUrl": "https://example.com"},
            "enterpriseValueBrl": 2_500_000,
        },
    }],
}


class PrivateMarketPublisherTests(unittest.TestCase):
    def test_sends_only_the_fields_used_by_the_private_site_for_the_current_selection(self):
        payload = publisher.projected_snapshot(SOURCE, DIRECTORY, NOW)
        self.assertNotIn("source", payload["manifest"])
        self.assertEqual(payload["companies"], [{
            "name": "EMPRESA A",
            "ticker": "TEST3",
            "closePriceBrl": None,
            "marketCapBrl": 2_000_000,
            "valuation": {
                "metric": "operatingYield", "value": 0.02, "reason": None,
                "accounting": {"referenceDate": "2025-12-31"},
            },
        }])
        checked = deepcopy(SOURCE)
        checked["companies"][0]["capCheck"] = {"ratios": {"TEST3": 1.0}}
        projected = publisher.projected_snapshot(checked, DIRECTORY, NOW)["companies"][0]
        self.assertEqual(projected["capCheck"], {"ratios": {"TEST3": 1.0}})
        for market_cap in (0, -1, True, "1", float("nan")):
            source = deepcopy(SOURCE)
            source["companies"][0]["marketCapBrl"] = market_cap
            with self.subTest(market_cap=market_cap), self.assertRaisesRegex(ValueError, "Valor de mercado"):
                publisher.projected_snapshot(source, DIRECTORY, NOW)
        with self.assertRaises(ValueError):
            publisher.projected_snapshot(SOURCE, {**DIRECTORY, "companies": ["OUTRA COMPANHIA"]}, NOW)

    def test_skips_collection_retry_without_artifact_and_rejects_wrong_date(self):
        attempted = []

        def gh(*args):
            if args[0] == "run":
                name = args[args.index("--name") + 1]
                attempted.append(name)
                source = deepcopy(SOURCE)
                if name == "market-caps-10-1":
                    source["manifest"]["tradeDate"] = "2026-12-03"
                destination = Path(args[args.index("--dir") + 1]) / "latest.json"
                destination.write_text(json.dumps(source), encoding="utf-8")
                return ""
            endpoint = next(arg for arg in args if arg.startswith(publisher.ACTIONS))
            if endpoint.endswith("market-caps.yml/runs"):
                return json.dumps([{"id": run, "run_attempt": 1} for run in (30, 20, 10)])
            if endpoint.endswith("/30/artifacts"):
                return "[]"
            name = "market-caps-20-1-2026-12-03" if "/20/" in endpoint else "market-caps-10-1"
            return json.dumps([{"name": name, "size_in_bytes": 100}])

        with patch.object(publisher, "github_cli", side_effect=gh):
            result = publisher.latest_snapshot(DIRECTORY, NOW)
        self.assertEqual(attempted, ["market-caps-20-1-2026-12-03", "market-caps-10-1"])
        self.assertEqual(result["manifest"]["tradeDate"], "2026-12-03")

    def test_refuses_locally_what_the_worker_would_reject(self):
        with patch.object(publisher, "HTTPSConnection") as connect:
            for token in ("a" * 20, "a" * 31, "a" * 513, "a" * 31 + "\n", "a" * 40 + " "):
                with self.subTest(length=len(token)), self.assertRaisesRegex(ValueError, "segredo de entrega"):
                    publisher.deliver_market("https://moat.example.com", token, {})
            with self.assertRaisesRegex(ValueError, "tamanho permitido"):
                publisher.deliver_market("https://moat.example.com", TOKEN, {"lote": "0" * (512 * 1024)})
            connect.assert_not_called()

    def test_retries_transient_failure_and_never_follows_a_redirect(self):
        with (
            patch.object(publisher, "HTTPSConnection") as connect,
            patch.object(publisher.time, "sleep"),
        ):
            response = connect.return_value.getresponse
            response.side_effect = [Mock(status=503), Mock(status=204)]
            publisher.deliver_market("https://moat.example.com", TOKEN, {})
            self.assertEqual(connect.call_count, 2)
            call = connect.return_value.request.call_args
            self.assertEqual(call.args, ("PUT", "/internal/market-yields"))
            self.assertEqual(json.loads(call.kwargs["body"]), {})

            connect.reset_mock()
            response.side_effect = [Mock(status=307)]
            with self.assertRaisesRegex(RuntimeError, "HTTP 307"):
                publisher.deliver_market("https://moat.example.com", TOKEN, {})
            self.assertEqual(connect.call_count, 1)
