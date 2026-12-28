"""Dívida líquida sobre EBITDA estimado no exercício mais recente do ROIC."""

import re
import unicodedata
from collections import defaultdict
from datetime import UTC, datetime
from decimal import Decimal, DecimalException
from pathlib import Path
from zipfile import ZipFile

from .archives import csv_rows, read_archive
from .bank_roe import same_filing
from .comparison_identity import selected_companies
from .dfp import ORIGIN, SOURCE, CsvRow, amount, normalize
from .sector_leverage_notes import review_cyrela_depreciation
from .sector_roic import METHODOLOGY as ROIC_METHOD, NEWEST, closing_net_debt, matching_dfp_filings

METHOD = "net-debt-ebitda-dfp.v2"
GROUPS = {"DFC_MI": "6.01.01.", "DFC_MD": "6.01."}
DEPRECIATION = {"depreciacao", "depreciacoes", "deprecicao"}
AMORTIZATION = {"amortizacao", "amortizacoes", "amotizacao"}
DEPLETION = {"exaustao", "exaustoes", "deplecao", "deplecoes"}
ASSETS = ("direito de uso", "direitos de uso", "imobilizado", "intang", "mais valia", "arrendamento", "concessao")
DVA_CODE = "7.04.01"
DVA_OTHER_CODE = "7.04.02"
DVA_OTHER_DETAIL = re.compile(r"7\.04\.02\.\d{2}")
# A DVA pode ficar um pouco abaixo da DFC por causa dos créditos de PIS e Cofins sobre a depreciação.
DVA_TOLERANCE = Decimal("0.01")
DEPRECIATION_WORD = re.compile(r"\b(?:deprec|amortiz|amotiz|exaus|deple)")
# Citam amortização, mas são juros, perdas, receita antecipada ou despesa de venda.
OTHER_AMORTIZATION = re.compile(
    r"\b(?:baixa|juros|custos? (?:de |da )?(?:transac|captac)|captac|emprestimo|debenture|divida|encargo|premio|"
    r"desagio|impairment|recuperave|credito|reversao|provisao|contratos com clientes|comercializacao|"
    r"despesas? antecipada|atualizacao monetaria)"
)
INVESTMENTS_CODE = "1.01.02"
INVESTMENTS_LABEL = "aplicacoes financeiras"
DVA_LABEL = "depreciacao, amortizacao e exaustao"
DVA_IMPAIRMENT_CODE = "7.02.03"
DVA_IMPAIRMENT_LABEL = "perda/recuperacao de valores ativos"
MIXED_DEPRECIATION_LABEL = "depreciacao, amortizacao e impairment"
WORKING_CAPITAL_IMPAIRMENT = "perda por impairment nas contas a receber, nos estoques e nas demais contas a receber"
RIGHT_OF_USE = re.compile(r"(?:depreciacao|amortizacao) (?:(?:de|do) )?direitos? de uso")
DFCRow = tuple[str, CsvRow]


def _label(text: str) -> str:
    ascii_text = unicodedata.normalize("NFKD", text.casefold()).encode("ascii", "ignore").decode()
    label = " ".join(ascii_text.split())
    label = re.sub(r"^despesas? (?:com|de) ", "", label)
    return re.sub(r"\s*\(nota \d+(?: e \d+)*\)$", "", label)


def _total(label: str) -> bool:
    if label in (
        "depreciacao de bens do ativo imobilizado e intangivel",
        "depreciacao e amortizacao de bens ativo imobilizado e intangivel",
    ):
        return True
    words = set(re.findall(r"[a-z]+", label)) - {"e"}
    return (
        len(words) in (2, 3)
        and len(words & DEPRECIATION) == 1
        and len(words & AMORTIZATION) == 1
        and words <= DEPRECIATION | AMORTIZATION | DEPLETION
    )


def _component(label: str) -> bool:
    text = label.strip()
    if text.startswith(("credito", "reversao")):
        return False
    return (
        bool(re.search(r"\b(deprecia\w*|exaust\w*|deplec\w*)\b", text))
        or text in AMORTIZATION
        or (text.startswith("amortiza") and any(word in text for word in ASSETS))
    )


def _split_depreciation(rows: list[DFCRow]) -> list[DFCRow]:
    components = [
        (statement, row) for statement, row in rows
        if _label(row["DS_CONTA"]) in DEPRECIATION | AMORTIZATION
    ]
    if len(components) != 2:
        raise ValueError("Total de depreciação e amortização indisponível na DFC.")
    first, second = components
    labels = {_label(row["DS_CONTA"]) for _, row in components}
    codes = [row["CD_CONTA"] for _, row in components]
    if (
        len(labels & DEPRECIATION) != 1 or len(labels & AMORTIZATION) != 1
        or first[0] != second[0] or codes[0] == codes[1]
        or codes[0].rsplit(".", 1)[0] != codes[1].rsplit(".", 1)[0]
    ):
        raise ValueError("Contas separadas de depreciação e amortização sem conciliação na DFC.")
    return sorted(components, key=lambda entry: entry[1]["CD_CONTA"])


def _dva_row(rows: tuple[CsvRow, ...], code: str, label: str) -> CsvRow | None:
    matches = [row for row in rows if row["CD_CONTA"] == code]
    if len(matches) == 1 and _label(matches[0]["DS_CONTA"]) == label:
        return matches[0]
    return None


def dva_evidence(row: CsvRow) -> bool:
    code = row["CD_CONTA"]
    return code in (DVA_CODE, DVA_IMPAIRMENT_CODE, DVA_OTHER_CODE) or DVA_OTHER_DETAIL.fullmatch(code) is not None


def _account(statement: str, row: CsvRow) -> dict:
    return {
        "statement": statement,
        "code": row["CD_CONTA"],
        "label": row["DS_CONTA"].strip(),
        "referenceDate": row["DT_FIM_EXERC"],
    }


def _corroborated_total(total: DFCRow, separate: DFCRow, dva_rows: tuple[CsvRow, ...]) -> dict | None:
    statement, total_row = total
    separate_statement, separate_row = separate
    total_words = set(re.findall(r"[a-z]+", _label(total_row["DS_CONTA"])))
    if (
        not total_words <= DEPRECIATION | AMORTIZATION | {"e"}
        or statement != separate_statement
        or total_row["CD_CONTA"].rsplit(".", 1)[0] != separate_row["CD_CONTA"].rsplit(".", 1)[0]
        or not RIGHT_OF_USE.fullmatch(_label(separate_row["DS_CONTA"]))
        or normalize(separate_row)[0] <= 0
    ):
        return None
    dva = _dva_row(dva_rows, DVA_CODE, DVA_LABEL)
    if dva is None:
        return None
    value, _ = normalize(dva)
    if value > 0 or value != -normalize(total_row)[0]:
        return None
    return {**_account("DVA", dva), "amountBrl": amount(value)}


def depreciation_lines(rows: list[DFCRow]) -> list[DFCRow]:
    """Linhas de depreciação, amortização e exaustão da DFC com valor, inclusive as de direito de uso.

    Linhas negativas são estornos e ficam fora.
    """
    lines = []
    for statement, row in rows:
        label = _label(row["DS_CONTA"])
        if DEPRECIATION_WORD.search(label) and not OTHER_AMORTIZATION.search(label) and normalize(row)[0] > 0:
            lines.append((statement, row))
    codes = [row["CD_CONTA"] for _, row in lines]
    if (
        not lines or len({statement for statement, _ in lines}) != 1 or len(set(codes)) != len(codes)
        or len({code.rsplit(".", 1)[0] for code in codes}) != 1
    ):
        raise ValueError("Linhas de depreciação e amortização sem leitura inequívoca na DFC.")
    return sorted(lines, key=lambda entry: entry[1]["CD_CONTA"])


def dva_depreciation_accounts(dva_rows: tuple[CsvRow, ...]) -> list[list[dict]]:
    """A depreciação da DVA, sozinha e com a parcela publicada em outras retenções."""
    main = _dva_row(dva_rows, DVA_CODE, DVA_LABEL)
    if main is None:
        return []
    accounts = [{**_account("DVA", main), "amountBrl": amount(normalize(main)[0])}]
    details = [row for row in dva_rows if DVA_OTHER_DETAIL.fullmatch(row["CD_CONTA"])]
    others = [row for row in dva_rows if row["CD_CONTA"] == DVA_OTHER_CODE]
    related = [
        row for row in details
        if DEPRECIATION_WORD.search(_label(row["DS_CONTA"])) and not OTHER_AMORTIZATION.search(_label(row["DS_CONTA"]))
    ]
    if len(others) != 1 or not related or len({row["CD_CONTA"] for row in details}) != len(details):
        return [accounts]
    # O valor pode vir só no total do grupo, como na C&A. O que não é amortização sai da conta.
    value = normalize(others[0])[0] - sum(normalize(row)[0] for row in details if row not in related)
    return [accounts, [*accounts, {**_account("DVA", others[0]), "amountBrl": amount(value)}]]


def confirmed_lines(rows: list[DFCRow], dva_rows: tuple[CsvRow, ...]) -> tuple[Decimal, dict] | None:
    """Soma as linhas separadas da DFC quando o total bate com a DVA do mesmo formulário."""
    try:
        lines = depreciation_lines(rows)
    except ValueError:
        return None
    values = [normalize(row)[0] for _, row in lines]
    total = sum(values, Decimal(0))
    for accounts in dva_depreciation_accounts(dva_rows):
        published = -sum(Decimal(str(account["amountBrl"])) for account in accounts)
        if len(lines) == 1:
            if total == published and len(accounts) == 1:
                return total, {"depreciationAccount": _account(*lines[0]), "depreciationDvaAccount": accounts[0]}
            continue
        gap = abs(total - published)
        # A diferença também precisa ser menor que a menor linha, para nenhuma sobrar nem faltar.
        if published > 0 and gap <= published * DVA_TOLERANCE and gap < min(values):
            return total, {
                "depreciationAccounts": [
                    {**_account(statement, row), "amountBrl": amount(value)}
                    for (statement, row), value in zip(lines, values)
                ],
                "depreciationDvaAccounts": accounts,
            }
    return None


def _split_impairment(rows: list[DFCRow], dva_rows: tuple[CsvRow, ...]) -> tuple[Decimal, dict] | None:
    combined = [entry for entry in rows if _label(entry[1]["DS_CONTA"]) == MIXED_DEPRECIATION_LABEL]
    if len(combined) != 1:
        return None
    statement, mixed = combined[0]
    for entry in rows:
        other_statement, row = entry
        if entry == combined[0]:
            continue
        if other_statement == statement and row["CD_CONTA"] == mixed["CD_CONTA"]:
            return None
        label = _label(row["DS_CONTA"])
        if (
            label != WORKING_CAPITAL_IMPAIRMENT
            and re.search(r"\b(?:deprec|amortiz|amotiz|exaus|deple|impair)", label)
            and normalize(row)[0] != 0
        ):
            return None

    dva = _dva_row(dva_rows, DVA_CODE, DVA_LABEL)
    impairment = _dva_row(dva_rows, DVA_IMPAIRMENT_CODE, DVA_IMPAIRMENT_LABEL)
    if dva is None or impairment is None:
        return None
    depreciation, _ = normalize(dva)
    loss, _ = normalize(impairment)
    combined_value, _ = normalize(mixed)
    if depreciation >= 0 or loss >= 0 or combined_value != -(depreciation + loss):
        return None
    return -depreciation, {
        "depreciationAccount": _account(statement, mixed),
        "depreciationDvaAccount": {**_account("DVA", dva), "amountBrl": amount(depreciation)},
        "depreciationImpairmentReconciliation": {
            "combinedDfcAmountBrl": amount(combined_value),
            "impairmentDvaAccount": {**_account("DVA", impairment), "amountBrl": amount(loss)},
        },
    }


def _depreciation(rows: list[DFCRow], dva_rows: tuple[CsvRow, ...] = ()) -> tuple[Decimal, dict]:
    totals = [(statement, row) for statement, row in rows if _total(_label(row["DS_CONTA"]))]
    confirmed = confirmed_lines(rows, dva_rows)
    if confirmed is not None and (not totals or "depreciationAccounts" in confirmed[1]):
        return confirmed
    if len(totals) > 1:
        raise ValueError("Mais de uma conta de depreciação e amortização na DFC.")

    if not totals:
        reconciled = _split_impairment(rows, dva_rows)
        if reconciled is not None:
            return reconciled

    selected = totals or _split_depreciation(rows)
    statement = selected[0][0]
    codes = {row["CD_CONTA"] for _, row in selected}
    outside = []
    for entry in rows:
        other_statement, row = entry
        if entry in selected:
            continue
        if other_statement == statement and row["CD_CONTA"] in codes:
            raise ValueError("Conta de depreciação e amortização duplicada na DFC.")
        if other_statement == statement and any(row["CD_CONTA"].startswith(code + ".") for code in codes):
            continue
        outside.append(entry)
    corroboration = None
    if any(_component(_label(row["DS_CONTA"])) and normalize(row)[0] != 0 for _, row in outside):
        separate = [
            entry for entry in outside
            if re.search(r"\b(?:deprec|amortiz|amotiz|exaus|deple)", _label(entry[1]["DS_CONTA"]))
            and normalize(entry[1])[0] != 0
        ]
        if totals and len(separate) == 1:
            corroboration = _corroborated_total(totals[0], separate[0], dva_rows)
        if corroboration is None:
            raise ValueError("A DFC apresenta componentes de depreciação e amortização em contas separadas.")

    accounts = []
    depreciation = Decimal(0)
    for statement, row in selected:
        value, _ = normalize(row)
        if value < 0:
            raise ValueError("Saldo de depreciação e amortização negativo na DFC.")
        account = _account(statement, row)
        if len(selected) == 1:
            evidence = {"depreciationAccount": account}
            if corroboration is not None:
                evidence["depreciationDvaAccount"] = corroboration
            return value, evidence
        accounts.append({**account, "amountBrl": amount(value)})
        depreciation += value
    if depreciation >= 2**53:
        raise ValueError("Total de depreciação e amortização fora da faixa suportada.")
    return depreciation, {"depreciationAccounts": accounts}


def _read_depreciation_rows(
    archive: ZipFile, year: int, observations: dict[str, dict],
) -> tuple[dict[str, list[DFCRow]], dict[str, list[CsvRow]]]:
    reference = f"{year}-12-31"
    filings = matching_dfp_filings(archive, year, observations)
    rows: dict[str, list[DFCRow]] = defaultdict(list)
    dva_rows: dict[str, list[CsvRow]] = defaultdict(list)
    for basis in ("con", "ind"):
        for statement in (*GROUPS, "DVA"):
            member = f"dfp_cia_aberta_{statement}_{basis}_{year}.csv"
            if member not in archive.namelist():
                continue
            for row in csv_rows(archive, member):
                code = row["CD_CVM"]
                if code not in filings or not same_filing(row, filings[code]):
                    continue
                filing = observations[code]["filing"]
                expected_basis = "ind" if filing.get("basis") == "individual" else "con"
                if (
                    basis != expected_basis or row["ORDEM_EXERC"] != NEWEST
                    or row["DT_INI_EXERC"] != f"{year}-01-01" or row["DT_FIM_EXERC"] != reference
                ):
                    continue
                if statement == "DVA":
                    if dva_evidence(row) and row not in dva_rows[code]:
                        dva_rows[code].append(row)
                elif row["CD_CONTA"].startswith(GROUPS[statement]):
                    entry = statement, row
                    if entry not in rows[code]:
                        rows[code].append(entry)
    return rows, dva_rows


def _read_investments(
    archive: ZipFile, year: int, observations: dict[str, dict],
) -> dict[str, dict]:
    """Aplicações financeiras de curto prazo no fechamento, só para exibição ao lado da dívida."""
    reference = f"{year}-12-31"
    filings = matching_dfp_filings(archive, year, observations)
    rows: dict[str, list[CsvRow]] = defaultdict(list)
    for basis in ("con", "ind"):
        member = f"dfp_cia_aberta_BPA_{basis}_{year}.csv"
        if member not in archive.namelist():
            continue
        for row in csv_rows(archive, member):
            code = row["CD_CVM"]
            if row["CD_CONTA"] != INVESTMENTS_CODE or code not in filings or not same_filing(row, filings[code]):
                continue
            expected_basis = "ind" if observations[code]["filing"].get("basis") == "individual" else "con"
            if (
                basis == expected_basis and row["ORDEM_EXERC"] == NEWEST
                and row["DT_FIM_EXERC"] == reference and row not in rows[code]
            ):
                rows[code].append(row)
    investments = {}
    for code, matches in rows.items():
        if len(matches) != 1 or _label(matches[0]["DS_CONTA"]) != INVESTMENTS_LABEL:
            continue
        try:
            value, _ = normalize(matches[0])
        except (DecimalException, ValueError):
            continue
        if 0 <= value < 2**53:
            investments[code] = {
                "statement": "BPA", "code": INVESTMENTS_CODE, "label": matches[0]["DS_CONTA"],
                "referenceDate": reference, "amountBrl": amount(value),
            }
    return investments


def _leverage(
    name: str, observation: dict, rows: list[DFCRow], dva_rows: tuple[CsvRow, ...] = (),
    *, issuer: str = "", investments: dict | None = None,
) -> dict:
    filing = observation.get("filing")
    result = {"name": name, "value": None, "reason": None, "filing": filing, "inputs": None}
    inputs = observation.get("inputs")
    if inputs is None or filing is None:
        return {**result, "reason": observation.get("reason") or "Contas do ROIC indisponíveis."}
    net_debt = closing_net_debt(inputs, filing["referenceDate"])
    if net_debt is None:
        return {**result, "reason": "Dívida líquida indisponível no balanço de fechamento."}
    try:
        # A nota auditada vale mais que a soma das linhas.
        reviewed = review_cyrela_depreciation(issuer, filing, rows)
        depreciation, evidence = reviewed or _depreciation(rows, dva_rows)
        ebit = Decimal(str(inputs["ebitBrl"]))
        ebitda = ebit + depreciation
        if not ebitda.is_finite() or abs(ebitda) >= 2**53:
            raise ValueError("EBITDA estimado inválido.")
    except (DecimalException, ValueError) as error:
        return {**result, "reason": str(error)}
    return {
        **result,
        "value": amount(net_debt / ebitda) if ebitda > 0 else None,
        "reason": "EBITDA estimado não positivo." if ebitda <= 0 else None,
        "inputs": {
            "ebitBrl": amount(ebit),
            "depreciationBrl": amount(depreciation),
            "ebitdaBrl": amount(ebitda),
            "netDebtBrl": amount(net_debt),
            **evidence,
            **({"shortTermInvestments": investments} if investments else {}),
        },
    }


def create_sector_leverage(selection: dict, directory: dict, roic: dict, raw_dir: Path) -> dict:
    cutoff, names = selected_companies(selection, directory)
    code_by_name = {name: f"{code:06}" for code, name in names.items()}
    source = roic["manifest"]
    if source["asOf"] != cutoff.isoformat() or source["methodologyVersion"] != ROIC_METHOD:
        raise ValueError("O comparativo de ROIC não corresponde à seleção anual.")
    year = max(source["years"])
    companies: dict[str, tuple[str, dict]] = {}
    for company in roic["companies"]:
        name = company["name"]
        code = code_by_name.get(name)
        current = [observation for observation in company["observations"] if observation["year"] == year]
        if code is None or code in companies or len(current) != 1:
            raise ValueError("Companhia ou exercício inválido no comparativo de ROIC.")
        companies[code] = (name, current[0])
    path = raw_dir / f"dfp_cia_aberta_{year}.zip"
    with read_archive(path) as (archive, checksum, collected):
        expected = [
            entry["sha256"]
            for entry in source["archives"]
            if (entry["kind"], entry["year"]) == ("dfp", year)
        ]
        if expected != [checksum]:
            raise ValueError("O ZIP de DFP do exercício difere do usado no ROIC.")
        observations = {code: observation for code, (_, observation) in companies.items()}
        rows, dva_rows = _read_depreciation_rows(archive, year, observations)
        investments = _read_investments(archive, year, observations)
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
            _leverage(
                name, observation, rows.get(code, []), tuple(dva_rows.get(code, [])),
                issuer=code, investments=investments.get(code),
            )
            for code, (name, observation) in companies.items()
        ],
    }
