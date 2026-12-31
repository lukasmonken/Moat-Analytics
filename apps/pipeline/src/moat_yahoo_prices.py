"""Valor de mercado por emissor: fechamento do Yahoo Finance vezes as ações do último balanço."""

import json
import time
from collections import Counter
from collections.abc import Callable, Iterable
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from math import isfinite
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote as encode, urlencode
from urllib.request import Request, urlopen

from .moat_cvm.archives import csv_rows, read_archive
from .moat_market_calendar import SAO_PAULO

CHART = "https://query1.finance.yahoo.com/v8/finance/chart/"
SOURCE = {"name": "Yahoo Finance", "url": "https://finance.yahoo.com/"}
METHOD = "market-cap.yahoo-close-cvm-shares.v1"
MAX_RESPONSE_BYTES = 2_000_000
CLASSES = ("common", "preferred")
# O balanço informa as ações em unidades ou em milhares, sem dizer qual. A escala certa é a única
# que deixa o preço sobre o patrimônio entre 1/31,6 e 31,6: as duas faixas não se sobrepõem.
SCALE_BOUND = 1000 ** 0.5


def yahoo_reader(start: date, *, pause: float = 0.15) -> Callable[[str], dict | None]:
    """Lê os fechamentos diários e os desdobramentos de um código desde `start`."""
    first = int(datetime(start.year, start.month, start.day, tzinfo=UTC).timestamp())

    def read(ticker: str) -> dict | None:
        query = urlencode({
            "period1": first, "period2": int(time.time()) + 86_400, "interval": "1d", "events": "split",
        })
        # Índice, como ^BVSP, não leva o sufixo da B3.
        symbol = encode(ticker) if ticker.startswith("^") else f"{ticker}.SA"
        request = Request(f"{CHART}{symbol}?{query}", headers={"User-Agent": "Mozilla/5.0"})
        for attempt in range(3):
            time.sleep(pause if attempt == 0 else 5 * attempt)
            try:
                with urlopen(request, timeout=15) as response:
                    payload = response.read(MAX_RESPONSE_BYTES + 1)
                break
            except HTTPError as error:
                if error.code == 404:
                    return None
                failure = f"HTTP {error.code}"
            except (URLError, TimeoutError):
                failure = "falha de conexão"
        else:
            raise OSError(f"Yahoo Finance indisponível para {ticker}: {failure}.")
        if len(payload) > MAX_RESPONSE_BYTES:
            raise ValueError("Resposta de cotação acima do tamanho esperado.")
        results = json.loads(payload)["chart"]["result"]
        return results[0] if results else None

    return read


def _session(timestamp: int) -> date:
    return datetime.fromtimestamp(timestamp, UTC).astimezone(SAO_PAULO).date()


def closing_quote(chart: dict | None, ticker: str, trade_date: date) -> tuple[dict | None, str]:
    """Último fechamento até o pregão, com volume recente e desdobramentos da janela."""
    if chart is None:
        return None, f"{ticker} sem cotação no Yahoo Finance."
    meta = chart["meta"]
    if meta.get("symbol") != f"{ticker}.SA" or meta.get("currency") != "BRL":
        return None, f"{ticker} com código ou moeda incompatível."
    bars = chart["indicators"]["quote"][0]
    days = [
        (_session(stamp), close, volume or 0)
        for stamp, close, volume in zip(
            chart.get("timestamp") or [], bars.get("close") or [], bars.get("volume") or [], strict=True,
        )
        if type(close) in (int, float) and isfinite(close) and close > 0 and _session(stamp) <= trade_date
    ]
    # Depois da meia-noite, o Yahoo pode omitir da série o dia que acabou. A cotação do cabeçalho ainda o traz.
    price, moment = meta.get("regularMarketPrice"), meta.get("regularMarketTime")
    if (
        (not days or days[-1][0] < trade_date)
        and type(price) in (int, float) and isfinite(price) and price > 0
        and type(moment) is int and _session(moment) == trade_date
    ):
        days.append((trade_date, price, meta.get("regularMarketVolume") or 0))
    # Classe pouco negociada pode ficar alguns dias sem negócio e manter o último preço.
    if not days or days[-1][0] < trade_date - timedelta(days=10):
        return None, f"{ticker} sem fechamento recente."
    splits = [
        (_session(event["date"]), event["numerator"] / event["denominator"])
        for event in ((chart.get("events") or {}).get("splits") or {}).values()
    ]
    return {
        "ticker": ticker,
        "closePriceBrl": round(days[-1][1], 4),
        "closeDate": days[-1][0].isoformat(),
        "recentVolume": sum(volume for _, _, volume in days[-20:]),
        "splits": [(day, factor) for day, factor in splits if day <= trade_date],
    }, ""


def latest_dates(charts: Iterable[dict | None]) -> str:
    """Datas que a fonte devolveu, para o registro explicar um lote recusado."""
    closes, prices = Counter(), Counter()
    for chart in filter(None, charts):
        bars = zip(chart.get("timestamp") or [], chart["indicators"]["quote"][0].get("close") or [])
        closes[max((_session(stamp).isoformat() for stamp, close in bars if close), default="nenhum")] += 1
        moment = chart["meta"].get("regularMarketTime")
        prices[_session(moment).isoformat() if moment else "nenhuma"] += 1
    listed = [
        ", ".join(f"{day} em {count} códigos" for day, count in counter.most_common(3)) or "nenhum código"
        for counter in (closes, prices)
    ]
    return f"Último fechamento no Yahoo: {listed[0]}. Última cotação: {listed[1]}."


def outstanding_shares(paths: list[Path], names: set[str], trade_date: date) -> dict[str, dict]:
    """Ações sem tesouraria do balanço mais recente recebido até o pregão."""
    latest: dict[str, tuple[tuple[str, int], dict]] = {}
    for path in paths:
        kind, year = path.name[:3], path.stem[-4:]
        with read_archive(path) as (archive, _, _):
            prefix = f"{kind}_cia_aberta"
            filings = {
                (row["CNPJ_CIA"], row["DT_REFER"], row["VERSAO"]): row
                for row in csv_rows(archive, f"{prefix}_{year}.csv")
            }
            for row in csv_rows(archive, f"{prefix}_composicao_capital_{year}.csv"):
                name = row["DENOM_CIA"].strip()
                filing = filings.get((row["CNPJ_CIA"], row["DT_REFER"], row["VERSAO"]))
                if name not in names or filing is None or filing["DT_RECEB"] > trade_date.isoformat():
                    continue
                order = (row["DT_REFER"], int(row["VERSAO"]))
                if name in latest and latest[name][0] >= order:
                    continue
                latest[name] = order, {
                    "common": int(row["QT_ACAO_ORDIN_CAP_INTEGR"]) - int(row["QT_ACAO_ORDIN_TESOURO"]),
                    "preferred": int(row["QT_ACAO_PREF_CAP_INTEGR"]) - int(row["QT_ACAO_PREF_TESOURO"]),
                    "referenceDate": row["DT_REFER"],
                    "documentUrl": filing["LINK_DOC"].replace("http://", "https://", 1),
                }
    return {name: shares for name, (_, shares) in latest.items()}


def market_cap(company: dict, shares: dict | None, equity: float | None, quotes: dict[str, dict]) -> tuple[dict | None, str]:
    """Soma preço vezes ações de cada classe, com os desdobramentos posteriores ao balanço."""
    if company.get("review"):
        return None, company["review"]
    if shares is None or min(shares[kind] for kind in CLASSES) < 0 or not any(shares[kind] for kind in CLASSES):
        return None, "Quantidade de ações indisponível no último balanço."
    chosen = {}
    for kind in CLASSES:
        traded = [quotes[ticker] for ticker in company[kind] if ticker in quotes]
        if traded:
            chosen[kind] = max(traded, key=lambda quote: quote["recentVolume"])
    unit = company.get("unit")
    if not chosen and unit and unit["ticker"] in quotes:
        quote = quotes[unit["ticker"]]
        chosen = {"common": {**quote, "closePriceBrl": quote["closePriceBrl"] / unit["shares"]}}
    if not chosen:
        return None, "Sem preço de fechamento no Yahoo Finance."
    main = max(chosen.values(), key=lambda quote: quote["recentVolume"])
    total = 0.0
    for kind in CLASSES:
        # Classe sem cotação usa o preço da classe mais negociada.
        quote = chosen.get(kind, main)
        factor = 1.0
        for day, ratio in quote["splits"]:
            if day.isoformat() > shares["referenceDate"]:
                factor *= ratio
        total += shares[kind] * factor * quote["closePriceBrl"]
    if equity is None or equity <= 0:
        return None, "Sem patrimônio positivo no balanço para confirmar a escala da quantidade de ações."
    scales = [scale for scale in (1, 1000) if 1 / SCALE_BOUND < total * scale / equity < SCALE_BOUND]
    if len(scales) != 1:
        return None, "A escala da quantidade de ações não foi confirmada."
    return {
        "marketCapBrl": round(total * scales[0], 2),
        "ticker": main["ticker"],
        "closePriceBrl": main["closePriceBrl"],
        "closeDate": main["closeDate"],
        "sharesDate": shares["referenceDate"],
        "sharesUrl": shares["documentUrl"],
    }, ""


def listed_quote(main: str | None, unit: str | None, quotes: dict[str, dict]) -> dict | None:
    """Cotação que identifica a empresa no site. Não entra no valor de mercado.

    `main` é a classe escolhida no valor de mercado. A unit só a substitui quando movimenta mais
    dinheiro. A comparação é em reais porque uma unit reúne várias ações.
    """
    quote = quotes.get(main) if main else max(
        (quote for ticker, quote in quotes.items() if ticker != unit),
        key=lambda quote: quote["recentVolume"], default=None,
    )
    other = quotes.get(unit) if unit else None
    return max(
        filter(None, (quote, other)), key=lambda quote: quote["recentVolume"] * quote["closePriceBrl"], default=None,
    )


def collect_yahoo_caps(
    reference: dict, accounts: dict, shares: dict[str, dict], trade_date: date,
    read_chart: Callable[[str], dict | None], units: dict[str, str],
) -> dict:
    equity = {company["name"]: company["equityBrl"] for company in accounts["companies"]}
    if accounts["manifest"]["asOf"] != reference["asOf"] or set(equity) != {
        company["name"] for company in reference["companies"]
    }:
        raise ValueError("O mapa de códigos não corresponde à seleção das contas.")
    # `unit` no mapa de códigos marca a empresa que só negocia a unit. `units`, as que negociam os dois.
    units = {
        **units, **{company["name"]: company["unit"]["ticker"] for company in reference["companies"] if company.get("unit")},
    }
    if units.keys() - equity.keys():
        raise ValueError("O mapa de units tem empresa fora da seleção.")
    codes = {
        company["name"]: [
            *company["common"], *company["preferred"],
            *([units[company["name"]]] if company["name"] in units else []),
        ]
        for company in reference["companies"]
    }
    tickers = [ticker for listed in codes.values() for ticker in listed]
    with ThreadPoolExecutor(max_workers=3) as pool:
        charts = dict(zip(tickers, pool.map(read_chart, tickers), strict=True))
    rows = []
    for company in reference["companies"]:
        quotes, problems = {}, []
        for ticker in codes[company["name"]]:
            quote, problem = closing_quote(charts[ticker], ticker, trade_date)
            if quote:
                quotes[ticker] = quote
            else:
                problems.append(problem)
        name = company["name"]
        result, reason = market_cap(company, shares.get(name), equity[name], quotes)
        listed = listed_quote(result and result["ticker"], units.get(name), quotes)
        if result and result["closeDate"] != trade_date.isoformat():
            result, reason = None, "Sem fechamento no pregão esperado."
        rows.append({
            "name": name,
            "marketCapBrl": result and result["marketCapBrl"],
            # Código e preço existem mesmo sem valor de mercado. Preço de outro dia não entra.
            "ticker": listed and listed["ticker"],
            **(
                {"closePriceBrl": listed["closePriceBrl"], "closeDate": listed["closeDate"]}
                if listed and listed["closeDate"] == trade_date.isoformat()
                else {"closePriceBrl": None, "closeDate": None}
            ),
            "sharesDate": result and result["sharesDate"],
            "sharesUrl": result and result["sharesUrl"],
            "reason": None if result else " ".join([reason, *problems]),
        })
    available = sum(row["marketCapBrl"] is not None for row in rows)
    # Uma falha geral da fonte não substitui o lote anterior.
    if available < 0.8 * len(rows):
        raise ValueError(
            f"Só {available} de {len(rows)} empresas com valor de mercado. O mínimo é 80%. "
            f"{latest_dates(charts.values())}"
        )
    return {
        "manifest": {
            "schemaVersion": "1.0.0",
            "methodologyVersion": METHOD,
            "generatedAt": datetime.now(UTC).isoformat(timespec="seconds"),
            "tradeDate": trade_date.isoformat(),
            "selectionAsOf": reference["asOf"],
            "currency": "BRL",
            "source": SOURCE,
            "coverage": {"includedCompanies": len(rows), "availableCompanies": available},
        },
        "companies": rows,
    }
