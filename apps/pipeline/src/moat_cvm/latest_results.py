"""Último balanço de cada companhia e o anterior, com lucro, ROIC ou ROE e dívida de 12 meses.

As contas são as de `trailing_accounts`. A DFP do ano seguinte ao da base entra assim que chega à
CVM, sem esperar as outras companhias, que é o que a base anual faz.
"""

from datetime import UTC, date, datetime
from pathlib import Path

from .archives import read_archive
from .dfp import SOURCE
from .quality import ROIC_TAX
from .sector_multiples import METHOD as BASE_METHOD
from .trailing_accounts import BALANCES, DATASET, FLOWS, Archive, exact, trailing_company

METHOD = "latest-results.v1"
FIELDS = ("netIncomeBrl", "returnRate", "leverage")
UNREAD = "As contas do balanço mais recente não puderam ser lidas."


def return_rate(company: dict, row: dict) -> tuple[float | None, str]:
    """ROIC ou ROE com a mesma conta do ranking. No exercício da base, vale a taxa anual publicada."""
    if row["filing"]["referenceDate"] == company["filing"]["referenceDate"]:
        return company["returnRate"], company["gaps"].get("returnRate", "")
    field = "ebitBrl" if company["metric"] == "ROIC" else "netIncomeBrl"
    if row[field] is None:
        return None, row["gaps"][field]
    capital = row["capital"]
    if capital is None:
        return None, row["capitalGap"]
    ends = [exact(capital[name]) for name in ("openingBrl", "closingBrl")]
    if min(ends) <= 0:
        return None, "A base de abertura e a de encerramento precisam ser positivas."
    earnings = exact(row[field]) * (1 - ROIC_TAX if company["metric"] == "ROIC" else 1)
    return float(earnings / (sum(ends) / 2)), ""


def leverage(company: dict, row: dict) -> tuple[float | None, str]:
    if company["metric"] != "ROIC":
        return None, "Sem uso em bancos e seguradoras."
    for field in ("ebitdaBrl", "netDebtBrl"):
        if row[field] is None:
            return None, row["gaps"][field]
    if row["ebitdaBrl"] <= 0:
        return None, "EBITDA não positivo."
    return float(exact(row["netDebtBrl"]) / exact(row["ebitdaBrl"])), ""


def summary(company: dict, row: dict, first_received: str) -> dict:
    """Um balanço: formulário, datas e os três indicadores, com o motivo de cada ausência."""
    income = row["netIncomeBrl"]
    values = {
        "netIncomeBrl": (income, row["gaps"].get("netIncomeBrl", "")),
        "returnRate": return_rate(company, row), "leverage": leverage(company, row),
    }
    return {
        **row["filing"], "firstReceivedAt": first_received, "startDate": row["startDate"], "restated": row["restated"],
        **{field: value for field, (value, _) in values.items()},
        "gaps": {field: reason or "Dado indisponível." for field, (value, reason) in values.items() if value is None},
    }


def first_received(archive: Archive, code: str, reference: str, fallback: str) -> str:
    """A reapresentação não é entrega nova. A data que ordena é a da primeira versão."""
    return min((row["DT_RECEB"] for row in archive.filings.get(code, []) if row["DT_REFER"] == reference), default=fallback)


def latest_company(company: dict, code: str, archives: dict[tuple[str, int], Archive], year: int, cutoff: str) -> dict:
    result = {"name": company["name"], "metric": company["metric"], "current": None, "previous": None, "gap": None}
    filing = company["filing"]
    if filing is None or all(company[field] is None for field in ("netIncomeBrl", "equityBrl")):
        return {**result, "gap": company["gaps"].get("netIncomeBrl", UNREAD)}
    annual, before = archives["dfp", year], archives["itr", year]
    interim, closing = archives.get(("itr", year + 1)), archives.get(("dfp", year + 1))
    base_end = filing["referenceDate"]

    # Do mais novo ao mais antigo: DFP do ano seguinte, ITRs desse ano e a DFP da base.
    candidates: list[tuple[str, Archive | None, Archive, Archive]] = []
    if closing and closing.latest(code, cutoff, f"{year + 1}-12-31"):
        candidates.append((f"{year + 1}-12-31", closing, annual, closing))
    if interim:
        received = {row["DT_REFER"] for row in interim.filings.get(code, []) if row["DT_RECEB"] <= cutoff}
        candidates += [(end, interim, before, interim) for end in sorted(received, reverse=True) if end > base_end]
    candidates.append((base_end, None, before, annual))

    balances = []
    for reference, current, previous, source in candidates:
        row = trailing_company(company, code, annual, previous, current, cutoff, reference)
        if row["filing"]["referenceDate"] != reference:
            continue
        received = first_received(source, code, reference, row["filing"]["receivedAt"])
        balances.append(summary(company, row, received))
        if len(balances) == 2:
            break
    result["current"], result["previous"] = (*balances, None)[:2]
    return result


def with_published(company: dict, published: dict | None, cutoff: str) -> dict:
    """O balanço anterior à base e o de quem ainda não entregou a DFP nova vêm do lote publicado."""
    if published is None or published["current"] is None or published["metric"] != company["metric"]:
        return company
    old, new = published["current"], company["current"]
    if old["receivedAt"] > cutoff:
        return company
    if new is None or new["referenceDate"] < old["referenceDate"]:
        # Só quem espera a DFP da base nova chega aqui sem balanço: a base retida por inteiro tem outro motivo.
        return published
    if company["previous"] is not None:
        return company
    previous = old if old["referenceDate"] < new["referenceDate"] else published["previous"]
    return {**company, "previous": previous}


def create_latest_results(
    base: dict, codes: dict[str, str], archives: dict[tuple[str, int], Path], cutoff: date,
    published: dict | None = None,
) -> dict:
    """Um registro por companhia da base anual, com formulários recebidos até a data de corte."""
    manifest = base["manifest"]
    if manifest["methodologyVersion"] != BASE_METHOD or codes.keys() != {row["name"] for row in base["companies"]}:
        raise ValueError("A base anual dos múltiplos não corresponde à seleção.")
    year = manifest["year"]
    read: dict[tuple[str, int], Archive] = {}
    sources = []
    for key, path in archives.items():
        with read_archive(path) as (archive, checksum, collected):
            read[key] = Archive(archive, *key, set(codes.values()), (*FLOWS, *BALANCES))
            sources.append({
                "kind": key[0], "year": key[1], "url": f"{DATASET}/{key[0].upper()}/DADOS/{path.name}",
                "sha256": checksum, "retrievedAt": collected.isoformat(timespec="seconds"),
            })
    last = {company["name"]: company for company in (published or {"companies": []})["companies"]}
    return {
        "manifest": {
            "schemaVersion": "1.0.0", "methodologyVersion": METHOD, "asOf": manifest["asOf"],
            "baseYear": year, "cutoffDate": cutoff.isoformat(),
            "generatedAt": datetime.now(UTC).isoformat(timespec="seconds"),
            "source": SOURCE, "archives": sources,
        },
        "companies": [
            with_published(
                latest_company(company, codes[company["name"]], read, year, cutoff.isoformat()),
                last.get(company["name"]), cutoff.isoformat(),
            )
            for company in base["companies"]
        ],
    }
