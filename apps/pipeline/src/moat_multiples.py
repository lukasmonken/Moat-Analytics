"""Múltiplos de preço a partir do valor de mercado privado e das bases contábeis da CVM.

As regras repetem as de apps/web/src/shared/analytics/multiples.ts. Os dois lados usam os
casos de tests/fixtures/multiples-cases.json.
"""

METHOD = "price-multiples.v2"
BASE_METHOD = "multiples-base-ltm.v1"
FINANCIAL = "Sem uso em bancos e seguradoras."
# Múltiplo → (usa valor da firma, denominador, motivo quando o denominador não é positivo).
RATIOS = {
    "priceEarnings": (False, "netIncomeBrl", "Lucro negativo ou zero."),
    "priceBook": (False, "equityBrl", "Patrimônio negativo ou zero."),
    "priceSales": (False, "revenueBrl", "Receita negativa ou zero."),
    "evEbitda": (True, "ebitdaBrl", "EBITDA negativo ou zero."),
    "evEbit": (True, "ebitBrl", "EBIT negativo ou zero."),
    "evSales": (True, "revenueBrl", "Receita negativa ou zero."),
}


def _result(value: float | None, status: str = "ok", reason: str | None = None) -> dict:
    return {"value": value, "status": status, "reason": reason}


def price_multiples(base: dict, market_cap: float | None) -> dict[str, dict]:
    """Calcula os sete múltiplos. Cada lacuna traz o motivo."""
    gaps = base["gaps"]
    results = {}
    for key, (uses_firm_value, field, negative) in RATIOS.items():
        denominator, debt = base[field], base["netDebtBrl"]
        if base["metric"] == "ROE" and (uses_firm_value or field == "revenueBrl"):
            results[key] = _result(None, "notApplicable", FINANCIAL)
        elif denominator is None:
            results[key] = _result(None, "unavailable", gaps[field])
        elif denominator <= 0:
            results[key] = _result(None, "notApplicable", negative)
        elif uses_firm_value and debt is None:
            results[key] = _result(None, "unavailable", gaps["netDebtBrl"])
        elif market_cap is None:
            results[key] = _result(None, "unavailable", "Valor de mercado indisponível.")
        else:
            numerator = market_cap + debt if uses_firm_value else market_cap
            results[key] = (
                _result(numerator / denominator) if numerator > 0
                else _result(None, "notApplicable", "Valor da firma negativo ou zero.")
            )
    paid = base["dividendsJcpBrl"]
    if paid is None:
        results["dividendYield"] = _result(None, "unavailable", gaps["dividendsJcpBrl"])
    elif market_cap is None:
        results["dividendYield"] = _result(None, "unavailable", "Valor de mercado indisponível.")
    else:
        results["dividendYield"] = _result(paid / market_cap)
    return results


def attach_multiples(snapshot: dict, base: dict) -> dict:
    """Acrescenta ao lote os múltiplos com as contas dos últimos 12 meses de cada companhia."""
    manifest, accounting = snapshot["manifest"], base["manifest"]
    if accounting["methodologyVersion"] != BASE_METHOD or accounting["asOf"] != manifest["selectionAsOf"]:
        raise ValueError("As bases contábeis dos múltiplos não correspondem à seleção do lote.")
    bases = {company["name"]: company for company in base["companies"]}
    companies = []
    for company in snapshot["companies"]:
        row = bases.get(company["name"])
        filing = row and row["filing"]
        if row is None or (filing and filing["receivedAt"] > manifest["tradeDate"]):
            multiples = None
        else:
            multiples = {
                "startDate": row["startDate"],
                "accountingDate": filing["referenceDate"] if filing else None,
                "filingUrl": filing["filingUrl"] if filing else None,
                **price_multiples(row, company.get("marketCapBrl")),
            }
        companies.append({**company, "multiples": multiples})
    return {"manifest": {**manifest, "multiplesMethodologyVersion": METHOD}, "companies": companies}
