"""Pruebas de los controles de update.py (sin red).  Uso: python -I -m unittest discover -s model"""
import datetime as dt
import io
import sys
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import update  # noqa: E402


def fake_scan(months, max_date, bad_fields=0):
    return {"rows": sum(months.values()), "bad_fields": bad_fields, "bad_dates": 0,
            "months": months, "max_date": max_date}


def window(end_y, end_m, n=3000, override=None):
    """Meses de la ventana de 36 que termina en end, agrupados por año."""
    end = update.ym(end_y, end_m)
    by_year = {}
    for t in range(end - 35, end + 1):
        y, m = divmod(t, 12)
        by_year.setdefault(y, {})[(y, m + 1)] = (override or {}).get((y, m + 1), n)
    return by_year


class LastMonth(unittest.TestCase):
    def test_last_complete_month(self):
        self.assertEqual(update.last_complete_month(dt.date(2026, 10, 8)), (2026, 9))
        self.assertEqual(update.last_complete_month(dt.date(2026, 10, 31)), (2026, 10))
        self.assertEqual(update.last_complete_month(dt.date(2027, 1, 3)), (2026, 12))
        self.assertEqual(update.last_complete_month(dt.date(2024, 2, 29)), (2024, 2))


class Gates(unittest.TestCase):
    def run_with(self, by_year, max_date, hashes_same=True, bad_fields=0):
        def dl(year, optional=False):
            if year not in by_year:
                return None if optional else {"url": "", "sha256": "x", "bytes": 0, "last_modified": None}
            return {"url": "", "sha256": "same" if hashes_same else "new", "bytes": 1, "last_modified": None}

        def sc(year):
            last = max(by_year)
            return fake_scan(by_year[year], max_date if year == last else dt.date(year, 12, 31), bad_fields)

        huella = {"archivos": {str(y): {"sha256": "same"} for y in range(2023, 2028)}}
        current = {"ventana": {"hasta": "2026-09"}, "distritos": {}}
        with mock.patch.object(update, "download", dl), mock.patch.object(update, "scan", sc), \
                mock.patch.object(update.json, "loads", side_effect=[current, huella]), \
                mock.patch.object(update.Path, "read_text", return_value="{}"):
            out = io.StringIO()
            with redirect_stdout(out):
                code = update.main(["--today", "2026-12-21", "--check"])
            return code, out.getvalue()

    def test_sin_cambios_no_hace_nada(self):
        code, out = self.run_with(window(2026, 9), dt.date(2026, 10, 8))
        self.assertEqual(code, 0)
        self.assertIn('"changed": false', out)

    def test_ventana_no_retrocede(self):
        with self.assertRaisesRegex(update.Blocked, "retrocedería"):
            self.run_with(window(2026, 8), dt.date(2026, 9, 3))

    def test_mes_faltante_bloquea(self):
        w = window(2026, 10)
        del w[2025][(2025, 5)]
        with self.assertRaisesRegex(update.Blocked, "Faltan meses.*2025-05"):
            self.run_with(w, dt.date(2026, 11, 2))

    def test_volumen_anomalo_bloquea(self):
        w = window(2026, 10, override={(2026, 10): 900})   # el último mes casi vacío
        with self.assertRaisesRegex(update.Blocked, "Volumen anómalo.*2026-10"):
            self.run_with(w, dt.date(2026, 11, 2))

    def test_formato_bloquea(self):
        with self.assertRaisesRegex(update.Blocked, "Formato inesperado"):
            self.run_with(window(2026, 10), dt.date(2026, 11, 2), bad_fields=5000)




class Population(unittest.TestCase):
    def test_serie_inec_promedia_los_meses_de_la_ventana(self):
        import models as M
        s = M._series()
        k = "san jose|montes de oca|san pedro"
        want = (3 * s[k][2023] + 12 * s[k][2024] + 12 * s[k][2025] + 9 * s[k][2026]) / 36
        self.assertAlmostEqual(M.pop_series(2026, 9, 36)[k], want)
        self.assertAlmostEqual(M.pop_series(2025, 12, 12)[k], s[k][2025])

    def test_serie_cubre_todos_los_distritos_del_oij(self):
        import models as M
        import panel as pn
        self.assertEqual(set(pn.population_index().key) - set(M._series()), set())


class History(unittest.TestCase):
    def test_trimestres_desde_la_primera_ventana_completa(self):
        import history
        pts = history.points(2026, 9)
        self.assertEqual(pts[0], (2017, 12))
        self.assertEqual(pts[-1], (2026, 9))
        self.assertEqual(len(pts), 36)
        self.assertEqual(history.points(2027, 1)[0], (2018, 1))   # alineado al último mes

    def test_codigos(self):
        import history
        self.assertEqual(history.code("Precaución alta", True), "L")
        self.assertEqual(history.code("Favorable relativo", False), "F")


if __name__ == "__main__":
    unittest.main()
