"""Reúne as bases contábeis por companhia usadas nos múltiplos de preço."""

import re
from collections import defaultdict
from datetime import UTC, datetime
from decimal import Decimal, DecimalException
from pathlib import Path
from zipfile import ZipFile

from .archives import csv_rows, read_archive
from .bank_roe import same_filing
from .comparison_identity import selected_companies
from .dfp import ORIGIN, SOURCE, CsvRow, amount, normalize
from .sector_comparison import METHODOLOGY as ROE_METHOD
from .sector_dividends import FINANCING_ACCOUNT, STATEMENTS, plain_label
from .sector_roic import METHODOLOGY as ROIC_METHOD
from .sector_roic import NEWEST, closing_net_debt, matching_dfp_filings

METHOD = "multiples-base-dfp.v1"
INCOME = {
    "3.11": ("Lucro/Prejuízo Consolidado do Período", "Lucro/Prejuízo do Período"),
    "3.11.01": ("Atribuído a Sócios da Empresa Controladora",),
    "3.11.02": ("Atribuído a Sócios Não Controladores",),
}
EQUITY = {
    "2.03": ("Patrimônio Líquido Consolidado", "Patrimônio Líquido"),
    "2.03.09": ("Participação dos Acionistas Não Controladores",),
}
EPS_PREFIX = "3.99"
BASIC_EPS_PREFIX = "3.99.01."
# A CVM não informa a escala da quantidade de ações. O lucro por ação da mesma DFP a confirma:
# unidade e milhar diferem mil vezes, então três vezes de folga cobre a média ponderada do ano.
SHARE_SCALES = (1, 1000)
SCALE_TOLERANCE = Decimal(3)
# Abaixo disso, o próprio lucro por ação costuma estar em outra escala.
MINIMUM_SHARES = 10_000_000
# Sobra de arredondamento de uma conta em milhares de reais.
ROUNDING = 2000
PAYOUT = re.compile(
    r"dividendo|remuneracao (?:paga )?aos acionistas|\bjs?cp\b|\bjuros (?:s/|sobre|de)? ?(?:o )?capital|pagamentos? de proventos|distribuicao de lucro"
)
OTHER_HOLDERS = re.compile(r"nao controlador|minoritari|^imposto")
SHARE_FIELDS = {
    "common": ("QT_ACAO_ORDIN_CAP_INTEGR", "QT_ACAO_ORDIN_TESOURO"),
    "preferred": ("QT_ACAO_PREF_CAP_INTEGR", "QT_ACAO_PREF_TESOURO"),
    "total": ("QT_ACAO_TOTAL_CAP_INTEGR", "QT_ACAO_TOTAL_TESOURO"),
}
VALUES = (
    "revenueBrl", "ebitBrl", "ebitdaBrl", "netIncomeBrl", "equityBrl", "netDebtBrl", "dividendsJcpBrl",
)
# Emissor → base → conta.
Accounts = dict[str, dict[str, dict[str, list[CsvRow]]]]


def _read_accounts(archive: ZipFile, year: int, filings: dict[str, CsvRow]) -> Accounts:
    reference = f"{year}-12-31"
    accounts: Accounts = defaultdict(lambda: {"con": defaultdict(list), "ind": defaultdict(list)})
    members = set(archive.namelist())
    for basis in ("con", "ind"):
        for statement in ("DRE", "BPP"):
            member = f"dfp_cia_aberta_{statement}_{basis}_{year}.csv"
            if member not in members:
                continue
            for row in csv_rows(archive, member):
                code, account = row["CD_CVM"], row["CD_CONTA"]
                if (
                    code not in filings
                    or not (account in INCOME or account in EQUITY or account.startswith(EPS_PREFIX))
                    or not same_filing(row, filings[code])
                    or row["ORDEM_EXERC"] != NEWEST or row["DT_FIM_EXERC"] != reference
                    or (statement == "DRE" and row["DT_INI_EXERC"] != f"{year}-01-01")
                ):
                    continue
                if row not in accounts[code][basis][account]:
                    accounts[code][basis][account].append(row)
    return accounts


def _balance(rows: dict[str, list[CsvRow]], code: str, labels: dict[str, tuple[str, ...]]) -> Decimal | None:
    entries = rows.get(code, [])
    if len(entries) != 1 or entries[0]["DS_CONTA"].strip().casefold() not in [
        label.casefold() for label in labels[code]
    ]:
        return None
    value, _ = normalize(entries[0])
    return value


def _parent_income(rows: dict[str, dict[str, list[CsvRow]]], individual: bool) -> Decimal:
    own = _balance(rows["ind"], "3.11", INCOME)
    total = own if individual else _balance(rows["con"], "3.11", INCOME)
    if total is None:
        raise ValueError("Lucro do exercício ausente na DRE.")
    if individual:
        return total
    parent, minority = (_balance(rows["con"], code, INCOME) for code in ("3.11.01", "3.11.02"))
    if parent is not None and minority is not None and abs(parent + minority - total) <= 2000:
        return parent
    # Pela equivalência patrimonial, o lucro individual da controladora é o atribuído aos seus sócios.
    if own is not None and parent in (None, 0, own):
        return own
    if own is not None and minority is not None and abs(total - minority - own) <= 2000:
        return own
    raise ValueError("O lucro dos controladores não fecha com o lucro consolidado da DRE.")


def _parent_equity(rows: dict[str, list[CsvRow]], individual: bool) -> Decimal:
    total = _balance(rows, "2.03", EQUITY)
    minority = Decimal(0) if individual else _balance(rows, "2.03.09", EQUITY)
    if total is None or minority is None:
        raise ValueError("Patrimônio dos controladores ausente no balanço.")
    return total - minority


def _earnings_per_share(rows: dict[str, dict[str, list[CsvRow]]], individual: bool) -> list[Decimal]:
    for basis in ("ind",) if individual else ("con", "ind"):
        published = {
            code: Decimal(row["VL_CONTA"])
            for code, entries in rows[basis].items() if code.startswith(EPS_PREFIX)
            for row in entries if Decimal(row["VL_CONTA"])
        }
        basic = [value for code, value in published.items() if code.startswith(BASIC_EPS_PREFIX)]
        if published:
            return basic or list(published.values())
    return []


def _shares(composition: list[CsvRow], earnings: list[Decimal], income: Decimal | None) -> dict:
    if len(composition) != 1:
        raise ValueError("Composição do capital ausente ou repetida na DFP.")
    counts = {}
    for kind, (issued_field, treasury_field) in SHARE_FIELDS.items():
        issued, treasury = int(composition[0][issued_field]), int(composition[0][treasury_field])
        if not 0 <= treasury <= issued:
            raise ValueError("Ações em tesouraria incompatíveis com o capital na DFP.")
        counts[kind] = issued - treasury
    if counts["total"] <= 0 or counts["common"] + counts["preferred"] != counts["total"]:
        raise ValueError("As classes de ações não somam o total na DFP.")
    if not income or not earnings:
        raise ValueError("Sem lucro por ação na DFP para confirmar a escala da quantidade de ações.")
    scales = [
        scale for scale in SHARE_SCALES
        if all(
            1 / SCALE_TOLERANCE < income / value / counts["total"] / scale < SCALE_TOLERANCE
            for value in earnings
        )
    ]
    if len(scales) != 1 or counts["total"] * scales[0] < MINIMUM_SHARES:
        raise ValueError("O lucro por ação da DFP não confirma a quantidade de ações.")
    return {
        "common": counts["common"] * scales[0],
        "preferred": counts["preferred"] * scales[0],
        "reportedScale": scales[0],
    }


def _read_payouts(archive: ZipFile, year: int, filings: dict[str, CsvRow]) -> dict[str, dict[str, list[CsvRow]]]:
    """Saídas de financiamento da DFC individual que citam dividendos, JCP ou proventos."""
    payouts: dict[str, dict[str, list[CsvRow]]] = defaultdict(lambda: defaultdict(list))
    members = set(archive.namelist())
    for statement in STATEMENTS:
        member = f"dfp_cia_aberta_{statement}_ind_{year}.csv"
        if member not in members:
            continue
        for row in csv_rows(archive, member):
            code = row["CD_CVM"]
            if (
                code not in filings or not FINANCING_ACCOUNT.fullmatch(row["CD_CONTA"])
                or not same_filing(row, filings[code]) or row["ORDEM_EXERC"] != NEWEST
                or (row["DT_INI_EXERC"], row["DT_FIM_EXERC"]) != (f"{year}-01-01", f"{year}-12-31")
            ):
                continue
            label = " ".join(plain_label(row["DS_CONTA"]).split())
            if PAYOUT.search(label) and not OTHER_HOLDERS.search(label) and row not in payouts[code][statement]:
                payouts[code][statement].append(row)
    return payouts


def _paid_dividends(statements: dict[str, list[CsvRow]]) -> Decimal:
    totals = set()
    for rows in statements.values():
        codes = [row["CD_CONTA"] for row in rows]
        if len(set(codes)) != len(codes):
            raise ValueError("Contas de dividendos ou JCP conflitantes na DFC individual.")
        total = Decimal(0)
        for row in rows:
            # O detalhe já está no total da conta acima dele.
            if any(row["CD_CONTA"].startswith(code + ".") for code in codes):
                continue
            value, _ = normalize(row)
            received = "recebid" in plain_label(row["DS_CONTA"])
            if value and received and "pag" in plain_label(row["DS_CONTA"]):
                raise ValueError("A DFC individual soma dividendos pagos e recebidos na mesma conta.")
            if received:
                continue
            if value > ROUNDING:
                raise ValueError("Conta de dividendos ou JCP sem sinal de saída na DFC individual.")
            total -= min(value, Decimal(0))
        totals.add(total)
    if not totals:
        raise ValueError("Pagamento de dividendos ou JCP indisponível na DFC individual.")
    if len(totals) != 1:
        raise ValueError("Os métodos da DFC individual divergem no total de dividendos ou JCP.")
    return totals.pop()


def _company(
    company: dict, metric: str, observation: dict, leverage: dict | None, margins: dict | None,
    rows: dict[str, dict[str, list[CsvRow]]], composition: list[CsvRow], payouts: dict[str, list[CsvRow]],
) -> dict:
    filing = observation.get("filing")
    rate = observation["roic" if metric == "ROIC" else "roe"]
    fields = VALUES if metric == "ROIC" else ("netIncomeBrl", "equityBrl", "dividendsJcpBrl")
    values: dict[str, int | float | None] = dict.fromkeys(VALUES)
    gaps: dict[str, str] = {}
    result: dict = {
        "name": company["name"], "metric": metric, "sector": company["sector"], "filing": filing,
        "returnRate": rate, **values, "shares": None, "gaps": gaps,
    }
    context = company.get("comparisonContext")
    if context is not None and observation["year"] <= context["throughYear"]:
        missing = context["note"]
        result["returnRate"] = None
    elif filing is None:
        missing = observation.get("reason") or "DFP anual indisponível."
    else:
        missing = None
    if missing is not None:
        gaps.update(dict.fromkeys(("returnRate", *fields, "shares"), missing))
        return result
    if rate is None:
        gaps["returnRate"] = observation.get("reason") or "Rentabilidade indisponível no exercício."
    individual = filing.get("basis") == "individual"
    inputs = observation.get("inputs")

    def fill(field: str, read) -> None:
        try:
            result[field] = read()
        except (DecimalException, KeyError):
            gaps[field] = "Valor contábil ou escala incompatível na DFP."
        except ValueError as error:
            gaps[field] = str(error)

    if metric == "ROE":
        # Mesmas contas já conciliadas no ROE.
        dividends = company.get("dividends") or {}
        for field, value, reason in (
            ("netIncomeBrl", inputs and inputs["netIncomeBrl"], observation.get("reason")),
            ("equityBrl", inputs and inputs["closingEquityBrl"], observation.get("reason")),
            ("dividendsJcpBrl", dividends.get("paidBrl"), dividends.get("reason")),
        ):
            result[field] = value
            if value is None:
                gaps[field] = reason or "Valor indisponível na DFP."
    else:
        assert leverage is not None and margins is not None
        debt = closing_net_debt(inputs, filing["referenceDate"]) if inputs else None
        for field, value, reason in (
            ("revenueBrl", (margins["inputs"] or {}).get("revenueBrl"), margins["reason"]),
            ("ebitBrl", (inputs or {}).get("ebitBrl"), observation.get("reason")),
            ("ebitdaBrl", (leverage["inputs"] or {}).get("ebitdaBrl"), leverage["reason"]),
            ("netDebtBrl", None if debt is None else amount(debt), observation.get("reason")),
        ):
            result[field] = value
            if value is None:
                gaps[field] = reason or "Valor indisponível na DFP."
        fill("netIncomeBrl", lambda: amount(_parent_income(rows, individual)))
        fill("equityBrl", lambda: amount(_parent_equity(rows["ind" if individual else "con"], individual)))
        fill("dividendsJcpBrl", lambda: amount(_paid_dividends(payouts)))
    income = result["netIncomeBrl"]
    fill("shares", lambda: _shares(
        composition, _earnings_per_share(rows, individual), None if income is None else Decimal(str(income)),
    ))
    return result


def create_sector_multiples(
    selection: dict, directory: dict, roe: dict, roic: dict, leverage: dict, margins: dict, raw_dir: Path,
) -> dict:
    cutoff, names = selected_companies(selection, directory)
    code_by_name = {name: f"{code:06}" for code, name in names.items()}
    year = max(roic["manifest"]["years"])
    for snapshot, method in ((roe, ROE_METHOD), (roic, ROIC_METHOD)):
        manifest = snapshot["manifest"]
        if (
            manifest["asOf"] != cutoff.isoformat() or manifest["methodologyVersion"] != method
            or max(manifest["years"]) != year
        ):
            raise ValueError("Os comparativos de ROE e ROIC não correspondem à seleção anual.")
    annual = []
    for snapshot in (leverage, margins):
        if (snapshot["manifest"]["asOf"], snapshot["manifest"]["year"]) != (cutoff.isoformat(), year):
            raise ValueError("Os lotes de dívida e margens não correspondem ao exercício do ROIC.")
        annual.append({company["name"]: company for company in snapshot["companies"]})
    debts, margin_rows = annual
    companies: dict[str, tuple[str, dict, dict]] = {}
    for metric, snapshot in (("ROE", roe), ("ROIC", roic)):
        for company in snapshot["companies"]:
            code = code_by_name.get(company["name"])
            current = [entry for entry in company["observations"] if entry["year"] == year]
            if code is None or code in companies or len(current) != 1:
                raise ValueError("Companhia ou exercício inválido nos comparativos.")
            companies[code] = (metric, company, current[0])

    path = raw_dir / f"dfp_cia_aberta_{year}.zip"
    with read_archive(path) as (archive, checksum, collected):
        if [
            entry["sha256"] for entry in roic["manifest"]["archives"]
            if (entry["kind"], entry["year"]) == ("dfp", year)
        ] != [checksum]:
            raise ValueError("O ZIP de DFP do exercício difere do usado no ROIC.")
        observations = {code: observation for code, (_, _, observation) in companies.items()}
        filings = matching_dfp_filings(archive, year, observations)
        accounts = _read_accounts(archive, year, filings)
        composition: dict[tuple[str, str], list[CsvRow]] = defaultdict(list)
        for row in csv_rows(archive, f"dfp_cia_aberta_composicao_capital_{year}.csv"):
            if row["DT_REFER"] == f"{year}-12-31":
                composition[row["CNPJ_CIA"], row["VERSAO"]].append(row)
        payouts = _read_payouts(archive, year, filings)

    return {
        "manifest": {
            "schemaVersion": "1.0.0",
            "methodologyVersion": METHOD,
            "asOf": cutoff.isoformat(),
            "year": year,
            "generatedAt": datetime.now(UTC).isoformat(timespec="seconds"),
            "source": SOURCE,
            "archive": {
                "kind": "dfp", "year": year, "url": ORIGIN + path.name,
                "sha256": checksum, "retrievedAt": collected.isoformat(timespec="seconds"),
            },
        },
        "companies": [
            _company(
                company, metric, observation, debts.get(company["name"]), margin_rows.get(company["name"]),
                accounts.get(code, {"con": {}, "ind": {}}),
                composition.get((filings[code]["CNPJ_CIA"], filings[code]["VERSAO"]), []) if code in filings else [],
                payouts.get(code, {}),
            )
            for code, (metric, company, observation) in companies.items()
        ],
    }
