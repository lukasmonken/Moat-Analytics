"""Contas por ano e por trimestre para os gráficos da ficha.

Os anos vêm da DFP de cada exercício, como foi entregue. Os trimestres trazem as contas que o lote
trimestral não guarda e usam a mesma separação dele. Dívida é saldo na data: não soma nem subtrai.
EBITDA, capital de giro e dividendos só existem por ano.
"""

from collections.abc import Callable
from datetime import UTC, date, datetime
from decimal import Decimal
from pathlib import Path

from ..moat_sector_reinvestment import BALANCE_ACCOUNTS, BLANK_BALANCE
from .archives import read_archive
from .dfp import SOURCE, CsvRow, amount, normalize
from .quarterly_results import (
    CASH_FLOW, ENDS, MISSING, STATEMENTS, Read, Value, filled, period, readers, year_results,
)
from .sector_dividends import FINANCING_ACCOUNT, plain_label
from .sector_multiples import METHOD as BASE_METHOD
from .sector_multiples import OTHER_HOLDERS, PAYOUT
from .sector_reinvestment_notes import EXCLUDED_ISSUERS
from .sector_roic import INDIVIDUAL_FILINGS, NEWEST, PRIOR, filing_key
from .trailing_accounts import (
    BALANCES, DATASET, ROUNDING, FLOWS as CASH_STATEMENTS, Archive, Statements, attempt, debt_and_cash, debt_reviewed,
    dfc_depreciation, dfc_lines_depreciation, dfc_total_depreciation, dva_depreciation, exact, paid_dividends,
    same_scope_depreciation, single, statement_basis,
)

METHOD = "company-history.v2"
HISTORY_YEARS = 5
DEBTS = ("grossDebtBrl", "netDebtBrl")
FLOWS = ("grossProfitBrl", "totalIncomeBrl", "operatingCashBrl")
RESULTS = ("revenueBrl", "ebitBrl", "netIncomeBrl")
CASH = ("ebitdaBrl", "workingCapitalChangeBrl")
DIVIDENDS = "dividendsJcpBrl"
# Receita, EBIT, lucro, ativo e patrimônio.
CONFIRMING_ACCOUNTS = (("DRE", "3.01"), ("DRE", "3.05"), ("DRE", "3.11"), ("BPA", "1"), ("BPP", "2.03"))

NO_BALANCE = "Balanço do trimestre indisponível na coleta."
UNCLEAR_PAYMENT = "O balanço consolidado mostra dividendos pagos que não aparecem no individual da empresa."
ALONE = "A empresa só entregou o balanço individual neste exercício."


def operating_cash(statements: Statements, basis: str) -> Decimal:
    """Caixa líquido das operações. Cada empresa publica a DFC por um dos dois métodos."""
    found = [
        single(statements[name][basis], "6.01", ("Caixa Líquido Atividades Operacionais",))
        for name in CASH_FLOW if any(row["CD_CONTA"] == "6.01" for row in statements[name][basis])
    ]
    # Quem usa só um método pode deixar o outro formulário zerado.
    values = {value for value in found if value} or set(found)
    if len(values) != 1:
        raise ValueError("Caixa das operações ausente ou divergente na DFC.")
    return values.pop()


def extra_readers(company: dict) -> dict[str, Read]:
    if company["metric"] != "ROIC":
        return {}
    individual = company["filing"].get("basis") == "individual"

    def basis(rows: Statements) -> str:
        return statement_basis(rows, individual)

    return {
        "grossProfitBrl": lambda rows: single(rows["DRE"][basis(rows)], "3.03", ("Resultado Bruto",)),
        "totalIncomeBrl": lambda rows: single(
            rows["DRE"][basis(rows)], "3.11",
            ("Lucro/Prejuízo Consolidado do Período", "Lucro/Prejuízo do Período"),
        ),
        "operatingCashBrl": lambda rows: operating_cash(rows, basis(rows)),
    }


def confirmed_alone(archives: dict[tuple[str, int], Archive], code: str, year: int, cutoff: str) -> bool:
    """O individual vale pelo consolidado quando a DFP seguinte repete os mesmos números como comparativo."""
    end = f"{year}-12-31"
    pair = [(archives.get(("dfp", when)), f"{when}-12-31") for when in (year, year + 1)]
    filings = [archive.latest(code, cutoff, reference) if archive else None for archive, reference in pair]
    if not all(filings):
        return False
    own, later = (
        archive.period(filing, order, end)  # type: ignore[union-attr,arg-type]
        for (archive, _), filing, order in zip(pair, filings, (NEWEST, PRIOR))
    )
    scope = "ind" if filing_key(code, filings[1]) in INDIVIDUAL_FILINGS else "con"  # type: ignore[arg-type]

    def total(statements: Statements, basis: str, statement: str, account: str) -> Decimal:
        rows = [row for row in statements[statement][basis] if row["CD_CONTA"] == account]
        if len(rows) != 1:
            raise ValueError("Conta ausente ou repetida.")
        return normalize(rows[0])[0]

    for statement, account in CONFIRMING_ACCOUNTS:
        before, _ = attempt(lambda: total(own, "ind", statement, account))
        after, _ = attempt(lambda: total(later, scope, statement, account))
        if not before or after is None or abs(before - after) > ROUNDING:
            return False
    return True


def own_only(filing: CsvRow, statements: Statements, alone: bool = False) -> Statements:
    """A DFP conferida como individual pode trazer o consolidado em branco, como a da TIM."""
    if not alone and filing_key(filing["CD_CVM"], filing) not in INDIVIDUAL_FILINGS:
        return statements
    return {name: {**bases, "con": []} for name, bases in statements.items()}


def debts(
    archive: Archive, filing: CsvRow, order: str, end: str, reviewed: bool, individual: bool, alone: bool = False,
) -> tuple[Value, Value]:
    """Dívida bruta e líquida com as mesmas contas do ROIC."""
    statements = own_only(filing, archive.period(filing, order, end), alone)
    basis = "ind" if individual and not statements["BPP"]["con"] else "con"
    if not statements["BPP"][basis] and statements["BPP"]["ind"]:
        return (None, ALONE), (None, ALONE)
    pair, reason = attempt(lambda: debt_and_cash(statements, basis, filing["CD_CVM"], reviewed))  # type: ignore[arg-type,return-value]
    if pair is None:
        return (None, reason), (None, reason)
    debt, cash = pair  # type: ignore[misc]
    return (debt, ""), (debt - cash, "")


def working_capital(statements: Statements, basis: str) -> Decimal:
    """Clientes mais estoques menos fornecedores, as mesmas contas do reinvestimento."""
    receivables, inventories, suppliers = (
        single(statements[statement][basis], account, (label,))
        for (statement, account), (_, label) in BALANCE_ACCOUNTS.items()
    )
    if not any((receivables, inventories, suppliers)):
        raise ValueError(BLANK_BALANCE)
    if min(receivables, inventories, suppliers) < 0:
        raise ValueError("Saldo negativo nas contas de capital de giro.")
    return receivables + inventories - suppliers


def reliable_depreciation(company: dict, archive: Archive | None, filing: CsvRow | None, individual: bool) -> list[Read]:
    """Leituras para os outros anos, na ordem de uso.

    Se a empresa separa a depreciação em linhas, a escolha conferida no ano-base vale em todos os anos.
    Depois vêm as leituras que repetem no ano-base o valor já conferido.
    """
    end = company["filing"]["referenceDate"]

    def of(read: Callable[[Statements, str], Decimal]) -> Read:
        # Sem consolidado, só chega aqui o individual já conferido.
        return lambda rows: read(rows, statement_basis(rows, True))

    usual = of(dfc_depreciation)
    if archive is None or filing is None or company["ebitdaBrl"] is None or company["ebitBrl"] is None:
        return [usual]
    statements = own_only(filing, archive.period(filing, NEWEST, end))
    accepted = exact(company["ebitdaBrl"]) - exact(company["ebitBrl"])
    same_scope = same_scope_depreciation(statements, statement_basis(statements, individual), accepted)
    first = usual if same_scope is None else of(same_scope)
    others = map(of, (dfc_lines_depreciation, dva_depreciation, dfc_total_depreciation))
    return [first, *(read for read in others if attempt(lambda: read(statements))[0] == accepted)]


def cash_results(
    company: dict, archive: Archive, filing: CsvRow, year: int, ebit: int | float | None, individual: bool,
    depreciations: list[Read], alone: bool = False,
) -> dict[str, Value]:
    """EBITDA e aumento do capital de giro no ano, para o caixa a partir do EBITDA."""
    end = f"{year}-12-31"
    now = own_only(filing, archive.period(filing, NEWEST, end), alone)
    before = own_only(filing, archive.period(filing, PRIOR, f"{year - 1}-12-31"), alone)
    basis = statement_basis(now, individual)
    if basis == "con" and not now["DRE"]["con"] and now["DRE"]["ind"]:
        return dict.fromkeys(CASH, (None, ALONE))
    if end == company["filing"]["referenceDate"]:
        published = company["ebitdaBrl"]
        ebitda = (None, company["gaps"].get("ebitdaBrl", "EBITDA indisponível.")) if published is None else (exact(published), "")
    else:
        depreciation, reason = None, ""
        for read in depreciations:
            if depreciation is None:
                depreciation, failure = attempt(lambda: read(now))
                reason = reason or failure
        if ebit is None or depreciation is None:
            ebitda = None, reason or "EBIT indisponível no exercício."
        else:
            ebitda = exact(ebit) + depreciation, ""
    if filing["CD_CVM"] in EXCLUDED_ISSUERS:
        # O EBIT é quase todo lucro de participações, que não entra no caixa.
        change: Value = None, EXCLUDED_ISSUERS[filing["CD_CVM"]]
    else:
        change = attempt(lambda: working_capital(now, basis) - working_capital(before, basis))
    return {"ebitdaBrl": ebitda, "workingCapitalChangeBrl": change}


def year_dividends(statements: Statements) -> Decimal:
    """Dividendos e JCP pagos pela controladora. O zero só vale se o consolidado não mostrar outro pagamento."""
    paid = paid_dividends(statements)
    if paid == 0 and any(
        PAYOUT.search(label) and not OTHER_HOLDERS.search(label) and normalize(row)[0] < -ROUNDING
        for statement in CASH_FLOW for row in statements[statement]["con"]
        if FINANCING_ACCOUNT.fullmatch(row["CD_CONTA"])
        for label in (" ".join(plain_label(row["DS_CONTA"]).split()),)
    ):
        raise ValueError(UNCLEAR_PAYMENT)
    return paid


def write(entry: dict, field: str, value: Value) -> None:
    entry[field] = None if value[0] is None else amount(value[0])
    if value[0] is None:
        entry["gaps"][field] = value[1].replace("no balanço trimestral", "no formulário da CVM")


def annual_results(
    company: dict, code: str, archives: dict[tuple[str, int], Archive], base: int, cutoff: str,
    incomes: dict[int, int | float],
) -> list[dict]:
    alone_company = {**company, "filing": {**company["filing"], "basis": "individual"}}
    usual_fields = {**readers(company), **extra_readers(company)}
    own_fields = {**readers(alone_company), **extra_readers(alone_company)}
    individual = company["filing"].get("basis") == "individual"
    names = (*RESULTS, *FLOWS, *DEBTS, *CASH, DIVIDENDS)
    closed = archives.get(("dfp", base))
    depreciations = reliable_depreciation(
        company, closed, closed.latest(code, cutoff, company["filing"]["referenceDate"]) if closed else None, individual,
    ) if company["metric"] == "ROIC" else []
    years = []
    for year in range(base - HISTORY_YEARS + 1, base + 2):
        archive, end = archives.get(("dfp", year)), f"{year}-12-31"
        filing = archive.latest(code, cutoff, end) if archive else None
        entry: dict = {
            "endDate": end, "form": "DFP", "filingUrl": filing and filing["LINK_DOC"].replace("http://", "https://", 1),
            **dict.fromkeys(names), "gaps": {},
        }
        years.append(entry)
        if archive is None or filing is None:
            wanted = (*usual_fields, DIVIDENDS, *((*DEBTS, *CASH) if company["metric"] == "ROIC" else ()))
            entry["gaps"] = dict.fromkeys(wanted, "DFP do exercício indisponível na CVM.")
            continue
        statements = own_only(filing, period(archive, filing, NEWEST, f"{year}-01-01", end))
        # Sem conferir que a empresa não tem controladas, o individual não substitui o consolidado.
        blank = not any(normalize(row)[0] for row in statements["DRE"]["con"])
        alone = bool(company["metric"] == "ROIC" and blank and statements["DRE"]["ind"])
        confirmed = alone and filing_key(code, filing) not in INDIVIDUAL_FILINGS and confirmed_alone(
            archives, code, year, cutoff,
        )
        if confirmed:
            statements = own_only(filing, statements, True)
        own = individual or confirmed
        alone = alone and not individual and not confirmed and not statements["DRE"]["con"]
        fields = own_fields if confirmed else usual_fields
        for field, read in fields.items():
            # No ano-base vale o número já conferido, o mesmo que a ficha mostra.
            checked = company.get(field) if end == company["filing"]["referenceDate"] else None
            if field == "netIncomeBrl" and checked is None:
                checked = incomes.get(year)
            value = (None, ALONE) if alone else filled(read, statements)
            write(entry, field, value if checked is None else (exact(checked), ""))
        if company["metric"] == "ROIC":
            reviewed = debt_reviewed(code, {"referenceDate": end, "version": filing["VERSAO"]})
            for field, value in zip(DEBTS, debts(archive, filing, NEWEST, end, reviewed, own, confirmed)):
                write(entry, field, value)
            for field, value in cash_results(
                company, archive, filing, year, entry["ebitBrl"], own, depreciations, confirmed,
            ).items():
                write(entry, field, value)
        paid = company[DIVIDENDS] if end == company["filing"]["referenceDate"] else None
        # Os dividendos saem da DFC individual, que existe mesmo sem o consolidado.
        write(entry, DIVIDENDS, (exact(paid), "") if paid is not None else attempt(
            lambda: year_dividends(archive.period(filing, NEWEST, end)),
        ))
    while years and years[-1]["filingUrl"] is None:
        years.pop()
    # A empresa que abriu o capital no período começa no primeiro formulário.
    while years and years[0]["filingUrl"] is None:
        years.pop(0)
    return years[-HISTORY_YEARS:]


def quarter_extras(company: dict, code: str, archives: dict[tuple[str, int], Archive], base: int, cutoff: str) -> list[dict]:
    fields = extra_readers(company)
    if not fields:
        return []
    uneven: set[str] = set()
    reviewed = debt_reviewed(code, company["filing"])
    individual = company["filing"].get("basis") == "individual"
    result = []
    for year, order, filed in ((base - 1, PRIOR, base), (base, NEWEST, base), (base + 1, NEWEST, base + 1)):
        interim, annual = archives.get(("itr", filed)), archives.get(("dfp", filed))
        quarters = year_results(company, code, year, order, interim, annual, cutoff, uneven, fields)
        for index, quarter in enumerate(quarters):
            archive, when, stage = annual if index == 3 else interim, filed, order
            if order == PRIOR and index < 3:
                # O ITR compara o balanço com o de dezembro. O saldo vem do formulário do próprio ano.
                archive, when, stage = archives.get(("itr", year)), year, NEWEST
            filing = archive.latest(code, cutoff, f"{when}-{ENDS[index]}") if archive else None
            if archive is None or filing is None:
                missing = NO_BALANCE if order == PRIOR and index < 3 else MISSING
                values: tuple[Value, Value] = (None, missing), (None, missing)
            else:
                values = debts(archive, filing, stage, quarter["endDate"], reviewed, individual)
            for field, value in zip(DEBTS, values):
                write(quarter, field, value)
        result.extend(quarters)
    while result and result[-1]["filingUrl"] is None:
        result.pop()
    # O endereço do formulário já está no lote trimestral.
    return [{key: value for key, value in quarter.items() if key not in ("filingUrl", "form")} for quarter in result]


def company_history(
    company: dict, code: str, archives: dict[tuple[str, int], Archive], base: int, cutoff: str,
    incomes: dict[int, int | float],
) -> dict:
    result = {"name": company["name"], "metric": company["metric"], "years": [], "quarters": [], "gap": None}
    if company["filing"] is None or all(company[field] is None for field in readers(company)):
        return {**result, "gap": company["gaps"]["netIncomeBrl"]}
    years = annual_results(company, code, archives, base, cutoff, incomes)
    # O 4º trimestre parte do mesmo ano mostrado no gráfico anual.
    closed = next((year for year in years if year["endDate"] == company["filing"]["referenceDate"]), {})
    checked = {**{field: closed.get(field) for field in FLOWS}, **company}
    return {**result, "years": years, "quarters": quarter_extras(checked, code, archives, base, cutoff)}


def create_company_history(
    base: dict, roe: dict, codes: dict[str, str], archives: dict[tuple[str, int], Path], cutoff: date,
    published: dict | None = None,
) -> dict:
    """Um registro por companhia da base anual, com formulários recebidos até a data de corte."""
    manifest = base["manifest"]
    if manifest["methodologyVersion"] != BASE_METHOD or codes.keys() != {row["name"] for row in base["companies"]}:
        raise ValueError("A base anual dos múltiplos não corresponde à seleção.")
    # O lucro dos bancos já conciliado no ROE, o mesmo que a ficha usa.
    incomes = {
        company["name"]: {
            row["year"]: row["inputs"]["netIncomeBrl"] for row in company["observations"] if row["inputs"]
        }
        for company in roe["companies"]
    }
    year = manifest["year"]
    read: dict[tuple[str, int], Archive] = {}
    sources = []
    for key, path in sorted(archives.items()):
        with read_archive(path) as (archive, checksum, collected):
            flows = CASH_STATEMENTS if key[0] == "dfp" else (*STATEMENTS, *CASH_FLOW)
            read[key] = Archive(archive, *key, set(codes.values()), (*flows, *BALANCES))
            sources.append({
                "kind": key[0], "year": key[1], "url": f"{DATASET}/{key[0].upper()}/DADOS/{path.name}",
                "sha256": checksum, "retrievedAt": collected.isoformat(timespec="seconds"),
            })
    companies = [
        company_history(
            company, codes[company["name"]], read, year, cutoff.isoformat(), incomes.get(company["name"], {}),
        )
        for company in base["companies"]
    ]
    # Na virada da base, quem ainda não entregou a DFP nova mantém a série publicada.
    previous = published and published["manifest"]
    if published and previous and (previous["asOf"], previous.get("methodologyVersion")) == (manifest["asOf"], METHOD):
        kept = {company["name"]: company for company in published["companies"] if company["years"]}
        waiting = {company["name"] for company in base["companies"] if company["filing"] is None}
        companies = [kept.get(row["name"], row) if row["name"] in waiting else row for row in companies]
    return {
        "manifest": {
            "schemaVersion": "1.0.0", "methodologyVersion": METHOD, "asOf": manifest["asOf"],
            "baseYear": year, "cutoffDate": cutoff.isoformat(),
            "generatedAt": datetime.now(UTC).isoformat(timespec="seconds"),
            "source": SOURCE, "archives": sources,
        },
        "companies": companies,
    }
