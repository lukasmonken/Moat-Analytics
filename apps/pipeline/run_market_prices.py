"""Gera o lote público diário de preços, valor de mercado e múltiplos."""

import argparse
import json
import sys
from datetime import UTC, date, datetime
from pathlib import Path
from zipfile import BadZipFile

from src.moat_cvm.archives import acquire_archive, write_snapshot
from src.moat_market_calendar import completed_b3_trade_date
from src.moat_multiples import attach_multiples
from src.moat_yahoo_prices import collect_yahoo_caps, outstanding_shares, yahoo_reader

REPO = Path(__file__).resolve().parents[2]
PUBLIC = REPO / "data/public"
RAW = REPO / "data/raw/cvm"
UNITS = REPO / "data/reference/beta-units.json"
TICKERS = REPO / "data/reference/market-tickers.json"
CVM = "https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC"


def statement_archives(directory: Path, year: int) -> list[Path]:
    """Balanços trimestrais e anuais dos dois últimos anos. O arquivo do ano novo pode não existir."""
    paths = []
    for kind, archive_year in (("itr", year - 1), ("dfp", year - 1), ("itr", year)):
        filename = f"{kind}_cia_aberta_{archive_year}.zip"
        try:
            paths.append(acquire_archive(
                directory, filename, f"{CVM}/{kind.upper()}/DADOS/{filename}", offline=False, refresh=True,
            ))
        except OSError as error:
            print(f"{filename} indisponível. {error}", file=sys.stderr)
    if not paths:
        raise ValueError("Nenhum balanço da CVM disponível para contar as ações.")
    return paths


def read_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def collect_batch(trade_date: date, *, raw_dir: Path, accounts_dir: Path, tickers: Path) -> dict:
    """Lote com preço, valor de mercado, rendimento e múltiplos do pregão."""
    sys.path.insert(0, str(REPO / "packages/finance-core/src"))
    from src.moat_market_yields import attach_market_yields

    accounts = read_json(accounts_dir / "cvm-sector-multiples.json")
    reference = read_json(tickers)
    shares = outstanding_shares(
        statement_archives(raw_dir, trade_date.year),
        {company["name"] for company in reference["companies"]}, trade_date,
    )
    # Cobre os desdobramentos desde o balanço mais antigo que pode ser usado.
    start = date(trade_date.year - 1, 9, 1)
    snapshot = attach_market_yields(
        collect_yahoo_caps(
            reference, accounts, shares, trade_date, yahoo_reader(start), read_json(UNITS)["units"],
        ),
        roic=read_json(accounts_dir / "cvm-sector-roic.json"),
        roe=read_json(accounts_dir / "cvm-sector-comparison.json"),
    )
    return attach_multiples(snapshot, read_json(accounts_dir / "cvm-trailing-accounts.json"))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-dir", type=Path, default=RAW)
    parser.add_argument("--accounts-dir", type=Path, default=PUBLIC, help="Pasta com os lotes contábeis.")
    parser.add_argument("--tickers", type=Path, default=TICKERS)
    parser.add_argument("--output", type=Path, default=PUBLIC / "market-prices.json")
    options = parser.parse_args()

    try:
        trade_date = completed_b3_trade_date(datetime.now(UTC), reuse_on_closed_day=True)
        if trade_date is None:
            raise ValueError("Pregão indisponível no calendário.")
        snapshot = collect_batch(
            trade_date, raw_dir=options.raw_dir, accounts_dir=options.accounts_dir, tickers=options.tickers,
        )
        write_snapshot(options.output, snapshot, ignore_generated_at=True)
    except (BadZipFile, IndexError, KeyError, OSError, TypeError, ValueError) as error:
        print(f"Coleta de preços interrompida. O último lote continua disponível. {error}", file=sys.stderr)
        return 1
    coverage = snapshot["manifest"]["coverage"]
    print(
        f"Pregão {trade_date:%d/%m/%Y}. Valor de mercado para {coverage['availableCompanies']} "
        f"de {coverage['includedCompanies']} empresas."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
