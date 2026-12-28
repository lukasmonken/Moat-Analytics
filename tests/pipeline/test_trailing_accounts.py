"""Testa a soma de 12 meses com ZIPs mínimos no formato da CVM."""

import tempfile
import unittest
import zipfile
from datetime import date
from pathlib import Path

import test_sector_comparison  # noqa: F401  Prepara o caminho do motor financeiro.

from apps.pipeline.src.moat_cvm.sector_multiples import METHOD as BASE_METHOD
from apps.pipeline.src.moat_cvm.trailing_accounts import create_trailing_accounts, debt_reviewed

CODE, BANK = "000111", "000222"
LINK = "http://www.rad.cvm.gov.br/ENETCONSULTA/frmDownloadDocumento.aspx?NumeroSequencialDocumento="
COLUMNS = (
    "CNPJ_CIA;DT_REFER;VERSAO;DENOM_CIA;CD_CVM;MOEDA;ESCALA_MOEDA;ORDEM_EXERC;"
    "DT_INI_EXERC;DT_FIM_EXERC;COLUNA_DF;CD_CONTA;DS_CONTA;VL_CONTA"
)
REVENUE = ("3.01", "Receita de Venda de Bens e/ou Serviços")
EBIT = ("3.05", "Resultado Antes do Resultado Financeiro e dos Tributos")
INCOME = ("3.11", "Lucro/Prejuízo Consolidado do Período")
PARENT = ("3.11.01", "Atribuído a Sócios da Empresa Controladora")
MINORITY = ("3.11.02", "Atribuído a Sócios Não Controladores")
DVA = ("7.04.01", "Depreciação, Amortização e Exaustão")
PAID = ("6.03.01", "Dividendos pagos")


def results(revenue, ebit, income, depreciation, dividends, *, label="Depreciação e amortização", dva=None):
    """Demonstrações de resultado e caixa de um período, em milhares."""
    return {
        ("DRE", "con"): [(*REVENUE, revenue), (*EBIT, ebit), (*INCOME, income), (*PARENT, income), (*MINORITY, 0)],
        ("DRE", "ind"): [("3.11", "Lucro/Prejuízo do Período", income)],
        ("DFC_MI", "con"): [("6.01.01.02", label, depreciation)],
        ("DFC_MI", "ind"): [("6.03", "Caixa Líquido Atividades de Financiamento", dividends), (*PAID, dividends)],
        ("DVA", "con"): [(*DVA, -depreciation if dva is None else -dva)],
    }


BALANCE = {
    ("BPA", "con"): [
        ("1", "Ativo Total", 1000), ("1.01", "Ativo Circulante", 1000),
        ("1.01.01", "Caixa e Equivalentes de Caixa", 100), ("1.01.02", "Aplicações Financeiras", 900),
    ],
    ("BPP", "con"): [
        ("2", "Passivo Total", 1000), ("2.01", "Passivo Circulante", 200),
        ("2.01.04", "Empréstimos e Financiamentos", 200), ("2.02", "Passivo Não Circulante", 300),
        ("2.02.01", "Empréstimos e Financiamentos", 300), ("2.03", "Patrimônio Líquido Consolidado", 500),
        ("2.03.09", "Participação dos Acionistas Não Controladores", 50),
    ],
}


class Bundle:
    """Um ZIP da CVM em construção."""

    def __init__(self, kind, year):
        self.kind, self.year, self.index, self.rows = kind, year, [], {}

    def filing(self, code, reference, received, periods, version=1):
        self.index.append((code, reference, received, version))
        for (order, start, end), statements in periods.items():
            for (statement, basis), accounts in statements.items():
                for account in accounts:
                    (number, label, value), column = account[:3], account[3] if len(account) > 3 else ""
                    begin = "" if statement in ("BPA", "BPP") else start
                    self.rows.setdefault((statement, basis), []).append(
                        f"00.000.000/0001-00;{reference};{version};EMPRESA;{code};REAL;MIL;{order};"
                        f"{begin};{end};{column};{number};{label};{value}"
                    )

    def write(self, directory):
        prefix = f"{self.kind}_cia_aberta"
        path = Path(directory) / f"{prefix}_{self.year}.zip"
        with zipfile.ZipFile(path, "w") as archive:
            lines = ["CNPJ_CIA;DT_REFER;VERSAO;DENOM_CIA;CD_CVM;CATEG_DOC;ID_DOC;DT_RECEB;LINK_DOC"] + [
                f"00.000.000/0001-00;{reference};{version};EMPRESA;{code};{self.kind.upper()};9;{received};{LINK}9"
                for code, reference, received, version in self.index
            ]
            archive.writestr(f"{prefix}_{self.year}.csv", "\n".join(lines).encode("latin1"))
            for (statement, basis), rows in self.rows.items():
                archive.writestr(
                    f"{prefix}_{statement}_{basis}_{self.year}.csv", "\n".join([COLUMNS, *rows]).encode("latin1"),
                )
        return path


YEAR = ("ÚLTIMO", "2025-01-01", "2025-12-31")
NOW = ("ÚLTIMO", "2026-01-01", "2026-09-30")
QUARTER = ("ÚLTIMO", "2026-07-01", "2026-09-30")
BEFORE = ("PENÚLTIMO", "2025-01-01", "2025-09-30")
ORIGINAL = ("ÚLTIMO", "2025-01-01", "2025-09-30")


def annual(**changes):
    company = {
        "name": "A", "metric": "ROIC", "sector": "Setor", "returnRate": 0.1, "shares": None,
        "filing": {
            "referenceDate": "2025-12-31", "receivedAt": "2026-03-01", "version": 1, "filingUrl": LINK + "1",
        },
        "revenueBrl": 1_000_000, "ebitBrl": 200_000, "ebitdaBrl": 240_000, "netIncomeBrl": 100_000,
        "equityBrl": 400_000, "netDebtBrl": 300_000, "dividendsJcpBrl": 50_000,
        "gaps": {"shares": "Sem escala."},
    }
    return {**company, **changes}


class TrailingAccountsTest(unittest.TestCase):
    def build(
        self, company=None, *, code=CODE, year=None, now=None, before=None, original=None,
        cutoff=date(2026, 12, 23), published=None, closing=None,
    ):
        company = company or annual()
        dfp, old, new, late = Bundle("dfp", 2025), Bundle("itr", 2025), Bundle("itr", 2026), Bundle("dfp", 2026)
        dfp.filing(code, "2025-12-31", "2026-03-01", {YEAR: year or results(1000, 200, 100, 40, -50)})
        if original:
            old.filing(code, "2025-09-30", "2025-11-10", {ORIGINAL: original})
        if now:
            new.filing(code, "2026-09-30", "2026-11-10", {
                NOW: now, BEFORE: before or original, QUARTER: results(9, 9, 9, 9, -9),
            })
        if closing:
            late.filing(code, "2026-12-31", "2027-02-10", {
                ("ÚLTIMO", "2026-01-01", "2026-12-31"): closing,
                ("PENÚLTIMO", "2025-01-01", "2025-12-31"): {**results(1000, 200, 100, 40, -50), **BALANCE},
            })
        base = {
            "manifest": {"methodologyVersion": BASE_METHOD, "asOf": "2026-11-18", "year": 2025},
            "companies": [company],
        }
        with tempfile.TemporaryDirectory() as directory:
            archives = {(item.kind, item.year): item.write(directory) for item in (dfp, old, new, late) if item.index}
            snapshot = create_trailing_accounts(base, {"A": code}, archives, cutoff, published)
        return snapshot["companies"][0]

    def test_sums_the_year_and_the_new_period_without_the_same_period_of_last_year(self):
        row = self.build(
            now={**results(900, 210, 120, 33, -60), **BALANCE}, original=results(700, 150, 80, 30, -20),
        )
        self.assertEqual(
            [row[field] for field in ("revenueBrl", "ebitBrl", "ebitdaBrl", "netIncomeBrl", "dividendsJcpBrl")],
            [1_200_000, 260_000, 303_000, 140_000, 90_000],
        )
        self.assertEqual((row["equityBrl"], row["netDebtBrl"]), (450_000, 400_000))
        self.assertEqual(row["parts"]["netIncomeBrl"], {"annual": 100_000, "current": 120_000, "prior": 80_000})
        self.assertEqual((row["startDate"], row["filing"]["referenceDate"]), ("2025-10-01", "2026-09-30"))
        self.assertTrue(row["filing"]["filingUrl"].startswith("https://"))
        self.assertEqual((row["gaps"], row["restated"]), ({}, False))

    def test_uses_the_number_of_the_time_when_the_company_restates_it(self):
        row = self.build(
            now={**results(900, 210, 120, 33, -60), **BALANCE},
            original=results(700, 150, 80, 30, -20), before=results(500, 90, 80, 30, -20),
        )
        self.assertEqual((row["revenueBrl"], row["restated"]), (1_200_000, True))
        # Sem o ITR da época, vale o comparativo publicado no trimestre novo.
        row = self.build(now={**results(900, 210, 120, 33, -60), **BALANCE}, before=results(500, 90, 80, 30, -20))
        self.assertEqual((row["revenueBrl"], row["restated"]), (1_400_000, False))

    def test_ignores_filings_received_after_the_trade_date(self):
        row = self.build(
            now={**results(900, 210, 120, 33, -60), **BALANCE}, original=results(700, 150, 80, 30, -20),
            cutoff=date(2026, 11, 9),
        )
        self.assertEqual((row["filing"]["form"], row["revenueBrl"], row["parts"]), ("DFP", 1_000_000, {}))
        self.assertEqual((row["startDate"], row["gaps"]), ("2025-01-01", {}))

    def test_missing_accounts_become_gaps_with_a_reason(self):
        now = {**results(900, 210, 120, 33, -60), **BALANCE}
        now["DRE", "con"] = [row for row in now["DRE", "con"] if row[0] != "3.05"]
        row = self.build(now=now, original=results(700, 150, 80, 30, -20))
        self.assertEqual((row["ebitBrl"], row["ebitdaBrl"], row["revenueBrl"]), (None, None, 1_200_000))
        self.assertIn("3.05", row["gaps"]["ebitBrl"])
        self.assertIn("ebitdaBrl", row["gaps"])
        self.assertNotIn("ebitBrl", row["parts"])

    def test_dva_replaces_a_renamed_depreciation_account_only_with_the_same_scope(self):
        odd = "Depreciação do imobilizado e amortização do intangível"
        row = self.build(
            now={**results(900, 210, 120, 33, -60, label=odd), **BALANCE},
            original=results(700, 150, 80, 30, -20, label=odd),
        )
        self.assertEqual(row["ebitdaBrl"], 303_000)
        # A DVA dos trimestres soma o direito de uso, que a do ano deixa de fora.
        row = self.build(
            now={**results(900, 210, 120, 33, -60, label=odd, dva=70), **BALANCE},
            original=results(700, 150, 80, 30, -20, label=odd, dva=60),
        )
        self.assertIsNone(row["ebitdaBrl"])
        self.assertTrue(row["gaps"]["ebitdaBrl"])

    def test_quarters_must_have_every_depreciation_line_summed_in_the_year(self):
        def lines(period, lease, total):
            period = {**period, ("DVA", "con"): [(*DVA, -total)]}
            period["DFC_MI", "con"] = [*period["DFC_MI", "con"], ("6.01.01.03", lease, total - period["DFC_MI", "con"][0][2])]
            return period

        lease, company = "Depreciação de direito de uso", annual(ebitdaBrl=270_000)
        build = lambda name: self.build(
            company, year=lines(results(1000, 200, 100, 40, -50), lease, 70),
            now={**lines(results(900, 210, 120, 33, -60), lease, 63), **BALANCE},
            original=lines(results(700, 150, 80, 30, -20), name, 52),
        )
        # EBIT de 260 e depreciação de 70 + 63 − 52.
        self.assertEqual(build(lease)["ebitdaBrl"], 341_000)
        # Sem reconhecer a linha em um dos trimestres, vale a DVA, que repete o valor do ano.
        self.assertEqual(build("Aluguéis")["ebitdaBrl"], 341_000)

    def test_quarterly_debt_includes_accounts_mapped_outside_borrowings(self):
        def quarter(label):
            liabilities = [*BALANCE["BPP", "con"], ("2.01.05.02.05", label, 70)]
            return {**results(900, 210, 120, 33, -60), **BALANCE, ("BPP", "con"): liabilities}

        original = results(700, 150, 80, 30, -20)
        axia = self.build(code="002437", now=quarter("Empréstimo compulsório"), original=original)
        self.assertEqual(axia["netDebtBrl"], 470_000)
        renamed = self.build(code="002437", now=quarter("Outras contas"), original=original)
        self.assertIsNone(renamed["netDebtBrl"])
        self.assertIn("dívida revisada", renamed["gaps"]["netDebtBrl"])

    def test_capital_uses_the_same_quarter_of_last_year(self):
        now = {**results(900, 210, 120, 33, -60), **BALANCE}
        old = results(700, 150, 80, 30, -20)
        lower = [("2.03", "Patrimônio Líquido Consolidado", 300) if row[0] == "2.03" else row
                 for row in BALANCE["BPP", "con"]]
        lower = [("2", "Passivo Total", 800) if row[0] == "2" else row for row in lower]
        assets = [
            ("1", "Ativo Total", 800), ("1.01", "Ativo Circulante", 800),
            ("1.01.01", "Caixa e Equivalentes de Caixa", 100), ("1.01.02", "Aplicações Financeiras", 700),
        ]
        opening = {**old, ("BPP", "con"): lower, ("BPA", "con"): assets}
        row = self.build(now=now, original=opening)
        # Patrimônio com não controladores, mais empréstimos, menos caixa.
        self.assertEqual(
            (row["capital"]["openingDate"], row["capital"]["openingBrl"], row["capital"]["closingBrl"]),
            ("2025-09-30", 700_000, 900_000),
        )
        self.assertIsNone(row["capitalGap"])

        for current, original, text in (
            (now, None, "mesmo trimestre do ano anterior"),
            (now, old, "2.03"),
            ({key: rows for key, rows in now.items() if key != ("BPP", "con")}, opening, "bases diferentes"),
        ):
            gap = self.build(now=current, original=original, before=old)
            self.assertIsNone(gap["capital"])
            self.assertIn(text, gap["capitalGap"])

        annual_only = self.build()
        self.assertEqual((annual_only["capital"], annual_only["capitalGap"]), (None, None))

    def test_zero_dividends_need_a_financing_group_that_adds_up(self):
        def without_payment(total, other=("6.03.01", "Captação de empréstimos", 70)):
            period = {**results(900, 210, 120, 33, 0), **BALANCE}
            period["DFC_MI", "ind"] = [("6.03", "Caixa Líquido Atividades de Financiamento", total), other]
            return period

        original = results(700, 150, 80, 30, -20)
        self.assertEqual(self.build(now=without_payment(70), original=original)["dividendsJcpBrl"], 30_000)
        self.assertIsNone(self.build(now=without_payment(20), original=original)["dividendsJcpBrl"])
        unnamed = ("6.03.01", "Pagamento aos acionistas", -70)
        self.assertIsNone(self.build(now=without_payment(-70, unnamed), original=original)["dividendsJcpBrl"])

    def test_bank_split_falls_back_to_the_changes_in_equity(self):
        def bank(total, parent, minority, attributed):
            return {
                ("DRE", "con"): [
                    ("3.09", INCOME[1], total), ("3.09.01", PARENT[1], parent), ("3.09.02", MINORITY[1], minority),
                ],
                ("DMPL", "con"): [
                    ("5.05.01", "Lucro Líquido do Período", value, column) for column, value in zip(
                        ("Patrimônio Líquido", "Participação dos Não Controladores", "Patrimônio Líquido Consolidado"),
                        attributed,
                    )
                ],
            }

        company = annual(
            metric="ROE", revenueBrl=None, ebitBrl=None, ebitdaBrl=None, netDebtBrl=None,
        )
        row = self.build(
            company, code=BANK, now=bank(100, 90, 10, ()), original=bank(80, 60, 5, (75, 5, 80)),
        )
        self.assertEqual(row["parts"]["netIncomeBrl"]["prior"], 75_000)
        row = self.build(
            company, code=BANK, now=bank(100, 90, 10, ()), original=bank(80, 60, 5, (75, 9, 80)),
        )
        self.assertIsNone(row["netIncomeBrl"])
        self.assertNotIn("revenueBrl", row["gaps"])

    def test_keeps_withheld_accounts_and_the_published_period_until_the_new_annual_report(self):
        note = "Este exercício reflete outra companhia."
        empty = dict.fromkeys(
            ("revenueBrl", "ebitBrl", "ebitdaBrl", "netIncomeBrl", "equityBrl", "netDebtBrl", "dividendsJcpBrl"),
        )
        withheld = annual(**empty, gaps=dict.fromkeys((*empty, "returnRate", "shares"), note))
        row = self.build(withheld, now={**results(900, 210, 120, 33, -60), **BALANCE}, original=results(1, 1, 1, 1, -1))
        self.assertEqual((row["equityBrl"], row["gaps"]["equityBrl"]), (None, note))

        missing = annual(**empty, filing=None, gaps=dict.fromkeys((*empty, "shares"), "DFP indisponível."))
        previous = {**annual(), "filing": {"form": "ITR", "referenceDate": "2025-09-30", "receivedAt": "2025-11-10"}}
        published = {"manifest": {"asOf": "2026-11-18"}, "companies": [previous]}
        self.assertEqual(self.build(missing, published=published), previous)
        self.assertIsNone(self.build(missing)["filing"])
        other = {**published, "manifest": {"asOf": "2025-11-18"}}
        self.assertIsNone(self.build(missing, published=other)["filing"])

    def test_the_new_annual_report_enters_without_waiting_and_without_a_sum(self):
        quarter = {"now": {**results(900, 210, 120, 33, -60), **BALANCE}, "original": results(700, 150, 80, 30, -20)}
        closing = {**results(1500, 300, 160, 60, -50), **BALANCE}
        row = self.build(**quarter, closing=closing, cutoff=date(2027, 3, 1))
        self.assertEqual(
            (row["filing"]["form"], row["startDate"], row["filing"]["referenceDate"]),
            ("DFP", "2026-01-01", "2026-12-31"),
        )
        self.assertEqual(
            [row[field] for field in ("revenueBrl", "ebitBrl", "ebitdaBrl", "netIncomeBrl", "dividendsJcpBrl")],
            [1_500_000, 300_000, 360_000, 160_000, 50_000],
        )
        self.assertEqual((row["equityBrl"], row["netDebtBrl"], row["parts"]), (450_000, 400_000, {}))
        # A abertura vem da coluna comparativa do mesmo formulário.
        self.assertEqual(
            (row["capital"]["openingDate"], row["capital"]["openingBrl"], row["capital"]["closingBrl"]),
            ("2025-12-31", 900_000, 900_000),
        )
        # Antes de chegar à CVM, continua o ITR.
        early = self.build(**quarter, closing=closing, cutoff=date(2027, 2, 9))
        self.assertEqual(early["filing"]["referenceDate"], "2026-09-30")

    def test_a_blank_annual_report_does_not_replace_the_quarterly_accounts(self):
        quarter = {"now": {**results(900, 210, 120, 33, -60), **BALANCE}, "original": results(700, 150, 80, 30, -20)}
        zeros = {key: [(*row[:2], 0) for row in rows] for key, rows in BALANCE.items()}
        without_equity = {key: rows for key, rows in BALANCE.items() if key != ("BPP", "con")}
        for closing in (
            {**results(0, 0, 0, 0, 0), **zeros}, {**results(1500, 300, 160, 60, -50), **without_equity},
            # Só o balanço individual, que a base anual aceita apenas depois de conferido.
            {("DRE", "ind"): [("3.11", "Lucro/Prejuízo do Período", 160)]},
        ):
            row = self.build(**quarter, closing=closing, cutoff=date(2027, 3, 1))
            self.assertEqual((row["filing"]["referenceDate"], row["netIncomeBrl"]), ("2026-09-30", 140_000))

    def test_a_missing_file_does_not_bring_back_older_accounts(self):
        quarter = {"now": {**results(900, 210, 120, 33, -60), **BALANCE}, "original": results(700, 150, 80, 30, -20)}
        closing = {**results(1500, 300, 160, 60, -50), **BALANCE}
        newest = self.build(**quarter, closing=closing, cutoff=date(2027, 3, 1))
        published = {"manifest": {"asOf": "2026-11-18"}, "companies": [newest]}
        self.assertEqual(self.build(**quarter, published=published, cutoff=date(2027, 3, 1)), newest)
        # Um lote com balanço posterior ao pregão não vale.
        self.assertEqual(
            self.build(**quarter, published=published, cutoff=date(2027, 2, 9))["filing"]["form"], "ITR",
        )

    def test_reviewed_debt_does_not_need_the_new_annual_report(self):
        reviewed = {"referenceDate": "2025-12-31", "version": 1}
        self.assertTrue(debt_reviewed("022357", reviewed))
        self.assertFalse(debt_reviewed("022357", {**reviewed, "version": 2}))
        # Quem ainda não entregou a DFP da base nova fica sem formulário anual.
        self.assertTrue(debt_reviewed("022357", None))
        self.assertFalse(debt_reviewed(CODE, None))


if __name__ == "__main__":
    unittest.main()
