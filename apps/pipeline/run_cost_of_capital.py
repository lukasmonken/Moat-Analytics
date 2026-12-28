"""Gera o beta e o custo do capital com o último lote de preços e os balanços da CVM."""

import argparse
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from urllib.parse import urlencode
from zipfile import BadZipFile

from run_market_prices import PUBLIC, RAW, TICKERS, read_json
from run_trailing_accounts import statement_archives

REPO = Path(__file__).resolve().parents[2]
COUNTRY = REPO / "data/reference/country-risk.json"
UNITS = REPO / "data/reference/beta-units.json"


def main() -> int:
    sys.path.insert(0, str(REPO / "packages/finance-core/src"))
    from src.moat_cost_of_capital import CDI, TREASURY_CSV, WEEKS, create_cost_of_capital, download, latest_cdi, long_bond
    from src.moat_cvm.archives import write_snapshot
    from src.moat_yahoo_prices import yahoo_reader

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-dir", type=Path, default=RAW)
    parser.add_argument("--accounts-dir", type=Path, default=PUBLIC, help="Pasta com as contas e os preços.")
    parser.add_argument("--tickers", type=Path, default=TICKERS)
    parser.add_argument("--output", type=Path, default=PUBLIC / "cost-of-capital.json")
    parser.add_argument("--offline", action="store_true", help="Usa só os ZIPs da CVM já baixados.")
    options = parser.parse_args()

    try:
        now = datetime.now(UTC)
        base = read_json(options.accounts_dir / "cvm-sector-multiples.json")
        market = read_json(options.accounts_dir / "market-prices.json")
        country = read_json(COUNTRY)
        trade_date = date.fromisoformat(market["manifest"]["tradeDate"])
        if (now.date() - date.fromisoformat(country["asOf"])).days > 400:
            print("O prêmio de risco do Brasil tem mais de 13 meses. Atualize data/reference/country-risk.json.", file=sys.stderr)
        archives = statement_archives(options.raw_dir, base["manifest"]["year"], now, offline=options.offline)

        def read_charts(tickers):
            codes = list(tickers)
            # Uma folga antes da janela, para a primeira semana ter fechamento.
            read = yahoo_reader(trade_date - timedelta(weeks=WEEKS + 4))
            with ThreadPoolExecutor(max_workers=3) as pool:
                return dict(zip(codes, pool.map(read, codes), strict=True))

        window = {"dataInicial": trade_date - timedelta(days=30), "dataFinal": trade_date}
        query = urlencode({"formato": "json", **{key: f"{day:%d/%m/%Y}" for key, day in window.items()}})
        snapshot = create_cost_of_capital(
            base=base, trailing=read_json(options.accounts_dir / "cvm-trailing-accounts.json"), market=market,
            country=country, units=read_json(UNITS)["units"], archives=archives, read_charts=read_charts,
            codes={row["name"]: f"{int(row['cvmCode']):06}" for row in read_json(options.tickers)["companies"]},
            bond=long_bond(download(TREASURY_CSV), trade_date), cdi=latest_cdi(download(f"{CDI['url']}?{query}"), trade_date),
        )
        write_snapshot(options.output, snapshot, ignore_generated_at=True)
    except (BadZipFile, IndexError, KeyError, OSError, TypeError, ValueError) as error:
        print(f"Custo do capital interrompido. O último lote continua disponível. {error}", file=sys.stderr)
        return 1
    done = sum(company["costOfCapital"] is not None for company in snapshot["companies"])
    print(f"Custo do capital de {done} das {len(snapshot['companies'])} empresas.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
