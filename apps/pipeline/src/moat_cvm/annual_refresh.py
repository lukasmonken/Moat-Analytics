"""Atualiza juntos os cinco lotes contábeis da seleção anual publicada."""

import os
import sys
from datetime import datetime
from pathlib import Path

from ..moat_sector_reinvestment import create_sector_reinvestment
from .archives import acquire_archive, archive_sha256
from .dfp import ORIGIN as DFP_ORIGIN
from .refresh_selection import read_selection_fca
from .sector_comparison import annual_window, create_sector_comparison_from_catalog
from .sector_leverage import create_sector_leverage
from .sector_margins import create_sector_margins
from .sector_multiples import create_sector_multiples
from .sector_roic import create_sector_roic_from_catalog

ROE = "cvm-sector-comparison.json"
ROIC = "cvm-sector-roic.json"
LEV = "cvm-sector-leverage.json"
REINVESTMENT = "cvm-sector-reinvestment.json"
MARGINS = "cvm-sector-margins.json"
MULTIPLES = "cvm-sector-multiples.json"
SNAPSHOTS = (ROE, ROIC, LEV, REINVESTMENT, MARGINS, MULTIPLES)
# Parcela da cobertura publicada que um exercício novo precisa alcançar em ROE e em ROIC.
MINIMUM_COVERAGE_PERCENT = 80


def _has_observation(snapshot: dict, metric: str, year: int | None = None) -> bool:
    return any(
        observation[metric] is not None and (year is None or observation["year"] == year)
        for company in snapshot["companies"] for observation in company["observations"]
    )


def _coverage(snapshot: dict, metric: str, year: int) -> int:
    return sum(
        any(entry["year"] == year and entry[metric] is not None for entry in company["observations"])
        for company in snapshot["companies"]
    )


def _covers_new_year(previous: dict, roe: dict, roic: dict, floor: int, year: int) -> bool:
    ready = True
    for name, metric, snapshot in ((ROE, "roe", roe), (ROIC, "roic", roic)):
        published = _coverage(previous[name], metric, floor)
        available = _coverage(snapshot, metric, year)
        if available == 0 or available * 100 < published * MINIMUM_COVERAGE_PERCENT:
            ready = False
            print(
                f"Exercício de {year} em espera: {metric.upper()} em {available} empresas, "
                f"ante {published} em {floor}. O mínimo é {MINIMUM_COVERAGE_PERCENT}%.",
                file=sys.stderr,
            )
    return ready


def _validate_cohort(directory: dict, roe: dict, roic: dict) -> None:
    company_names = [company["name"] for company in roe["companies"] + roic["companies"]]
    if len(company_names) != len(directory["companies"]) or set(company_names) != set(directory["companies"]):
        raise ValueError("O lote contábil não cobre a seleção anual publicada.")
    if not _has_observation(roe, "roe") or not _has_observation(roic, "roic"):
        raise ValueError("A janela ficou sem observações válidas de ROE ou de ROIC.")


def _keep_source_date(path: Path, source: dict | None) -> None:
    if source is None or source["sha256"] != archive_sha256(path):
        return
    verified_at = datetime.fromisoformat(source["retrievedAt"]).timestamp()
    if path.stat().st_mtime != verified_at:
        os.utime(path, (verified_at, verified_at))


def _validate_published_fca(
    as_of: str, previous: dict, identities: dict[int, dict], archives: list[dict],
) -> None:
    by_name = {identity["name"]: identity for identity in identities.values()}
    for name in (ROE, ROIC):
        snapshot = previous[name]
        manifest = snapshot["manifest"]
        if manifest.get("asOf") != as_of:
            continue
        original = [archive for archive in manifest["archives"] if archive["kind"] == "fca"]
        if archives != original or any(
            company["name"] not in by_name
            or company["sector"] != by_name[company["name"]]["sector"]
            or ("classification" in company
                and company["classification"] != by_name[company["name"]]["classification"])
            for company in snapshot["companies"]
        ):
            raise ValueError("O cadastro congelado diverge da fonte e dos setores publicados para a seleção.")


def refresh_annual_snapshots(
    directory: dict,
    previous: dict,
    raw_dir: Path,
    *,
    selection_fca: dict,
    target_year: int,
    offline: bool,
    verified_on: str | None = None,
) -> dict:
    floor = previous[ROIC]["manifest"]["years"][-1]
    if (
        target_year < floor
        or previous[ROE]["manifest"]["years"] != previous[ROIC]["manifest"]["years"]
    ):
        raise ValueError("As janelas publicadas são incompatíveis ou o exercício solicitado é anterior.")
    as_of = directory["asOf"]
    identities, fca_archives = read_selection_fca(directory, selection_fca)
    _validate_published_fca(as_of, previous, identities, fca_archives)
    sources = {item["year"]: item for item in previous[ROIC]["manifest"]["archives"] if item["kind"] == "dfp"}
    archives = {}

    def prepare(year: int) -> Path:
        if year not in archives:
            filename = f"dfp_cia_aberta_{year}.zip"
            path = acquire_archive(
                raw_dir,
                filename,
                f"{DFP_ORIGIN}{filename}",
                offline=offline,
                refresh=not offline,
            )
            _keep_source_date(path, sources.get(year))
            archives[year] = path
        return archives[year]

    selection = selection_fca
    for end_year in range(target_year, floor - 1, -1):
        dfp = {year: prepare(year) for year in annual_window(end_year)}
        roe = create_sector_comparison_from_catalog(as_of, identities, fca_archives, dfp)
        roic = create_sector_roic_from_catalog(as_of, identities, fca_archives, dfp)
        _validate_cohort(directory, roe, roic)
        if end_year > floor:
            if _covers_new_year(previous, roe, roic, floor, end_year):
                break
        elif _has_observation(roe, "roe", end_year) or _has_observation(roic, "roic", end_year):
            break
    else:
        raise ValueError("A CVM não retornou dados válidos para o exercício publicado.")

    for name, snapshot in ((ROE, roe), (ROIC, roic)):
        last_check = previous[name]["manifest"].get("verifiedOn")
        if verified_on is not None or last_check is not None:
            snapshot["manifest"]["verifiedOn"] = verified_on or last_check

    leverage = create_sector_leverage(selection, directory, roic, raw_dir)
    margins = create_sector_margins(selection, directory, roic, raw_dir)
    updated = {
        ROE: roe,
        ROIC: roic,
        LEV: leverage,
        REINVESTMENT: create_sector_reinvestment(selection, directory, roic, raw_dir),
        MARGINS: margins,
        MULTIPLES: create_sector_multiples(selection, directory, roe, roic, leverage, margins, raw_dir),
    }
    return updated
