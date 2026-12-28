"""Contas dos últimos 12 meses por companhia, usadas nos múltiplos de preço.

Resultado de 12 meses = ano da DFP + período do ano corrente no ITR − mesmo período do ano da DFP.
A DFP do ano seguinte ao da base já traz os 12 meses e entra assim que chega à CVM, sem soma.
Patrimônio e dívida líquida vêm do balanço mais recente.
O capital para o ROIC e o ROE usa esse balanço e o do mesmo trimestre do ano anterior.
"""

import csv
import io
from collections import defaultdict
from collections.abc import Callable, Iterable
from datetime import UTC, date, datetime
from decimal import Decimal, DecimalException
from pathlib import Path
from zipfile import ZipFile

from . import sector_comparison as banks
from .archives import read_archive
from .dfp import SOURCE, CsvRow, amount, normalize
from .sector_debt_notes import AUDITED_DEBT_REVIEWS, REVIEWED_DEBT_CODES, REVIEWED_DEBT_LABELS
from .sector_dividends import FINANCING_ACCOUNT, plain_label
from .sector_leverage import (
    DVA_CODE, DVA_LABEL, DVA_TOLERANCE, GROUPS, DFCRow, _depreciation, _dva_row, _label, _total, depreciation_lines,
    dva_depreciation_accounts, dva_evidence,
)
from .sector_multiples import METHOD as BASE_METHOD
from .sector_multiples import OTHER_HOLDERS, PAYOUT, _paid_dividends, _parent_equity, _parent_income
from .sector_roic import DEBT_UNDER_REVIEW, NEWEST, PRIOR, balance_capital, other_debt

METHOD = "multiples-base-ltm.v1"
DATASET = "https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC"
FLOWS = ("DRE", "DFC_MI", "DFC_MD", "DVA", "DMPL")
BALANCES = ("BPA", "BPP")
RESULTS = ("revenueBrl", "ebitBrl", "ebitdaBrl", "netIncomeBrl", "dividendsJcpBrl")
FIELDS = (*RESULTS, "equityBrl", "netDebtBrl")
BANK_FIELDS = ("netIncomeBrl", "dividendsJcpBrl", "equityBrl")
ROUNDING = 2000
EMPTY = "A empresa não preencheu a conta neste formulário."
BOTH_HOLDERS = "controladores e nao controladores"
HOLDERS = ("acionist", "controlador", "provento", "dividend", "jcp", "jscp", "capital proprio", "lucro")

# Demonstração → base → linhas de um formulário em um período.
Statements = dict[str, dict[str, list[CsvRow]]]
DepreciationReader = Callable[[Statements, str], Decimal]
Reader = Callable[[], Decimal]


class Archive:
    """Linhas das companhias da seleção em um ZIP da CVM."""

    def __init__(self, archive: ZipFile, kind: str, year: int, codes: set[str], statements: tuple[str, ...]):
        prefix = f"{kind}_cia_aberta"
        self.filings: dict[str, list[CsvRow]] = defaultdict(list)
        for row in selected_rows(archive, f"{prefix}_{year}.csv", codes):
            self.filings[row["CD_CVM"]].append(row)
        self.rows: dict[tuple, list[CsvRow]] = defaultdict(list)
        for statement in statements:
            for basis in ("con", "ind"):
                for row in selected_rows(archive, f"{prefix}_{statement}_{basis}_{year}.csv", codes):
                    if statement == "DMPL" and row["CD_CONTA"] != banks.DMPL_INCOME_CODE:
                        continue
                    key = (row["CD_CVM"], row["DT_REFER"], int(row["VERSAO"]), statement, basis, row["ORDEM_EXERC"])
                    self.rows[key].append(row)

    def latest(self, code: str, cutoff: str, reference: str | None = None) -> CsvRow | None:
        """Versão mais recente recebida até a data de corte."""
        received = [
            row for row in self.filings.get(code, [])
            if row["DT_RECEB"] <= cutoff and reference in (None, row["DT_REFER"])
        ]
        return max(received, key=lambda row: (row["DT_REFER"], int(row["VERSAO"])), default=None)

    def period(self, filing: CsvRow, order: str, end: str) -> Statements:
        """Período acumulado desde 1º de janeiro e o balanço da data final."""
        result: Statements = {}
        for statement in (*FLOWS, *BALANCES):
            result[statement] = {}
            for basis in ("con", "ind"):
                key = (filing["CD_CVM"], filing["DT_REFER"], int(filing["VERSAO"]), statement, basis, order)
                rows: list[CsvRow] = []
                for row in self.rows.get(key, []):
                    if (
                        row["DT_FIM_EXERC"] == end and row not in rows
                        and (statement in BALANCES or row["DT_INI_EXERC"] == f"{end[:4]}-01-01")
                    ):
                        rows.append(row)
                result[statement][basis] = rows
        return result


def selected_rows(archive: ZipFile, member: str, codes: set[str]) -> Iterable[CsvRow]:
    """Lê só as companhias pedidas. Os arquivos trimestrais somam centenas de megabytes."""
    if member not in archive.namelist():
        return
    with archive.open(member) as binary, io.TextIOWrapper(binary, encoding="latin1", newline="") as text:
        header = next(csv.reader([next(text)], delimiter=";"))
        position = header.index("CD_CVM")
        lines = (line for line in text if any(part in codes for part in line.split(";", position + 1)))
        for values in csv.reader(lines, delimiter=";"):
            row = dict(zip(header, values, strict=True))
            if row["CD_CVM"] in codes:
                yield row


def by_account(rows: list[CsvRow]) -> dict[str, list[CsvRow]]:
    grouped: dict[str, list[CsvRow]] = defaultdict(list)
    for row in rows:
        grouped[row["CD_CONTA"]].append(row)
    return grouped


def single(rows: list[CsvRow], code: str, labels: tuple[str, ...]) -> Decimal:
    matches = [row for row in rows if row["CD_CONTA"] == code]
    if len(matches) != 1 or matches[0]["DS_CONTA"].strip().casefold() not in [label.casefold() for label in labels]:
        raise ValueError(f"Conta {code} ausente ou com classificação divergente no balanço trimestral.")
    return normalize(matches[0])[0]


def first_label(rows: list[CsvRow], codes: tuple[str, ...], labels: tuple[str, ...]) -> Decimal:
    matches = [
        row for row in rows
        if row["CD_CONTA"] in codes and row["DS_CONTA"].strip().casefold() in [label.casefold() for label in labels]
    ]
    if len(matches) != 1:
        raise ValueError("Conta do balanço individual sem classificação inequívoca.")
    return normalize(matches[0])[0]


def individual_income(period: Statements) -> Decimal:
    return first_label(period["DRE"]["ind"], banks.INCOME_LAYOUTS, (
        "Lucro ou Prejuízo Líquido do Período", "Lucro/Prejuízo do Período",
    ))


def bank_income(period: Statements) -> Decimal:
    rows = by_account(period["DRE"]["con"])
    layout = banks.find_layout(rows, banks.INCOME_LAYOUTS, banks.INCOME_LABELS, "DRE")
    total = banks.require_record(rows, layout, "DRE", "income", *banks.INCOME_LABELS)[1]
    parent = banks.require_record(rows, f"{layout}.01", "DRE", "parentIncome", *banks.PARENT_INCOME_LABELS)[1]
    minority = banks.require_record(rows, f"{layout}.02", "DRE", "minorityIncome", *banks.MINORITY_INCOME_LABELS)[1]
    if abs(parent + minority - total) <= ROUNDING:
        return parent
    # Sem a atribuição na DRE, o lucro individual da controladora precisa fechar com o consolidado.
    own, _ = attempt(lambda: individual_income(period))
    if own is not None and parent == 0 and abs(total - minority - own) <= ROUNDING:
        return own
    # A DMPL do mesmo formulário decide quando a atribuição da DRE não soma o total, como no Santander.
    attributed = [
        [normalize(row)[0] for row in period["DMPL"]["con"] if row["COLUNA_DF"].strip() == column]
        for column in banks.DMPL_INCOME_COLUMNS
    ]
    if all(len(values) == 1 for values in attributed):
        (parent,), (minority,), (published,) = attributed
        if abs(parent + minority - published) <= ROUNDING and abs(published - total) <= ROUNDING:
            return parent
    raise ValueError(banks.INCOME_MISMATCH)


def dva_depreciation(period: Statements, basis: str) -> Decimal:
    row = _dva_row(tuple(period["DVA"][basis]), DVA_CODE, DVA_LABEL)
    if row is None:
        raise ValueError("Depreciação e amortização indisponíveis na DVA.")
    value = -normalize(row)[0]
    if value < 0:
        raise ValueError("Saldo de depreciação e amortização negativo na DVA.")
    return value


def operating_rows(period: Statements, basis: str) -> list[DFCRow]:
    return [
        (statement, row) for statement, prefix in GROUPS.items()
        for row in period[statement][basis] if row["CD_CONTA"].startswith(prefix)
    ]


def dfc_depreciation(period: Statements, basis: str) -> Decimal:
    return _depreciation(operating_rows(period, basis), tuple(filter(dva_evidence, period["DVA"][basis])))[0]


def dfc_lines_depreciation(period: Statements, basis: str) -> Decimal:
    """Soma das linhas da DFC. Bem abaixo da DVA, alguma linha está com outro nome e a soma não vale."""
    total = sum((normalize(row)[0] for _, row in depreciation_lines(operating_rows(period, basis))), Decimal(0))
    published = dva_depreciation_accounts(tuple(filter(dva_evidence, period["DVA"][basis])))
    complete = -sum(exact(account["amountBrl"]) for account in published[-1]) if published else Decimal(0)
    if total < complete * (1 - DVA_TOLERANCE):
        raise ValueError("A DFC mostra menos depreciação e amortização que a DVA.")
    return total


def same_scope_depreciation(year: Statements, basis: str, accepted: Decimal) -> DepreciationReader | None:
    """Repete em outro período a escolha feita no exercício conferido, que soma as linhas ou usa uma delas.

    Com uma linha só, não há escolha a repetir.
    """
    try:
        lines = [(_label(row["DS_CONTA"]), normalize(row)[0]) for _, row in depreciation_lines(operating_rows(year, basis))]
    except (DecimalException, KeyError, ValueError):
        return None
    if len(lines) < 2:
        return None
    if sum(value for _, value in lines) == accepted:
        return dfc_lines_depreciation
    chosen = [label for label, value in lines if value == accepted]
    if len(chosen) != 1:
        return None

    def read(period: Statements, scope: str) -> Decimal:
        values = [normalize(row)[0] for _, row in operating_rows(period, scope) if _label(row["DS_CONTA"]) == chosen[0]]
        if len(values) != 1 or values[0] < 0:
            raise ValueError("A conta de depreciação usada no exercício não aparece neste formulário.")
        return values[0]

    return read


def dfc_total_depreciation(period: Statements, basis: str) -> Decimal:
    """Total de depreciação e amortização da DFC, sem as linhas publicadas à parte."""
    rows = [
        row for statement, prefix in GROUPS.items() for row in period[statement][basis]
        if row["CD_CONTA"].startswith(prefix) and _total(_label(row["DS_CONTA"]))
    ]
    if len(rows) != 1 or normalize(rows[0])[0] < 0:
        raise ValueError("Total de depreciação e amortização indisponível na DFC.")
    return normalize(rows[0])[0]


def paid_dividends(period: Statements) -> Decimal:
    payouts: dict[str, list[CsvRow]] = {}
    nothing_paid = False
    for statement in GROUPS:
        rows = [row for row in period[statement]["ind"] if FINANCING_ACCOUNT.fullmatch(row["CD_CONTA"])]
        labels = [" ".join(plain_label(row["DS_CONTA"]).split()) for row in rows]
        matches = [
            row for row, label in zip(rows, labels)
            # A DFC individual só tem os pagamentos da própria controladora.
            if PAYOUT.search(label) and (BOTH_HOLDERS in label or not OTHER_HOLDERS.search(label))
        ]
        if matches:
            payouts[statement] = matches
        elif rows:
            total = [row for row in period[statement]["ind"] if row["CD_CONTA"] == "6.03"]
            direct = [normalize(row)[0] for row in rows if row["CD_CONTA"].count(".") == 2]
            suspect = any(
                normalize(row)[0] < 0 and any(word in label for word in HOLDERS) for row, label in zip(rows, labels)
            )
            nothing_paid = (
                len(total) == 1 and not suspect and abs(sum(direct) - normalize(total[0])[0]) <= ROUNDING
            )
    if not payouts and nothing_paid:
        # O grupo de financiamento fecha sem nenhuma linha de pagamento aos sócios.
        return Decimal(0)
    return _paid_dividends(payouts)


def debt_and_cash(period: Statements, basis: str, code: str, reviewed: bool) -> tuple[Decimal, Decimal]:
    assets, liabilities = (by_account(period[statement][basis]) for statement in BALANCES)
    for rows in (assets, liabilities):
        if any(len(entries) != 1 for entries in rows.values()):
            raise ValueError("Conta repetida no balanço trimestral.")
    balance = {
        "BPA": {account: entries[0] for account, entries in assets.items()},
        "BPP": {account: entries[0] for account, entries in liabilities.items()},
    }
    balance_capital("closing", balance, basis == "ind", issuer=code)
    others = sum((value for _, value, _ in other_debt("closing", code, balance["BPP"])), Decimal(0))
    borrowings = [normalize(balance["BPP"][account])[0] for account in ("2.01.04", "2.02.01")]
    if not any(borrowings) and reviewed:
        # As mesmas contas que a nota auditada da DFP confirmou.
        rows = [balance["BPP"].get(REVIEWED_DEBT_CODES[account]) for account in ("2.01.04", "2.02.01")]
        if any(row is None or row["DS_CONTA"].strip() not in REVIEWED_DEBT_LABELS for row in rows):
            raise ValueError("Contas de dívida revisadas na DFP ausentes no balanço trimestral.")
        borrowings = [normalize(row)[0] for row in rows if row is not None]
    if not any(borrowings) and code in DEBT_UNDER_REVIEW:
        raise ValueError(DEBT_UNDER_REVIEW[code])
    return sum(borrowings) + others, normalize(balance["BPA"]["1.01.01"])[0]


def net_debt(period: Statements, basis: str, code: str, reviewed: bool) -> Decimal:
    debt, cash = debt_and_cash(period, basis, code, reviewed)
    return debt - cash


def debt_reviewed(code: str, filing: dict | None) -> bool:
    """A nota auditada da DFP já confirmou quais contas são dívida.

    Sem `filing`, a companhia ainda não entregou a DFP da base nova e vale a última nota conferida.
    """
    return any(
        key[0] == code
        and (filing is None or (key[1] == filing["referenceDate"] and key[3] == str(filing["version"])))
        for key in AUDITED_DEBT_REVIEWS
    )


def attempt(read: Reader) -> tuple[Decimal | None, str]:
    try:
        return read(), ""
    except (DecimalException, KeyError):
        return None, "Valor contábil ou escala incompatível no balanço trimestral."
    except ValueError as error:
        return None, str(error)


def statement_basis(period: Statements, individual: bool) -> str:
    """Quem passou a consolidar depois da DFP usa o consolidado no período novo."""
    return "ind" if individual and not period["DRE"]["con"] else "con"


def exact(value: int | float) -> Decimal:
    return Decimal(str(value))


def trailing_company(
    company: dict, code: str, annual: Archive, previous: Archive | None, current: Archive | None, cutoff: str,
    reference: str | None = None,
) -> dict:
    """Contas de 12 meses de uma companhia. Sem ITR posterior, valem as do exercício.

    Com `reference`, vale o formulário dessa data. A DFP seguinte entra como `current`, com a DFP do
    ano-base em `previous`: o período já é o ano inteiro e não precisa de soma.
    """
    filing = company["filing"]
    fields = FIELDS if company["metric"] == "ROIC" else BANK_FIELDS
    gaps = {field: reason for field, reason in company["gaps"].items() if field in FIELDS}
    result = {
        "name": company["name"], "metric": company["metric"], "startDate": None, "filing": None,
        **{field: company[field] for field in FIELDS}, "parts": {}, "restated": False, "gaps": gaps,
        "capital": None, "capitalGap": None,
    }
    if filing is None:
        return result
    base_year = int(filing["referenceDate"][:4])
    result.update(
        startDate=f"{base_year}-01-01",
        filing={"form": "DFP", **{
            key: filing[key] for key in ("referenceDate", "receivedAt", "version", "filingUrl")
        }},
    )
    interim = current.latest(code, cutoff, reference) if current else None
    if current is None or interim is None or interim["DT_REFER"] <= filing["referenceDate"]:
        return result
    end = interim["DT_REFER"]
    prior_end = f"{base_year}{end[4:]}"
    full_year = end[5:] == "12-31"
    individual = filing.get("basis") == "individual"
    now = current.period(interim, NEWEST, end)
    if not any(now["DRE"].values()):
        return result

    priors = [current.period(interim, PRIOR, prior_end)]
    # O número da época combina com a DFP. A reapresentação pode excluir negócios que o ano ainda soma.
    original = previous.latest(code, filing["receivedAt"], prior_end) if previous else None
    if previous and original:
        priors.insert(0, previous.period(original, NEWEST, prior_end))
    dfp = annual.latest(code, cutoff, filing["referenceDate"])
    year = annual.period(dfp, NEWEST, filing["referenceDate"]) if dfp else None

    readers: dict[str, Callable[[Statements], Decimal]] = {}
    balances: dict[str, Reader] = {}
    capital: Callable[[Statements], Decimal]
    if company["metric"] == "ROIC":
        def account(code_: str, label: str) -> Callable[[Statements], Decimal]:
            return lambda period: single(period["DRE"][statement_basis(period, individual)], code_, (label,))

        readers = {
            "revenueBrl": account("3.01", "Receita de Venda de Bens e/ou Serviços"),
            "ebitBrl": account("3.05", "Resultado Antes do Resultado Financeiro e dos Tributos"),
            "netIncomeBrl": lambda period: _parent_income(
                {basis: by_account(rows) for basis, rows in period["DRE"].items()},
                statement_basis(period, individual) == "ind",
            ),
        }
        basis = statement_basis(now, individual)
        reviewed = debt_reviewed(code, filing)
        balances = {
            "equityBrl": lambda: _parent_equity(by_account(now["BPP"][basis]), basis == "ind"),
            "netDebtBrl": lambda: net_debt(now, basis, code, reviewed),
        }

        def capital(period: Statements) -> Decimal:
            scope = "con" if period["BPP"]["con"] else "ind"
            # Mesma base do ROIC anual, com a parcela dos não controladores.
            equity = single(period["BPP"][scope], "2.03", ("Patrimônio Líquido Consolidado", "Patrimônio Líquido"))
            return equity + net_debt(period, scope, code, reviewed)
    else:
        alone = False
        if year and not year["DRE"]["con"] and not now["DRE"]["con"]:
            published, _ = attempt(lambda: individual_income(year))
            alone = published is not None and published == company["netIncomeBrl"]
        readers = {"netIncomeBrl": individual_income if alone else bank_income}

        def capital(period: Statements) -> Decimal:
            if alone:
                return first_label(period["BPP"]["ind"], banks.EQUITY_LAYOUTS, ("Patrimônio Líquido",))
            return banks.parent_equity(by_account(period["BPP"]["con"]))[0]

        balances = {"equityBrl": lambda: capital(now)}
    readers["dividendsJcpBrl"] = paid_dividends

    parts: dict[str, tuple[Decimal, Decimal, Decimal]] = {}
    failures: dict[str, str] = {}

    def combine(field: str, base: int | float | Decimal | None, read: Callable[[Statements], Decimal]) -> None:
        latest, reason = attempt(lambda: read(now))
        if latest is None:
            failures[field] = reason
            return
        if full_year:
            if latest == 0 and field in ("revenueBrl", "ebitBrl", "netIncomeBrl"):
                failures[field] = EMPTY
            else:
                parts[field] = latest, latest, latest
            return
        if base is None:
            return
        for period in priors:
            before, reason = attempt(lambda: read(period))
            if before is not None:
                parts[field] = exact(base), latest, before
                return
        failures[field] = reason

    for field, read in readers.items():
        if full_year or company[field] is not None:
            combine(field, company[field], read)
    has_ebitda = company["ebitdaBrl"] is not None and company["ebitBrl"] is not None
    if "ebitBrl" in readers and (full_year or has_ebitda):
        depreciation = exact(company["ebitdaBrl"]) - exact(company["ebitBrl"]) if has_ebitda else None

        def basis_of(read: Callable[[Statements, str], Decimal]) -> Callable[[Statements], Decimal]:
            return lambda period: read(period, statement_basis(period, individual))

        def check_scope(total: Decimal) -> None:
            # O resto do ano negativo ou alto demais indica contas de escopos diferentes.
            if not 0 <= total - parts["depreciation"][2] <= total * (12 - int(prior_end[5:7])) / 6:
                del parts["depreciation"]
                failures["depreciation"] = "A depreciação dos trimestres e a do ano têm escopos diferentes."

        same_scope = None if year is None or depreciation is None else same_scope_depreciation(
            year, statement_basis(year, individual), depreciation,
        )
        combine("depreciation", depreciation, basis_of(same_scope or dfc_depreciation))
        if same_scope and depreciation is not None and "depreciation" in parts and not full_year:
            check_scope(depreciation)
        # Sem a leitura usual da DFC, vale uma conta que repita no ano a depreciação já aceita.
        for alternative in (dva_depreciation, dfc_total_depreciation):
            if "depreciation" in parts or year is None or depreciation is None:
                break
            published, _ = attempt(lambda: basis_of(alternative)(year))
            if published != depreciation:
                continue
            combine("depreciation", depreciation, basis_of(alternative))
            if "depreciation" in parts and not full_year:
                check_scope(depreciation)
        if "ebitBrl" in parts and "depreciation" in parts:
            parts["ebitdaBrl"] = tuple(  # type: ignore[assignment]
                left + right for left, right in zip(parts["ebitBrl"], parts["depreciation"])
            )
        else:
            failures["ebitdaBrl"] = failures.get("depreciation") or failures.get("ebitBrl", "EBITDA indisponível.")
        parts.pop("depreciation", None)

    values: dict[str, Decimal | None] = {}
    for field, (base, latest, before) in parts.items():
        total = base + latest - before
        if field == "dividendsJcpBrl" and total < 0:
            if -total > ROUNDING:
                failures[field] = "Os dividendos do ano e dos trimestres não são comparáveis."
                continue
            total = Decimal(0)
        values[field] = total
    # A base anual retida por inteiro, como na mudança de companhia da Bradsaúde, retém também o balanço.
    withheld = "shares" in company["gaps"] and len(set(company["gaps"].values())) == 1 and all(
        company[field] is None for field in fields
    )
    for field, read_balance in balances.items():
        if withheld:
            failures[field] = company["gaps"][field]
            continue
        values[field], reason = attempt(read_balance)
        if values[field] is None:
            failures[field] = reason
    # A DFP traz a abertura na coluna comparativa, como no ROIC e no ROE anuais.
    opening = interim if full_year else previous.latest(code, cutoff, prior_end) if previous else None
    if withheld:
        result["capitalGap"] = company["gaps"]["equityBrl"]
    elif previous is None or opening is None:
        result["capitalGap"] = "Balanço do mesmo trimestre do ano anterior indisponível."
    else:
        before = current.period(interim, PRIOR, prior_end) if full_year else previous.period(opening, NEWEST, prior_end)
        # Sem controladas não há consolidado. Vale passar a consolidar, mas não deixar de consolidar.
        same_scope = bool(now["BPP"]["con"]) or not before["BPP"]["con"]
        ends = [attempt(lambda: capital(period)) for period in (before, now)]
        reason = "" if same_scope else "Os dois balanços têm bases diferentes, consolidada e individual."
        reason = reason or next((why for value, why in ends if value is None), "")
        if reason:
            result["capitalGap"] = reason
        else:
            result["capital"] = {
                "openingDate": prior_end, "openingBrl": amount(ends[0][0]), "closingBrl": amount(ends[1][0]),
                "openingFilingUrl": opening["LINK_DOC"].replace("http://", "https://", 1),
            }
    new_gaps = {}
    for field in fields:
        value = values.get(field)
        result[field] = None if value is None else amount(value)
        if value is None:
            new_gaps[field] = failures.get(field) or gaps.get(field) or "Dado indisponível no balanço trimestral."
    restated = False
    if len(priors) == 2:
        for field in ("revenueBrl", "ebitBrl", "netIncomeBrl"):
            if field in readers:
                old, new = (attempt(lambda: readers[field](period))[0] for period in priors)
                restated |= old is not None and new is not None and abs(new - old) > abs(old) / 50
    end_day = date.fromisoformat(prior_end)
    start = date(end_day.year + end_day.month // 12, end_day.month % 12 + 1, 1)
    result.update(
        startDate=start.isoformat(), gaps=new_gaps, restated=restated,
        parts={
            field: dict(zip(("annual", "current", "prior"), map(amount, parts[field])))
            for field in RESULTS if not full_year and field in parts and result[field] is not None
        },
        filing={
            "form": "DFP" if full_year else "ITR", "referenceDate": end, "receivedAt": interim["DT_RECEB"],
            "version": int(interim["VERSAO"]), "filingUrl": interim["LINK_DOC"].replace("http://", "https://", 1),
        },
    )
    return result


def newest_company(
    company: dict, code: str, archives: dict[tuple[str, int], Archive], year: int, cutoff: str,
) -> dict:
    """Contas do formulário mais recente: a DFP do ano seguinte ao da base, o ITR ou a DFP da base.

    A DFP em branco, ou sem lucro e patrimônio legíveis, não substitui o ITR que já tem os dois.
    """
    annual, closing, end = archives["dfp", year], archives.get(("dfp", year + 1)), f"{year + 1}-12-31"
    if closing and closing.latest(code, cutoff, end):
        row = trailing_company(company, code, annual, annual, closing, cutoff, end)
        if row["filing"] and row["filing"]["referenceDate"] == end and None not in (row["netIncomeBrl"], row["equityBrl"]):
            return row
    return trailing_company(
        company, code, annual, archives.get(("itr", year)), archives.get(("itr", year + 1)), cutoff,
    )


def keep_newer(company: dict, published: dict | None, year: int, cutoff: str) -> dict:
    """Vale o balanço já publicado quando o desta coleta é mais antigo ou ainda não existe.

    Acontece quando a base avança de ano, para quem não entregou a DFP nova, e quando falta um arquivo da CVM.
    """
    old = published and published["metric"] == company["metric"] and published["filing"]
    if not old or old["referenceDate"] < f"{year - 1}-12-31" or old["receivedAt"] > cutoff:
        return company
    filing = company["filing"]
    return published if filing is None or filing["referenceDate"] < old["referenceDate"] else company


def create_trailing_accounts(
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
    for key in (("dfp", year), ("itr", year), ("itr", year + 1), ("dfp", year + 1)):
        path = archives.get(key)
        if path is None:
            continue
        with read_archive(path) as (archive, checksum, collected):
            read[key] = Archive(archive, *key, set(codes.values()), (*FLOWS, *BALANCES))
            sources.append({
                "kind": key[0], "year": key[1], "url": f"{DATASET}/{key[0].upper()}/DADOS/{path.name}",
                "sha256": checksum, "retrievedAt": collected.isoformat(timespec="seconds"),
            })
    if ("dfp", year) not in read:
        raise ValueError("DFP do ano-base indisponível para as contas de 12 meses.")
    companies = [
        newest_company(company, codes[company["name"]], read, year, cutoff.isoformat()) for company in base["companies"]
    ]
    if published and published["manifest"]["asOf"] == manifest["asOf"]:
        last = {company["name"]: company for company in published["companies"]}
        companies = [
            keep_newer(company, last.get(company["name"]), year, cutoff.isoformat()) for company in companies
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
