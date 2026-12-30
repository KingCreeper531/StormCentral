"""What the shadow run keeps, what it never may, and when it says something. No network. usage: python -m unittest test_shadow"""
import contextlib, datetime as dt, io, json, os, tempfile, unittest
from unittest import mock
import numpy as np, shadow

GOOD = {l: np.full(3, l / 10) for l in shadow.LEADS}


class Daily(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory(); self.addCleanup(t.cleanup); self.data = t.name

    def go(self, when, *answers, version=True):
        """One start at that time; `answers`: what each attempt gives, in the order they're made. -> exit code, what was printed, the days attempted"""
        asked, left, said = [], list(answers), io.StringIO()
        def attempt(day, J): asked.append(str(day)); return left.pop(0) if left else (GOOD, 0)
        with mock.patch.object(shadow, "attempt", attempt), mock.patch.object(shadow, "version", lambda d: version), contextlib.redirect_stdout(said):
            code = shadow.daily(self.data, {}, when)
        return code, said.getvalue(), asked

    def file(self, day, folder="runs"):
        f = f"{self.data}/{folder}/{day}.json"
        return json.load(open(f)) if os.path.exists(f) else None

    at = staticmethod(lambda m, d, h=6, y=2027: dt.datetime(y, m, d, h, 20, tzinfo=dt.timezone.utc))

    def clock(self, h):
        """The hour the attempt ends at, which decides between late and missing."""
        real = dt.datetime
        class Fixed(real):
            @classmethod
            def now(cls, tz=None): return real(2027, 2, 10, h, 30, tzinfo=tz)
        return mock.patch.object(shadow.dt, "datetime", Fixed)

    def test_never_before_february(self):
        with self.assertRaises(SystemExit): self.go(self.at(1, 31))
        self.assertEqual(os.listdir(self.data), [])

    def test_a_day_of_february_keeps_checksums_and_no_chance(self):
        code, said, asked = self.go(self.at(2, 1))
        self.assertEqual((code, asked), (0, ["2027-02-01"]))
        r = self.file("2027-02-01")
        self.assertEqual(set(r["seal"]), {"2", "3", "4", "5", "6", "7"})
        self.assertNotIn("0.2", json.dumps(r) + said)
        self.assertIsNone(self.file("2027-02-01", "chances"))

    def test_chances_are_kept_by_the_forecast_day(self):
        self.go(self.at(2, 26), (GOOD, 0), (GOOD, 0))
        self.assertEqual(self.file("2027-02-26", "chances")["days"], {"4": "2027-03-01", "5": "2027-03-02", "6": "2027-03-03", "7": "2027-03-04"})
        self.go(self.at(8, 28), (GOOD, 0), (GOOD, 0))
        self.assertEqual(list(self.file("2027-08-28", "chances")["days"].values()), ["2027-08-29", "2027-08-30", "2027-08-31"])

    def test_yesterday_is_worked_out_again(self):
        self.go(self.at(2, 1)); code, _, asked = self.go(self.at(2, 2))
        self.assertEqual((code, asked), (0, ["2027-02-01", "2027-02-02"]))
        self.assertTrue(all(self.file("2027-02-01")["again"]["same"].values()))
        self.assertEqual(self.go(self.at(2, 2, 7))[2], [])

    def test_a_difference_is_said(self):
        self.go(self.at(2, 1)); other = {**GOOD, 5: GOOD[5] + 1e-4}
        code, said, _ = self.go(self.at(2, 2), (other, 0))
        self.assertEqual(code, 1); self.assertIn("days [5]", said); self.assertEqual(self.file("2027-02-02")["complete"], True)
        self.assertEqual(self.go(self.at(2, 2, 7))[0], 0)

    def test_late_is_tried_again_and_missing_is_said(self):
        with self.clock(6): code, _, _ = self.go(self.at(2, 1), (None, "maps didn't load"))
        self.assertEqual(code, 0)
        with self.clock(8): code, said, _ = self.go(self.at(2, 1, 8), (None, "maps didn't load"))
        self.assertEqual(code, 1); self.assertIn("missing: maps didn't load", said); self.assertEqual(self.file("2027-02-01")["tries"], 2)
        code, _, _ = self.go(self.at(2, 2), (GOOD, 0), (GOOD, 0))
        self.assertEqual((code, self.file("2027-02-01")["complete"], self.file("2027-02-01")["again"]["same"]), (0, False, None))

    def test_a_day_without_a_start_is_said(self):
        self.go(self.at(2, 1)); code, said, _ = self.go(self.at(2, 3))
        self.assertEqual(code, 1); self.assertIn("no job was started", said)

    def test_a_new_ensemble_is_said(self):
        code, said, _ = self.go(self.at(2, 1), version=False)
        self.assertEqual(code, 1); self.assertIn("has NOAA changed it", said)

    def test_only_counted_months_can_be_tried(self):
        for d in ("2026-02-28", "2026-08-25", "2026-11-20", "2025-06-01"):
            with self.assertRaises(SystemExit): shadow.tried([d], {})


if __name__ == "__main__": unittest.main()
