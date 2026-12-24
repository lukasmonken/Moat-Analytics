import sys
import unittest
from contextlib import redirect_stderr
from copy import deepcopy
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

REPO = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(REPO / 'apps/pipeline'), str(REPO / 'packages/finance-core/src')]

from src.moat_cvm import annual_refresh as refresh
from src.moat_cvm.refresh_selection import freeze_selection_fca
from test_comparison_identity import sample_fca

DIRECTORY = {
    "schemaVersion": "1.0.0",
    "asOf": "2024-05-01",
    "companies": ["Banco de Teste", "Companhia de Teste"],
}
YEARS = list(range(2021, 2026))


def snapshot(name, metric, archives, available):
    years = sorted(archives)
    return {
        "manifest": {"years": years},
        "companies": [{
            "name": name,
            "observations": [{
                "year": year,
                metric: 0.10 if year in available else None,
            } for year in years],
        }],
    }


class AnnualRefreshTest(unittest.TestCase):
    def setUp(self):
        storage = TemporaryDirectory()
        self.addCleanup(storage.cleanup)
        self.base = Path(storage.name)
        original = self.base / 'fca_cia_aberta_2024.zip'
        sample_fca(original)
        self.reference = freeze_selection_fca(DIRECTORY, [original])
        original.unlink()

        bank, company = sorted(self.reference['companies'], key=lambda issuer: issuer['name'])
        self.previous = {
            snapshot_name: {
                'manifest': {'asOf': DIRECTORY['asOf'], 'years': YEARS, 'archives': self.reference['archives']},
                'companies': [{
                    **{key: issuer[key] for key in ('name', 'sector', 'classification')},
                    'observations': [{'year': year, metric: 0.10} for year in YEARS],
                }],
            }
            for snapshot_name, metric, issuer in ((refresh.ROE, 'roe', bank), (refresh.ROIC, 'roic', company))
        }

    def generate(self, *, upcoming: tuple[str, ...]):
        filings = {metric: {2025, 2026} if metric in upcoming else {2025} for metric in ('roe', 'roic')}
        with (
            patch.object(refresh, 'acquire_archive', side_effect=lambda directory, name, *_args, **_kwargs: directory / name) as acquire,
            patch.object(refresh, 'create_sector_comparison_from_catalog', side_effect=lambda *_args: snapshot('Banco de Teste', 'roe', _args[-1], filings['roe'])) as roe,
            patch.object(refresh, 'create_sector_roic_from_catalog', side_effect=lambda *_args: snapshot('Companhia de Teste', 'roic', _args[-1], filings['roic'])) as roic,
            patch.object(refresh, 'create_sector_leverage', side_effect=lambda _sel, _dir, roic, _raw: {'year': roic['manifest']['years'][-1]}),
            patch.object(refresh, 'create_sector_margins', side_effect=lambda _sel, _dir, roic, _raw: {'year': roic['manifest']['years'][-1]}),
            patch.object(refresh, 'create_sector_multiples', side_effect=lambda _sel, _dir, _roe, roic, *_: {'year': roic['manifest']['years'][-1]}),
            patch.object(refresh, 'create_sector_reinvestment', side_effect=lambda _sel, _dir, roic, _raw: {'year': roic['manifest']['years'][-1]}),
        ):
            snapshots = refresh.refresh_annual_snapshots(
                DIRECTORY, self.previous, self.base, selection_fca=self.reference,
                target_year=2026, offline=False, verified_on='2027-03-02',
            )
        calls = {call.args[1]: call.args[2] for call in acquire.call_args_list}
        self.assertEqual(acquire.call_count, len(calls))
        self.assertTrue(all(filename.startswith('dfp_') for filename in calls))
        self.assertEqual(calls['dfp_cia_aberta_2026.zip'], refresh.DFP_ORIGIN + 'dfp_cia_aberta_2026.zip')
        self.assertEqual(set(snapshots), set(refresh.SNAPSHOTS))

        identities = {
            issuer['cvmCode']: {key: value for key, value in issuer.items() if key != 'cvmCode'}
            for issuer in self.reference['companies']
        }
        for builder in (roe, roic):
            for call in builder.call_args_list:
                self.assertEqual(call.args[:3], (DIRECTORY['asOf'], identities, self.reference['archives']))
        return snapshots, calls

    def test_advances_all_outputs_together_when_both_groups_reach_the_coverage(self):
        snapshots, calls = self.generate(upcoming=('roe', 'roic'))
        self.assertNotIn('dfp_cia_aberta_2021.zip', calls)
        self.assertEqual(snapshots[refresh.ROIC]['manifest'], {
            'years': [2022, 2023, 2024, 2025, 2026], 'verifiedOn': '2027-03-02',
        })
        self.assertEqual(snapshots[refresh.ROE]['manifest'], snapshots[refresh.ROIC]['manifest'])
        self.assertTrue(all(snapshots[name]['year'] == 2026 for name in (refresh.LEV, refresh.MARGINS, refresh.MULTIPLES, refresh.REINVESTMENT)))

    def test_keeps_previous_window_when_new_year_has_no_usable_december_results(self):
        snapshots, calls = self.generate(upcoming=())
        self.assertIn('dfp_cia_aberta_2021.zip', calls)
        self.assertEqual(snapshots[refresh.ROIC]['manifest']['years'], YEARS)
        self.assertEqual(snapshots[refresh.ROE]['manifest']['verifiedOn'], '2027-03-02')
        self.assertTrue(all(snapshots[name]['year'] == 2025 for name in (refresh.LEV, refresh.MARGINS, refresh.MULTIPLES, refresh.REINVESTMENT)))

    def test_keeps_previous_window_when_only_one_group_has_the_new_year(self):
        for metric in ('roe', 'roic'):
            with self.subTest(available=metric):
                snapshots, _ = self.generate(upcoming=(metric,))
                self.assertEqual(snapshots[refresh.ROE]['manifest']['years'], YEARS)
                self.assertEqual(snapshots[refresh.ROIC]['manifest']['years'], YEARS)

    def test_new_year_needs_eighty_percent_of_the_published_coverage_in_each_group(self):
        def batch(metric, published, upcoming, missing=0):
            return {'companies': [{'observations': [
                {'year': 2025, metric: 0.1 if position < published else None},
                {'year': 2026, metric: 0.1 if position < upcoming else None},
            ]} for position in range(max(published, upcoming) + missing)]}

        previous = {refresh.ROE: batch('roe', 15, 0), refresh.ROIC: batch('roic', 119, 0, missing=10)}
        # 80% de 15 são 12. 80% de 119 são 95,2: 95 empresas ainda não bastam.
        for roe, roic, expected in ((12, 96, True), (11, 119, False), (15, 95, False), (0, 0, False)):
            with self.subTest(roe=roe, roic=roic), redirect_stderr(StringIO()) as log:
                ready = refresh._covers_new_year(
                    previous, batch('roe', 0, roe), batch('roic', 0, roic), 2025, 2026,
                )
                self.assertIs(ready, expected)
                self.assertEqual('em espera' in log.getvalue(), not expected)

    def test_rejects_drift_from_the_published_source_or_sector_before_acquiring_dfp(self):
        for key, value in (('sha256', '0' * 64), ('sector', 'Outro setor'), ('version', 3)):
            with self.subTest(field=key), patch.object(refresh, 'acquire_archive') as acquire:
                reference = deepcopy(self.reference)
                target = {
                    'sha256': reference['archives'][0],
                    'sector': reference['companies'][0],
                    'version': reference['companies'][1]['classification'],
                }[key]
                target[key] = value
                with self.assertRaisesRegex(ValueError, 'diverge da fonte e dos setores publicados'):
                    refresh.refresh_annual_snapshots(
                        DIRECTORY, self.previous, self.base, selection_fca=reference,
                        target_year=2026, offline=False,
                    )
                acquire.assert_not_called()

    def test_does_not_allow_the_published_window_to_regress(self):
        with self.assertRaisesRegex(ValueError, 'anterior'):
            refresh.refresh_annual_snapshots(
                DIRECTORY, self.previous, self.base, selection_fca=self.reference,
                target_year=2024, offline=True,
            )


if __name__ == '__main__':
    unittest.main()
