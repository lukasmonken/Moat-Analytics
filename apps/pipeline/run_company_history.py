"""Gera as contas por ano e por trimestre dos gráficos da ficha, com os ZIPs que as etapas anteriores baixaram."""

import argparse
import sys
from datetime import UTC, datetime
from pathlib import Path
from zipfile import BadZipFile

from run_market_prices import CVM, PUBLIC, RAW, TICKERS, read_json
from run_trailing_accounts import statement_archives
from src.moat_market_calendar import completed_b3_trade_date

REPO = Path(__file__).resolve().parents[2]


def main() -> int:
    sys.path.insert(0, str(REPO / "packages/finance-core/src"))
    from src.moat_cvm.archives import acquire_archive, write_snapshot
    from src.moat_cvm.company_history import HISTORY_YEARS, create_company_history

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-dir", type=Path, default=RAW)
    parser.add_argument("--accounts-dir", type=Path, default=PUBLIC, help="Pasta com a base anual.")
    parser.add_argument("--tickers", type=Path, default=TICKERS)
    parser.add_argument("--output", type=Path, default=PUBLIC / "cvm-company-history.json")
    parser.add_argument("--offline", action="store_true", help="Não baixa os anos anteriores que faltarem.")
    options = parser.parse_args()

    try:
        now = datetime.now(UTC)
        cutoff = completed_b3_trade_date(now, reuse_on_closed_day=True)
        if cutoff is None:
            raise ValueError("Pregão indisponível no calendário.")
        base = read_json(options.accounts_dir / "cvm-sector-multiples.json")
        roe = read_json(options.accounts_dir / "cvm-sector-comparison.json")
        reference = read_json(options.tickers)
        if not reference["asOf"] == roe["manifest"]["asOf"] == base["manifest"]["asOf"]:
            raise ValueError("Os códigos da CVM e as bases anuais têm seleções diferentes.")
        year = base["manifest"]["year"]
        # Os mesmos arquivos que as etapas anteriores da coleta acabaram de baixar.
        archives = statement_archives(options.raw_dir, year, now, offline=True)
        # O ITR do ano anterior ao da base só traz a dívida de três trimestres.
        for kind, past in (("itr", year - 1), *(("dfp", past) for past in range(year - HISTORY_YEARS + 1, year))):
            filename = f"{kind}_cia_aberta_{past}.zip"
            archives[kind, past] = acquire_archive(
                options.raw_dir, filename, f"{CVM}/{kind.upper()}/DADOS/{filename}", offline=options.offline,
                refresh=False,
            )
        snapshot = create_company_history(
            base, roe, {company["name"]: f"{int(company['cvmCode']):06}" for company in reference["companies"]},
            archives, cutoff, read_json(options.output) if options.output.is_file() else None,
        )
        write_snapshot(options.output, snapshot, ignore_generated_at=True)
    except (BadZipFile, KeyError, OSError, TypeError, ValueError) as error:
        print(f"Histórico dos gráficos interrompido. O último lote continua disponível. {error}", file=sys.stderr)
        return 1
    complete = sum(len(company["years"]) == HISTORY_YEARS for company in snapshot["companies"])
    print(f"Histórico de {HISTORY_YEARS} anos em {complete} das {len(snapshot['companies'])} empresas.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
