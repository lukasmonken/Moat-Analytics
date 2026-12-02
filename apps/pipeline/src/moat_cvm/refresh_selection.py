"""Preserva a identidade contábil da seleção com o FCA válido na data-base."""

import re
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from ..moat_universe import FCA_FILENAME, parse_cnpj, parse_cvm_code
from .archives import read_archive
from .comparison_identity import classification_url, comparison_identities, selected_companies
from .fca import ORIGIN, SOURCE, declaration_order, declarations

SAO_PAULO = ZoneInfo("America/Sao_Paulo")


def build_refresh_selection(directory: dict, fca_archives: list[Path]) -> dict:
    """Identifica cada nome publicado na data-base, sem usar os arquivos dos índices."""
    if directory.get("schemaVersion") != "1.0.0":
        raise ValueError("Versão incompatível no diretório público da seleção.")
    as_of = directory.get("asOf")
    if not isinstance(as_of, str):
        raise ValueError("Data-base ausente no diretório público da seleção.")
    cutoff = date.fromisoformat(as_of)
    if cutoff.isoformat() != as_of:
        raise ValueError("Data-base inválida no diretório público da seleção.")
    names = directory.get("companies")
    if (
        not isinstance(names, list) or not names
        or any(not isinstance(name, str) or not name or name.strip() != name for name in names)
        or len(set(names)) != len(names)
    ):
        raise ValueError("O diretório público deve conter nomes oficiais, preenchidos e únicos.")

    archive_years: set[int] = set()
    latest: dict[int, dict[str, str]] = {}
    for path in fca_archives:
        match = FCA_FILENAME.fullmatch(path.name)
        if not match:
            raise ValueError(f"Nome de arquivo FCA incompatível: {path.name}.")
        year = int(match.group(1))
        if year in archive_years:
            raise ValueError(f"Informe um único ZIP do FCA por ano. Duplicado: {year}.")
        archive_years.add(year)
        with read_archive(path) as (archive, _, collected):
            before = min(cutoff, collected.astimezone(SAO_PAULO).date())
            for raw_code, filing in declarations(archive, year, before, company_codes=None).items():
                code = parse_cvm_code(raw_code)
                if code is None:
                    continue
                previous = latest.get(code)
                order = declaration_order(filing)
                if previous is not None:
                    previous_order = declaration_order(previous)
                    if order < previous_order:
                        continue
                    if order == previous_order and filing != previous:
                        raise ValueError(f"CVM {code}: formulários cadastrais conflitantes.")
                latest[code] = filing

    wanted = set(names)
    codes_by_name: dict[str, int] = {}
    for code, filing in latest.items():
        name = filing["DENOM_CIA"].strip()
        if name not in wanted:
            continue
        if name in codes_by_name:
            raise ValueError(f"Nome ambíguo no FCA na data-base da seleção: {name}.")
        if filing["CATEG_DOC"] != "FCA" or parse_cnpj(filing["CNPJ_CIA"]) is None:
            raise ValueError(f"CVM {code}: identificação incompatível no FCA.")
        classification_url(filing["LINK_DOC"])
        codes_by_name[name] = code

    missing = wanted - codes_by_name.keys()
    if missing:
        raise ValueError(f"Nomes oficiais ausentes no FCA na data-base da seleção: {', '.join(sorted(missing))}.")
    return {
        "schemaVersion": "1.0.0",
        "asOf": as_of,
        "companies": [{"cvmCode": codes_by_name[name], "name": name} for name in names],
    }


def freeze_selection_fca(directory: dict, fca_archives: list[Path]) -> dict:
    """Guarda apenas os campos cadastrais necessários para as próximas DFPs."""
    selection = build_refresh_selection(directory, fca_archives)
    identities, archives = comparison_identities(selection, directory, fca_archives)
    return {
        "schemaVersion": "1.0.0",
        "asOf": selection["asOf"],
        "source": SOURCE,
        "archives": archives,
        "companies": [{"cvmCode": code, **identity} for code, identity in identities.items()],
    }


def read_selection_fca(directory: dict, reference: dict) -> tuple[dict[int, dict], list[dict]]:
    """Valida o cadastro congelado contra a seleção e a proveniência do FCA original."""
    if not isinstance(reference, dict):
        raise ValueError("Cadastro congelado incompatível com o diretório da seleção.")
    cutoff, names = selected_companies(reference, directory)
    if reference.get("source") != SOURCE:
        raise ValueError("Fonte do cadastro congelado incompatível com o FCA da CVM.")
    archives = reference.get("archives")
    if not isinstance(archives, list) or not archives or any(not isinstance(archive, dict) for archive in archives):
        raise ValueError("Originais do FCA ausentes no cadastro congelado.")

    collected_by_year = {}
    for archive in archives:
        year = archive.get("year")
        if (
            type(year) is not int or year < 1 or year in collected_by_year or archive.get("kind") != "fca"
            or archive.get("url") != f"{ORIGIN}fca_cia_aberta_{year}.zip"
            or not re.fullmatch(r"[a-f0-9]{64}", archive.get("sha256", ""))
        ):
            raise ValueError("Original do FCA incompatível com o cadastro congelado.")
        collected = datetime.fromisoformat(archive["retrievedAt"])
        if collected.utcoffset() is None:
            raise ValueError("Instante de coleta sem fuso no cadastro congelado.")
        collected_by_year[year] = collected.astimezone(SAO_PAULO).date()

    identities = {}
    for company in reference["companies"]:
        code = company["cvmCode"]
        filing = company["classification"]
        if not isinstance(filing, dict):
            raise ValueError(f"CVM {code}: formulário inválido no cadastro congelado.")
        reference_date = date.fromisoformat(filing["referenceDate"])
        received = date.fromisoformat(filing["receivedAt"])
        collected = collected_by_year.get(filing["archiveYear"])
        sector = company.get("sector")
        if (
            collected is None or not reference_date <= received <= min(cutoff, collected)
            or type(filing.get("version")) is not int or filing["version"] < 1
            or classification_url(filing["filingUrl"]) != filing["filingUrl"]
            or parse_cnpj(company.get("cnpj")) is None
            or not isinstance(sector, str) or not sector or sector.strip() != sector
        ):
            raise ValueError(f"CVM {code}: identidade ou data incompatível no cadastro congelado.")
        identities[code] = {
            "name": names[code],
            "sector": sector,
            "cnpj": company["cnpj"],
            "classification": filing,
        }
    return dict(sorted(identities.items())), sorted(archives, key=lambda archive: archive["year"])
