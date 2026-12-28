"""Receita, EBIT e lucro de cada trimestre por companhia.

Do 1º ao 3º trimestre vale a coluna de três meses do ITR. A CVM não publica o 4º trimestre:
ele é o ano da DFP menos os nove meses do ITR. O ano anterior ao da base vem da coluna comparativa
dos mesmos formulários, para ficar no critério contábil do ano seguinte.
"""

from collections.abc import Callable
from datetime import UTC, date, datetime
from decimal import Decimal
from pathlib import Path

from .archives import read_archive
from .dfp import SOURCE, CsvRow, amount, normalize
from .sector_multiples import METHOD as BASE_METHOD
from .sector_multiples import _parent_income
from .sector_roic import NEWEST, PRIOR
from .trailing_accounts import (
    DATASET, EMPTY, ROUNDING, Archive, Statements, attempt, bank_income, by_account, exact, individual_income, single,
    statement_basis,
)

METHOD = "quarterly-results.v1"
FIELDS = ("revenueBrl", "ebitBrl", "netIncomeBrl")
ENDS = ("03-31", "06-30", "09-30", "12-31")
STARTS = ("01-01", "04-01", "07-01")
STATEMENTS = ("DRE", "DMPL")
CASH_FLOW = ("DFC_MI", "DFC_MD")
# O lucro inclui a operação vendida no ano e nos nove meses.
WITH_DISCONTINUED = ("netIncomeBrl", "totalIncomeBrl")
TOLERANCE = Decimal("0.1")
DISCONTINUED = ("Resultado Líquido de Operações Descontinuadas",)

MISSING = "Formulário do trimestre indisponível na CVM."
UNEVEN = "Os trimestres publicados não somam os nove meses do mesmo ano."
SCOPE = "O ano e os nove meses incluem negócios diferentes. A diferença não mostra só o 4º trimestre."
NEGATIVE = "A receita do ano é menor que a dos nove meses."

Read = Callable[[Statements], Decimal]
Value = tuple[Decimal | None, str]


def period(archive: Archive, filing: CsvRow, order: str, start: str, end: str) -> Statements:
    result: Statements = {}
    for statement in (*STATEMENTS, *CASH_FLOW):
        result[statement] = {}
        for basis in ("con", "ind"):
            rows: list[CsvRow] = []
            key = (filing["CD_CVM"], filing["DT_REFER"], int(filing["VERSAO"]), statement, basis, order)
            for row in archive.rows.get(key, []):
                if row["DT_INI_EXERC"] == start and row["DT_FIM_EXERC"] == end and row not in rows:
                    rows.append(row)
            result[statement][basis] = rows
    return result


def filled(read: Read, statements: Statements) -> Value:
    """Zero nestas contas é formulário sem preenchimento, como na TIM, e não resultado."""
    value, reason = attempt(lambda: read(statements))
    return (None, EMPTY) if value == 0 else (value, reason)


def discontinued(statements: Statements, individual: bool) -> Decimal:
    rows = [
        row for row in statements["DRE"][statement_basis(statements, individual)]
        if row["DS_CONTA"].strip() in DISCONTINUED and row["CD_CONTA"].count(".") == 1
    ]
    return sum((normalize(row)[0] for row in rows), Decimal(0))


def readers(company: dict) -> dict[str, Read]:
    individual = company["filing"].get("basis") == "individual"
    if company["metric"] != "ROIC":
        return {"netIncomeBrl": lambda rows: bank_income(rows) if rows["DRE"]["con"] else individual_income(rows)}

    def account(code: str, label: str) -> Read:
        return lambda rows: single(rows["DRE"][statement_basis(rows, individual)], code, (label,))

    return {
        "revenueBrl": account("3.01", "Receita de Venda de Bens e/ou Serviços"),
        "ebitBrl": account("3.05", "Resultado Antes do Resultado Financeiro e dos Tributos"),
        "netIncomeBrl": lambda rows: _parent_income(
            {basis: by_account(entries) for basis, entries in rows["DRE"].items()},
            statement_basis(rows, individual) == "ind",
        ),
    }


def year_results(
    company: dict, code: str, year: int, order: str, interim: Archive | None, annual: Archive | None,
    cutoff: str, uneven: set[str], fields: dict[str, Read] | None = None,
) -> list[dict]:
    """Trimestres de um ano. `uneven` guarda as contas que não fecharam, para o ano seguinte."""
    names = FIELDS if fields is None else tuple(fields)
    individual = company["filing"].get("basis") == "individual"
    filed = year if order == NEWEST else year + 1
    first = f"{year}-01-01"
    filings = [interim.latest(code, cutoff, f"{filed}-{end}") if interim else None for end in ENDS[:3]]
    filings.append(annual.latest(code, cutoff, f"{filed}-{ENDS[3]}") if annual else None)
    quarters = [
        {
            "endDate": f"{year}-{end}", "form": "DFP" if end == ENDS[3] else "ITR",
            "filingUrl": filing and filing["LINK_DOC"].replace("http://", "https://", 1),
            **dict.fromkeys(names), "gaps": {},
        }
        for end, filing in zip(ENDS, filings)
    ]

    def of(index: int, start: str) -> Statements:
        archive, filing = annual if index == 3 else interim, filings[index]
        if archive is None or filing is None:
            return {statement: {"con": [], "ind": []} for statement in (*STATEMENTS, *CASH_FLOW)}
        return period(archive, filing, order, start, f"{year}-{ENDS[index]}")

    to_date = [of(index, first) for index in range(4)]
    alone = [of(index, f"{year}-{start}") for index, start in enumerate(STARTS)]
    sold = [abs(discontinued(statements, individual)) for statements in to_date[2:]]

    for field, read in (readers(company) if fields is None else fields).items():
        totals = [filled(read, statements) for statements in to_date]
        published = f"{year}-{ENDS[3]}" == company["filing"]["referenceDate"]
        if order == NEWEST and published and company.get(field) is not None and filings[3]:
            totals[3] = exact(company[field]), ""
        nine, full = totals[2][0], totals[3][0]
        values: list[Value] = []
        for index, statements in enumerate(alone):
            value, reason = filled(read, statements)
            before = totals[index - 1][0] if index else Decimal(0)
            total = totals[index][0]
            # Sem a coluna de três meses, vale a diferença entre os dois acumulados.
            if value is None and reason != EMPTY and total is not None and before is not None:
                value = total - before
            values.append((value, reason))
        known = [value for value, _ in values if value is not None]
        if nine is None:
            # A mesma diferença do ano anterior só aparece com os nove meses. Até lá, o trimestre espera.
            doubt = field in uneven
        else:
            doubt = len(known) == 3 and abs(sum(known) - nine) > max(abs(nine) * TOLERANCE, ROUNDING)
        if doubt:
            values[:2] = [(None, UNEVEN)] * 2
            uneven.add(field)
        else:
            uneven.discard(field)

        if nine is None or full is None:
            values.append((None, totals[3][1] or totals[2][1]))
        elif field not in WITH_DISCONTINUED and sold[1] > 2 * sold[0]:
            values.append((None, SCOPE))
        elif field == "revenueBrl" and full <= nine:
            values.append((None, NEGATIVE))
        else:
            values.append((full - nine, ""))
        for quarter, filing, (value, reason) in zip(quarters, filings, values):
            quarter[field] = None if value is None else amount(value)
            if value is None:
                quarter["gaps"][field] = reason if filing else MISSING
    return quarters


def quarterly_company(
    company: dict, code: str, annual: Archive, previous: Archive, current: Archive | None,
    closing: Archive | None, cutoff: str,
) -> dict:
    result = {"name": company["name"], "metric": company["metric"], "quarters": [], "gap": None}
    if company["filing"] is None:
        return {**result, "gap": company["gaps"]["netIncomeBrl"]}
    if all(company[field] is None for field in readers(company)):
        return {**result, "gap": company["gaps"]["netIncomeBrl"]}
    base = int(company["filing"]["referenceDate"][:4])
    uneven: set[str] = set()
    quarters = [
        *year_results(company, code, base - 1, PRIOR, previous, annual, cutoff, uneven),
        *year_results(company, code, base, NEWEST, previous, annual, cutoff, uneven),
        *year_results(company, code, base + 1, NEWEST, current, closing, cutoff, uneven),
    ]
    while quarters and quarters[-1]["filingUrl"] is None:
        quarters.pop()
    return {**result, "quarters": quarters}


def create_quarterly_results(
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
            read[key] = Archive(archive, *key, set(codes.values()), STATEMENTS)
            sources.append({
                "kind": key[0], "year": key[1], "url": f"{DATASET}/{key[0].upper()}/DADOS/{path.name}",
                "sha256": checksum, "retrievedAt": collected.isoformat(timespec="seconds"),
            })
    companies = [
        quarterly_company(
            company, codes[company["name"]], read["dfp", year], read["itr", year], read.get(("itr", year + 1)),
            read.get(("dfp", year + 1)), cutoff.isoformat(),
        )
        for company in base["companies"]
    ]
    # Quem ainda não entregou a DFP nova na virada da base mantém a série publicada. O mesmo vale
    # se faltar um arquivo da CVM, para a série não perder trimestre.
    if published and published["manifest"]["asOf"] == manifest["asOf"]:
        kept = {company["name"]: company for company in published["companies"] if company["quarters"]}
        missing = {company["name"] for company in base["companies"] if company["filing"] is None}

        def last(company: dict) -> str:
            return company["quarters"][-1]["endDate"] if company["quarters"] else ""

        companies = [
            kept[name] if name in kept and (
                name in missing or company["quarters"] and last(company) < last(kept[name]) <= cutoff.isoformat()
            ) else company
            for company in companies for name in [company["name"]]
        ]
    return {
        "manifest": {
            "schemaVersion": "1.0.0", "methodologyVersion": METHOD, "asOf": manifest["asOf"],
            "baseYear": year, "cutoffDate": cutoff.isoformat(),
            "generatedAt": datetime.now(UTC).isoformat(timespec="seconds"),
            "source": SOURCE, "archives": sources,
        },
        "companies": companies,
    }
