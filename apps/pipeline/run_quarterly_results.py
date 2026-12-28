"""Gera receita, EBIT e lucro de cada trimestre com os mesmos arquivos das contas de 12 meses."""

import argparse
import sys
from datetime import UTC, datetime
from pathlib import Path
from zipfile import BadZipFile

from run_market_prices import PUBLIC, RAW, TICKERS, read_json
from run_trailing_accounts import statement_archives
from src.moat_market_calendar import completed_b3_trade_date

REPO = Path(__file__).resolve().parents[2]


def main() -> int:
    sys.path.insert(0, str(REPO / "packages/finance-core/src"))
    from src.moat_cvm.archives import write_snapshot
    from src.moat_cvm.quarterly_results import create_quarterly_results

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-dir", type=Path, default=RAW)
    parser.add_argument("--accounts-dir", type=Path, default=PUBLIC, help="Pasta com a base anual.")
    parser.add_argument("--tickers", type=Path, default=TICKERS)
    parser.add_argument("--output", type=Path, default=PUBLIC / "cvm-quarterly-results.json")
    parser.add_argument("--offline", action="store_true", help="Usa só os ZIPs já baixados.")
    options = parser.parse_args()

    try:
        now = datetime.now(UTC)
        # O balanço entra junto com o pregão, para o múltiplo nunca usar uma conta posterior ao preço.
        cutoff = completed_b3_trade_date(now, reuse_on_closed_day=True)
        if cutoff is None:
            raise ValueError("Pregão indisponível no calendário.")
        base = read_json(options.accounts_dir / "cvm-sector-multiples.json")
        reference = read_json(options.tickers)
        if reference["asOf"] != base["manifest"]["asOf"]:
            raise ValueError("Os códigos da CVM e a base anual têm seleções diferentes.")
        year = base["manifest"]["year"]
        archives = statement_archives(options.raw_dir, year, now, offline=options.offline)
        snapshot = create_quarterly_results(
            base, {company["name"]: f"{int(company['cvmCode']):06}" for company in reference["companies"]},
            archives, cutoff, read_json(options.output) if options.output.is_file() else None,
        )
        write_snapshot(options.output, snapshot, ignore_generated_at=True)
    except (BadZipFile, KeyError, OSError, TypeError, ValueError) as error:
        print(f"Resultados trimestrais interrompidos. O último lote continua disponível. {error}", file=sys.stderr)
        return 1
    complete = sum(bool(company["quarters"]) for company in snapshot["companies"])
    print(f"Resultados trimestrais de {complete} das {len(snapshot['companies'])} empresas.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
