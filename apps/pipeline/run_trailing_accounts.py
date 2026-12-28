"""Gera as contas dos últimos 12 meses com a DFP do ano-base e os formulários seguintes da CVM."""

import argparse
import sys
from datetime import UTC, datetime
from pathlib import Path
from zipfile import BadZipFile

from run_market_prices import CVM, PUBLIC, RAW, TICKERS, read_json
from src.moat_market_calendar import completed_b3_trade_date

REPO = Path(__file__).resolve().parents[2]


def statement_archives(directory: Path, year: int, now: datetime, *, offline: bool) -> dict[tuple[str, int], Path]:
    """DFP do ano-base, ITRs do ano-base e do ano corrente e DFP do ano corrente, quando existe."""
    from src.moat_cvm.archives import acquire_archive

    archives = {}
    for kind, archive_year in (("dfp", year), ("itr", year), ("itr", year + 1), ("dfp", year + 1)):
        filename = f"{kind}_cia_aberta_{archive_year}.zip"
        try:
            archives[kind, archive_year] = acquire_archive(
                directory, filename, f"{CVM}/{kind.upper()}/DADOS/{filename}", offline=offline, refresh=not offline,
            )
        except OSError as error:
            # A DFP do ano corrente só existe depois da primeira entrega.
            if (kind, archive_year) == ("dfp", year + 1) and (offline or "404" in str(error)):
                continue
            # Sem os trimestres do ano novo, valem as contas do exercício. Um lote já publicado
            # com trimestres não pode voltar ao ano por falha de rede.
            if (kind, archive_year) != ("itr", year + 1) or now.year > year + 1 or now.month > 4:
                raise
            print(f"{filename} indisponível. {error}", file=sys.stderr)
    return archives


def main() -> int:
    sys.path.insert(0, str(REPO / "packages/finance-core/src"))
    from src.moat_cvm.archives import write_snapshot
    from src.moat_cvm.trailing_accounts import create_trailing_accounts

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-dir", type=Path, default=RAW)
    parser.add_argument("--accounts-dir", type=Path, default=PUBLIC, help="Pasta com a base anual.")
    parser.add_argument("--tickers", type=Path, default=TICKERS)
    parser.add_argument("--output", type=Path, default=PUBLIC / "cvm-trailing-accounts.json")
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
        snapshot = create_trailing_accounts(
            base, {company["name"]: f"{int(company['cvmCode']):06}" for company in reference["companies"]},
            archives, cutoff, read_json(options.output) if options.output.is_file() else None,
        )
        write_snapshot(options.output, snapshot, ignore_generated_at=True)
    except (BadZipFile, KeyError, OSError, TypeError, ValueError) as error:
        print(f"Contas de 12 meses interrompidas. O último lote continua disponível. {error}", file=sys.stderr)
        return 1
    dates = [company["filing"]["referenceDate"] for company in snapshot["companies"] if company["filing"]]
    newer, closed = sum(end > f"{year}-12-31" for end in dates), dates.count(f"{year + 1}-12-31")
    print(f"Contas depois de {year} em {newer} das {len(snapshot['companies'])} empresas, {closed} com a DFP de {year + 1}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
