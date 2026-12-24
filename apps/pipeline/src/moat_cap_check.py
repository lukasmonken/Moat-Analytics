"""Compara o valor de mercado informado com o preço de fechamento vezes as ações da CVM.

A comparação só registra a razão entre os dois valores. Ela não retira valor nem múltiplo do lote.
"""

import re

COMMON = re.compile(r"[A-Z0-9]{4}3")
PREFERRED = re.compile(r"[A-Z0-9]{4}[4-8]")


def check_company(candidates: list[dict], shares: dict | None, gap: str | None) -> dict:
    """Razão de cada código: 1 significa que o valor de mercado confere com preço × ações."""
    result: dict = {"expectedCapBrl": None, "ratios": {}, "reason": None}
    if shares is None:
        return {**result, "reason": gap or "Quantidade de ações indisponível na DFP."}
    prices: dict[str, float] = {}
    for quote in candidates:
        for kind, pattern in (("common", COMMON), ("preferred", PREFERRED)):
            if quote.get("closePriceBrl") is not None and pattern.fullmatch(quote["ticker"]):
                prices.setdefault(kind, quote["closePriceBrl"])
    if not prices:
        return {**result, "reason": "Sem preço de ação ordinária ou preferencial no pregão."}
    fallback = next(iter(prices.values()))
    # Uma classe sem cotação usa o preço da outra.
    expected = sum(shares[kind] * prices.get(kind, fallback) for kind in ("common", "preferred"))
    return {
        "expectedCapBrl": round(expected, 2),
        "ratios": {
            quote["ticker"]: round(quote["marketCapBrl"] / expected, 4)
            for quote in candidates if quote["marketCapBrl"] is not None
        },
        "reason": None,
    }


def attach_cap_checks(snapshot: dict, base: dict) -> dict:
    """Registra em cada companhia a comparação com as ações em circulação do último balanço."""
    if base["manifest"]["asOf"] != snapshot["manifest"]["selectionAsOf"]:
        raise ValueError("As ações da CVM não correspondem à seleção do lote.")
    bases = {company["name"]: company for company in base["companies"]}
    companies = []
    for company in snapshot["companies"]:
        row = bases.get(company["name"]) or {"shares": None, "gaps": {}}
        companies.append({
            **company,
            "capCheck": check_company(company["candidateQuotes"], row["shares"], row["gaps"].get("shares")),
        })
    return {**snapshot, "companies": companies}
