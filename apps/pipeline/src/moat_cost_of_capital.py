"""Beta, custo do capital próprio e WACC por emissor.

Custo do capital próprio = juro sem risco + beta × prêmio de risco do Brasil.
WACC = peso das ações × custo do capital próprio + peso da dívida × custo da dívida depois do imposto.
Bancos e seguradoras ficam só com o custo do capital próprio.
"""

import csv
import io
import json
import time
from collections.abc import Callable, Iterable
from datetime import UTC, date, datetime, timedelta
from math import isfinite
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request, urlopen

from .moat_cvm.archives import read_archive
from .moat_cvm.quality import ROIC_TAX
from .moat_cvm.sector_multiples import METHOD as BASE_METHOD
from .moat_cvm.trailing_accounts import BALANCES, Archive, attempt, debt_and_cash, debt_reviewed, exact
from .moat_yahoo_prices import _session

METHOD = "cost-of-capital.v1"
INDEX = "^BVSP"
WEEKS, MINIMUM_WEEKS = 260, 104
# Ajuste de Blume: o beta futuro tende a ficar mais perto de 1 do que o medido no passado.
BLUME = (2 / 3, 1 / 3)
DEBT_SPREAD = 0.02
TAX = float(ROIC_TAX)
TREASURY = {
    "name": "Tesouro Transparente",
    "url": "https://www.tesourotransparente.gov.br/ckan/dataset/taxas-dos-titulos-ofertados-pelo-tesouro-direto",
}
TREASURY_CSV = (
    "https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/resource/"
    "796d2059-14e9-44e3-80c9-2d9e30b405c1/download/precotaxatesourodireto.csv"
)
CDI = {"name": "Banco Central do Brasil, SGS 4389", "url": "https://api.bcb.gov.br/dados/serie/bcdata.sgs.4389/dados"}
BOND = "Tesouro Prefixado com Juros Semestrais"
MAX_BYTES = 60_000_000
FRESH = timedelta(days=10)
SHORT_HISTORY = f"Menos de {MINIMUM_WEEKS} semanas de negociação para medir o beta."
NO_CAP = "Valor de mercado indisponível."


def download(url: str, *, attempts: int = 4) -> bytes:
    for turn in range(attempts):
        if turn:
            time.sleep(5 * turn)
        try:
            with urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=60) as response:
                payload = response.read(MAX_BYTES + 1)
            if len(payload) > MAX_BYTES:
                raise ValueError(f"Resposta acima do tamanho esperado em {url}.")
            return payload
        except (URLError, TimeoutError, ConnectionError) as error:
            failure = error
    raise OSError(f"{url.split('/')[2]} indisponível. {failure}")


def long_bond(payload: bytes, day: date) -> dict:
    """Taxa de compra do prefixado com vencimento mais perto de dez anos, na última data até o pregão."""
    offers: dict[date, list[tuple[date, float]]] = {}
    with io.TextIOWrapper(io.BytesIO(payload), encoding="latin1", newline="") as text:
        for row in csv.DictReader(text, delimiter=";"):
            if row["Tipo Titulo"] != BOND:
                continue
            quoted, maturity = (
                datetime.strptime(row[field], "%d/%m/%Y").date() for field in ("Data Base", "Data Vencimento")
            )
            rate = float(row["Taxa Compra Manha"].replace(".", "").replace(",", ".") or 0)
            if day - FRESH <= quoted <= day and rate > 0:
                offers.setdefault(quoted, []).append((maturity, rate))
    if not offers:
        raise ValueError("Taxa recente do Tesouro Prefixado indisponível.")
    quoted = max(offers)

    def years(maturity: date) -> float:
        return (maturity - quoted).days / 365.25

    maturity, rate = min(offers[quoted], key=lambda offer: abs(years(offer[0]) - 10))
    if not 7 <= years(maturity) <= 13 or not 1 < rate < 40:
        raise ValueError("Sem prefixado de prazo próximo de dez anos.")
    return {"rate": round(rate / 100, 6), "date": quoted.isoformat(), "maturity": maturity.isoformat()}


def latest_cdi(payload: bytes, day: date) -> dict:
    values = [
        (datetime.strptime(row["data"], "%d/%m/%Y").date(), float(row["valor"])) for row in json.loads(payload)
    ]
    quoted, rate = max((value for value in values if value[0] <= day), default=(date.min, 0.0))
    if quoted < day - FRESH or not 0 < rate < 60:
        raise ValueError("CDI recente indisponível.")
    return {"rate": round(rate / 100, 6), "date": quoted.isoformat()}


def last_full_week(day: date) -> date:
    """Segunda-feira da última semana encerrada. A semana corrente só conta na sexta."""
    monday = day - timedelta(days=day.weekday())
    return monday if day.weekday() >= 4 else monday - timedelta(days=7)


def weekly_closes(chart: dict | None, last: date) -> dict[date, float]:
    """Último fechamento de cada semana, ajustado por proventos e desdobramentos."""
    if chart is None:
        return {}
    closes = chart["indicators"]["adjclose"][0]["adjclose"]
    weeks: dict[date, float] = {}
    for stamp, close in sorted(zip(chart.get("timestamp") or [], closes, strict=True), key=lambda bar: bar[0]):
        if type(close) not in (int, float) or not isfinite(close) or close <= 0:
            continue
        session = _session(stamp)
        monday = session - timedelta(days=session.weekday())
        if monday <= last:
            weeks[monday] = close
    return weeks


def estimate_beta(stock: dict[date, float], index: dict[date, float]) -> dict | None:
    """Inclinação da regressão dos retornos semanais da ação sobre os do Ibovespa."""
    weeks = sorted(index)[-WEEKS - 1:]
    pairs = [
        (index[after] / index[before] - 1, stock[after] / stock[before] - 1)
        for before, after in zip(weeks, weeks[1:]) if before in stock and after in stock
    ]
    count = len(pairs)
    if count < MINIMUM_WEEKS:
        return None
    mean_x, mean_y = (sum(values) / count for values in zip(*pairs))
    spread = sum((x - mean_x) ** 2 for x, _ in pairs)
    # O Yahoo muda as últimas casas do preço ajustado a cada consulta. Quatro casas bastam para o beta.
    raw = round(sum((x - mean_x) * (y - mean_y) for x, y in pairs) / spread, 4)
    residual = sum((y - mean_y - raw * (x - mean_x)) ** 2 for x, y in pairs)
    return {
        "raw": raw, "adjusted": round(BLUME[0] * raw + BLUME[1], 6),
        "standardError": round((residual / (count - 2) / spread) ** 0.5, 4), "weeks": count,
    }


def gross_debt(company: dict, annual: dict, code: str, archives: dict[tuple[str, int], Archive]) -> tuple[int, str]:
    """Dívida bruta do mesmo balanço da dívida líquida publicada. As duas precisam fechar com o caixa."""
    if company["netDebtBrl"] is None:
        raise ValueError(company["gaps"].get("netDebtBrl", "Dívida indisponível."))
    filing = company["filing"]
    end = filing["referenceDate"]
    archive = archives.get((filing["form"].lower(), int(end[:4])))
    row = archive.latest(code, filing["receivedAt"], end) if archive else None
    if archive is None or row is None or int(row["VERSAO"]) != filing["version"]:
        raise ValueError("Balanço da dívida ausente nos arquivos da CVM.")
    period = archive.period(row, "ÚLTIMO", end)
    basis = "con" if period["BPP"]["con"] else "ind"
    debt, cash = debt_and_cash(period, basis, code, debt_reviewed(code, annual["filing"]))
    if abs(debt - cash - exact(company["netDebtBrl"])) > 1:
        raise ValueError("A dívida bruta e a dívida líquida publicada não fecham.")
    return int(debt), end


def company_cost(
    company: dict, market: dict, ticker: str | None, beta: dict | None, debt: tuple[int, str] | None, debt_gap: str, rates: dict,
) -> dict:
    result = {
        "name": company["name"], "metric": company["metric"], "ticker": ticker, "beta": beta,
        "marketCapBrl": None, "grossDebtBrl": None, "debtDate": None, "equityWeight": None,
        "costOfEquity": None, "costOfCapital": None, "betaGap": None, "gap": None,
    }
    if beta is None:
        reason = SHORT_HISTORY if ticker else market["reason"] or NO_CAP
        return {**result, "betaGap": reason, "gap": reason}
    equity = rates["riskFree"] + beta["adjusted"] * rates["premium"]
    result["costOfEquity"] = round(equity, 6)
    if company["metric"] == "ROE":
        return {**result, "costOfCapital": result["costOfEquity"]}
    cap = market["marketCapBrl"]
    if cap is None or debt is None:
        return {**result, "gap": debt_gap if cap is not None else market["reason"] or NO_CAP}
    weight = cap / (cap + debt[0])
    return {
        **result, "marketCapBrl": cap, "grossDebtBrl": debt[0], "debtDate": debt[1], "equityWeight": round(weight, 6),
        "costOfCapital": round(weight * equity + (1 - weight) * rates["debt"], 6),
    }


def create_cost_of_capital(
    *, base: dict, trailing: dict, market: dict, country: dict, codes: dict[str, str], units: dict[str, str],
    archives: dict[tuple[str, int], Path], bond: dict, cdi: dict,
    read_charts: Callable[[Iterable[str]], dict[str, dict | None]],
) -> dict:
    manifest = base["manifest"]
    names = {company["name"] for company in base["companies"]}
    if (
        manifest["methodologyVersion"] != BASE_METHOD
        or {trailing["manifest"]["asOf"], market["manifest"]["selectionAsOf"]} != {manifest["asOf"]}
        or any({row["name"] for row in batch["companies"]} != names for batch in (trailing, market))
        or codes.keys() != names
    ):
        raise ValueError("Os lotes do custo do capital têm seleções diferentes.")
    trade_date = date.fromisoformat(market["manifest"]["tradeDate"])
    last = last_full_week(trade_date)
    quotes = {company["name"]: company for company in market["companies"]}
    # Sem valor de mercado, o beta continua ausente. A unit entra quando negocia mais. Ação parada repete o preço e deixa o beta menor do que é.
    tickers = {name: units.get(name, quote["ticker"]) if quote["marketCapBrl"] else None for name, quote in quotes.items()}
    charts = read_charts([INDEX, *filter(None, tickers.values())])
    index = weekly_closes(charts[INDEX], last)
    if len(index) <= WEEKS or max(index) != last:
        raise ValueError("Histórico do Ibovespa incompleto no Yahoo Finance.")
    read: dict[tuple[str, int], Archive] = {}
    for key, path in archives.items():
        with read_archive(path) as (archive, _, _):
            read[key] = Archive(archive, *key, set(codes.values()), BALANCES)

    rates = {
        "riskFree": bond["rate"] - country["defaultSpread"], "premium": country["equityRiskPremium"],
        "debt": (cdi["rate"] + DEBT_SPREAD) * (1 - TAX),
    }
    annual = {company["name"]: company for company in base["companies"]}
    companies = []
    for company in trailing["companies"]:
        name = company["name"]
        quote = quotes[name]
        ticker = tickers[name]
        beta = estimate_beta(weekly_closes(charts[ticker], last), index) if ticker else None
        debt, reason = None, ""
        if company["metric"] == "ROIC":
            debt, reason = attempt(lambda: gross_debt(company, annual[name], codes[name], read))
        companies.append(company_cost(company, quote, ticker, beta, debt, reason, rates))
    available = sum(row["beta"] is not None for row in companies)
    # Uma falha geral da fonte não substitui o lote anterior.
    if available < 0.8 * len(companies):
        raise ValueError(f"Só {available} de {len(companies)} empresas com beta. O mínimo é 80%.")
    return {
        "manifest": {
            "schemaVersion": "1.0.0", "methodologyVersion": METHOD, "asOf": manifest["asOf"],
            "tradeDate": trade_date.isoformat(), "generatedAt": datetime.now(UTC).isoformat(timespec="seconds"),
            "riskFree": {
                "rate": round(rates["riskFree"], 6), "bondRate": bond["rate"], "bondMaturity": bond["maturity"],
                "date": bond["date"], "defaultSpread": country["defaultSpread"], "source": TREASURY,
            },
            "equityRiskPremium": {
                "rate": country["equityRiskPremium"], "date": country["asOf"], "source": country["source"],
            },
            "debt": {
                "cdi": cdi["rate"], "date": cdi["date"], "spread": DEBT_SPREAD, "taxRate": TAX,
                "rate": round(rates["debt"], 6), "source": CDI,
            },
            "beta": {
                "index": "Ibovespa", "weeks": WEEKS, "minimumWeeks": MINIMUM_WEEKS,
                "through": (last + timedelta(days=4)).isoformat(),
                "source": {"name": "Yahoo Finance", "url": "https://finance.yahoo.com/"},
            },
        },
        "companies": companies,
    }
