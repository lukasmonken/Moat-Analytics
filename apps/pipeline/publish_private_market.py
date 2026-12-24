"""Entrega o lote privado de rendimentos ao Moat hospedado."""

import contextlib
import json
import os
import re
import stat
import subprocess
import sys
import time
from datetime import UTC, date, datetime, timedelta
from http.client import HTTPException, HTTPSConnection
from math import isfinite
from pathlib import Path
from tempfile import TemporaryDirectory
from zoneinfo import ZoneInfo

REPOSITORY = "lukasmonken/Moat-Analytics-Dados"
ACTIONS = f"repos/{REPOSITORY}/actions"
DIRECTORY = Path(__file__).resolve().parents[2] / "data/public/cvm-company-selection.json"
MAX_BYTES = 2 * 1024 * 1024
# Os dois limites da entrega repetem os de hosting/private/worker.ts.
MAX_DELIVERY_BYTES = 512 * 1024
INGEST_TOKEN = re.compile(r"[!-~]{32,512}")


def github_cli(*args: str) -> str:
    try:
        return subprocess.run(
            ["gh", *args], check=True, capture_output=True, text=True, timeout=30,
        ).stdout
    except (OSError, subprocess.SubprocessError) as error:
        raise RuntimeError("Não foi possível consultar ou baixar o artefato no GitHub.") from error


def market_date(value: object) -> date:
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ValueError("Data inválida no lote.")
    return date.fromisoformat(value)


def projected_snapshot(source: dict, directory: dict, now: datetime) -> dict:
    """Confere a seleção e retém apenas os campos usados pelo ranking e pelos múltiplos."""
    manifest = source["manifest"]
    trade_date = market_date(manifest["tradeDate"])
    selection_date = market_date(manifest["selectionAsOf"])
    generated_at = manifest["generatedAt"]
    if not isinstance(generated_at, str) or not re.fullmatch(
        r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})", generated_at,
    ):
        raise ValueError("Data de geração inválida no lote.")
    generated = datetime.fromisoformat(generated_at.replace("Z", "+00:00"))
    brazil = ZoneInfo("America/Sao_Paulo")
    if (
        manifest["schemaVersion"] != "1.0.0"
        or manifest["valuationMethodologyVersion"] != "market-yields-dfp.v1"
        or not selection_date <= trade_date <= now.astimezone(brazil).date()
        or generated.astimezone(brazil).date() < trade_date
        or generated > now + timedelta(minutes=5)
        or manifest["selectionAsOf"] != directory["asOf"]
    ):
        raise ValueError("Manifesto incompatível com o pregão ou a seleção atual.")

    companies = source["companies"]
    if not isinstance(companies, list) or len(companies) != len(directory["companies"]):
        raise ValueError("O lote não cobre a seleção atual.")
    result = []
    for company in companies:
        name = company["name"]
        valuation = company["valuation"]
        metric, value, reason, accounting = (
            valuation["metric"], valuation["value"], valuation["reason"], valuation["accounting"],
        )
        if not isinstance(name, str) or not name.strip() or metric not in (None, "operatingYield", "earningsYield"):
            raise ValueError("Companhia ou indicador inválido no lote.")
        reference = None
        if accounting is not None:
            reference = accounting["referenceDate"]
            if market_date(reference) > trade_date:
                raise ValueError("Base contábil posterior ao pregão.")
        if value is None:
            if not isinstance(reason, str) or not reason.strip():
                raise ValueError("Motivo de indisponibilidade ausente.")
        elif (
            type(value) not in (int, float) or not isfinite(value)
            or metric is None or reference is None or reason is not None
        ):
            raise ValueError("Rendimento inválido no lote.")
        market_cap = company["marketCapBrl"]
        if market_cap is not None and (
            type(market_cap) not in (int, float) or not isfinite(market_cap) or market_cap <= 0
        ):
            raise ValueError("Valor de mercado inválido no lote.")
        result.append({
            "name": name,
            "marketCapBrl": market_cap,
            "ticker": company.get("ticker"),
            "closePriceBrl": company.get("closePriceBrl"),
            # O Worker descarta a comparação. Só a cópia do repositório privado a guarda.
            **({"capCheck": company["capCheck"]} if "capCheck" in company else {}),
            "valuation": {
                "metric": metric,
                "value": value,
                "reason": reason,
                "accounting": {"referenceDate": reference} if reference is not None else None,
            },
        })
    names = {company["name"] for company in result}
    if len(names) != len(result) or names != set(directory["companies"]):
        raise ValueError("A lista de companhias não corresponde à seleção atual.")
    if not any(company["valuation"]["value"] is not None for company in result):
        raise ValueError("O lote não contém rendimentos disponíveis.")
    return {
        "manifest": {
            key: manifest[key]
            for key in ("schemaVersion", "valuationMethodologyVersion", "tradeDate", "selectionAsOf", "generatedAt")
        },
        "companies": result,
    }


def latest_snapshot(directory: dict, now: datetime) -> dict:
    runs = json.loads(github_cli(
        "api", "--hostname", "github.com", "--method", "GET",
        f"{ACTIONS}/workflows/market-caps.yml/runs",
        "-f", "branch=main", "-f", "status=success", "-F", "per_page=10",
        "--jq", ".workflow_runs | sort_by(.updated_at) | reverse | map({id,run_attempt})",
    ))
    for run in runs:
        run_id, attempt = run["id"], run["run_attempt"]
        if type(run_id) is not int or type(attempt) is not int or min(run_id, attempt) < 1:
            continue
        prefix = f"market-caps-{run_id}-{attempt}"
        artifacts = json.loads(github_cli(
            "api", "--hostname", "github.com", f"{ACTIONS}/runs/{run_id}/artifacts",
            "--jq", "[.artifacts[] | select(.expired == false) | {name,size_in_bytes}]",
        ))
        for artifact in artifacts:
            name, size = artifact["name"], artifact["size_in_bytes"]
            match = re.fullmatch(rf"{prefix}(?:-(\d{{4}}-\d{{2}}-\d{{2}}))?", name)
            if match is None or type(size) is not int or not 0 < size <= MAX_BYTES:
                continue
            try:
                with TemporaryDirectory(prefix="moat-market-") as temp:
                    github_cli(
                        "run", "download", str(run_id), "--repo", f"github.com/{REPOSITORY}",
                        "--name", name, "--dir", temp,
                    )
                    file = Path(temp) / "latest.json"
                    info = file.lstat()
                    if not stat.S_ISREG(info.st_mode) or not 0 < info.st_size <= MAX_BYTES:
                        continue
                    candidate = projected_snapshot(json.loads(file.read_text(encoding="utf-8")), directory, now)
                    if match[1] is None or match[1] == candidate["manifest"]["tradeDate"]:
                        return candidate
            except (KeyError, OSError, OverflowError, RuntimeError, TypeError, ValueError):
                continue
    raise RuntimeError("Nenhum lote de mercado válido nas execuções recentes.")


def deliver_market(origin: str, token: str, payload: dict) -> None:
    match = re.fullmatch(r"https://([A-Za-z0-9]+(?:[.-][A-Za-z0-9]+)+)/?", origin)
    if match is None or not INGEST_TOKEN.fullmatch(token):
        raise ValueError("Configure a origem HTTPS e o segredo de entrega no repositório privado.")
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")
    if len(data) > MAX_DELIVERY_BYTES:
        raise ValueError("O lote para entrega excede o tamanho permitido.")
    for attempt in range(3):
        connection = HTTPSConnection(match[1], timeout=15)
        try:
            connection.request(
                "PUT", "/internal/market-yields", body=data,
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            )
            with contextlib.closing(connection.getresponse()) as response:
                if response.status == 204:
                    return
                if response.status not in (408, 429) and not 500 <= response.status < 600:
                    raise RuntimeError(f"O site privado recusou o lote (HTTP {response.status}).")
        except (HTTPException, OSError):
            pass
        finally:
            connection.close()
        if attempt < 2:
            time.sleep(2 ** attempt)
    raise RuntimeError("O site privado não confirmou a entrega após três tentativas.")


def main() -> int:
    try:
        origin = os.environ.get("MOAT_PRIVATE_HOST_URL", "")
        token = os.environ.get("MOAT_PRIVATE_INGEST_TOKEN", "")
        if not origin or not token:
            raise ValueError("Configure a origem HTTPS e o segredo de entrega no repositório privado.")
        directory = json.loads(DIRECTORY.read_text(encoding="utf-8"))
        payload = latest_snapshot(directory, datetime.now(UTC))
        deliver_market(origin, token, payload)
    except (KeyError, OSError, RuntimeError, TypeError, ValueError) as error:
        message = str(error) if type(error) is RuntimeError else "Confira a configuração e o formato do lote privado."
        print(f"Entrega do lote interrompida. {message}", file=sys.stderr)
        return 1
    print(f"Entrega do lote de {payload['manifest']['tradeDate']} confirmada.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
