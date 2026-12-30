"""What the shadow run keeps, what it never may, and when it says something. No network. usage: python -m unittest test_shadow"""
import contextlib, datetime as dt, io, json, os, shutil, tempfile, unittest
from unittest import mock
import numpy as np, shadow

GOOD = {l: np.full(3, l / 10) for l in shadow.LEADS}


class Daily(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory(); self.addCleanup(t.cleanup); self.data = t.name

    def go(self, when, *answers, version=[], archive=None):
        """One start at that time; `answers`: what each attempt gives, in the order they're made. -> exit code, what was printed, the days attempted"""
        asked, left, said = [], list(answers), io.StringIO()
        def attempt(day, J): asked.append(str(day)); return left.pop(0) if left else (GOOD, 0)
        with mock.patch.object(shadow, "attempt", attempt), mock.patch.object(shadow, "version", lambda d: version), mock.patch.object(shadow, "there", lambda d: archive), contextlib.redirect_stdout(said):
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
        self.assertEqual((code, asked), (0, ["2027-02-02", "2027-02-01"]))
        self.assertTrue(all(self.file("2027-02-01")["again"]["same"].values()))
        self.assertEqual(self.go(self.at(2, 2, 7))[2], [])

    def test_a_difference_is_worked_out_a_third_time(self):
        self.go(self.at(2, 1)); other = {**GOOD, 5: GOOD[5] + 1e-4}
        code, said, asked = self.go(self.at(2, 2), (GOOD, 0), (other, 0), (GOOD, 0))
        self.assertEqual((code, asked), (1, ["2027-02-02", "2027-02-01", "2027-02-01"]))
        self.assertIn("days 5; the third time: {'5': 'as the first'}, at most 100 millionths", said)
        self.assertEqual(self.file("2027-02-01")["again"]["same"]["5"], False)
        self.assertEqual(self.go(self.at(2, 2, 7))[::2], (0, []))

    def test_late_is_tried_again_and_missing_is_said(self):
        with self.clock(6): code, _, _ = self.go(self.at(2, 1), (None, "maps didn't load"))
        self.assertEqual(code, 0)
        with self.clock(8): code, said, _ = self.go(self.at(2, 1, 8), (None, "maps didn't load"))
        self.assertEqual(code, 1); self.assertIn("missing: maps didn't load", said); self.assertEqual(self.file("2027-02-01")["tries"], 2)
        code, _, _ = self.go(self.at(2, 2))
        self.assertEqual((code, self.file("2027-02-01")["complete"], self.file("2027-02-01")["again"]["same"]), (0, False, None))

    def test_the_second_time_is_tried_until_it_comes(self):
        self.go(self.at(2, 1)); lost = (None, "one lost connection")
        with self.clock(6): self.assertEqual(self.go(self.at(2, 2), (GOOD, 0), lost)[0], 0)
        with self.clock(8): code, said, asked = self.go(self.at(2, 2, 8), lost)
        self.assertEqual((code, asked), (1, ["2027-02-01"])); self.assertIn("2027-02-01 still couldn't be worked out a second time", said)
        self.assertEqual(self.go(self.at(2, 3))[2], ["2027-02-03", "2027-02-01", "2027-02-02"])
        self.assertTrue(all(self.file("2027-02-01")["again"]["same"].values()))

    def test_every_day_without_a_start_is_said(self):
        self.go(self.at(2, 1)); code, said, asked = self.go(self.at(2, 5))
        self.assertEqual((code, asked), (1, ["2027-02-05", "2027-02-01", "2027-02-02", "2027-02-03", "2027-02-04"]))
        for d in ("02", "03", "04"): self.assertIn(f"2027-02-{d}: no job was started", said); self.assertEqual(self.file(f"2027-02-{d}")["tries"], 0)
        self.assertEqual(self.go(self.at(2, 5, 7))[0], 0)

    def test_what_is_kept_fits_its_seal(self):
        near = {**GOOD, 7: np.array([0.1496, 0.15, 0.1500004])}
        self.go(self.at(3, 1), (near, 0))
        kept = self.file("2027-03-01", "chances")["chances"]
        self.assertEqual(kept["7"], [149600, 150000, 150000])
        self.assertEqual({l: shadow.sha(np.array(v, "<i4").tobytes()) for l, v in kept.items()}, self.file("2027-03-01")["seal"])

    def days(self, *kinds):
        """Files of one day each from February 1 on, and what clean() says of them: c clean, o ours, n not in the archive, s without a second time, d different"""
        for f in os.listdir(self.data): shutil.rmtree(f"{self.data}/{f}")
        os.mkdir(f"{self.data}/runs")
        good, bad = dict(complete=True, same={"2": True}), dict(complete=False, why="x")
        what = dict(c=(True, good), o=(False, {**bad, "archive": None}), l=(False, dict(complete=True, same=None)), n=(False, {**bad, "archive": False}), s=(True, {**bad, "archive": True}), d=(True, dict(complete=True, same={"2": False})))
        for i, k in enumerate("".join(kinds)):
            d = dt.date(2027, 2, 1) + dt.timedelta(i)
            with open(f"{self.data}/runs/{d}.json", "w") as f: json.dump(dict(run=str(d), complete=what[k][0], again=what[k][1]), f)
        b = io.StringIO()
        with contextlib.redirect_stdout(b): code = shadow.clean(self.data)
        return code == 0

    def test_28_clean_days(self):
        yes = ("c" * 28, "c" * 24 + "nnnn"[:3] + "nc", "oo" + "c" * 26, "ol" + "nn" + "c" * 24, "ooo" + "c" * 40, "d" + "c" * 28, "s" + "c" * 28)
        no = ("", "c" * 27, "o" * 29, "n" * 29, "n" * 5 + "c" * 23, "ooo" + "c" * 25, "olo" + "c" * 25, "d" + "c" * 27, "s" + "c" * 27, "c" * 20 + "d" + "c" * 20)
        for k in yes: self.assertTrue(self.days(k), k)
        for k in no: self.assertFalse(self.days(k), k)

    def test_29_days_on_which_nothing_worked_are_not_clean(self):
        for k in range(29): self.go(self.at(2, 1) + dt.timedelta(k), *[(None, "URLError")] * 12)
        with contextlib.redirect_stdout(io.StringIO()): self.assertEqual(shadow.clean(self.data), 1)

    def test_the_last_days_second_time_is_waited_for(self):
        for k in range(28): self.go(self.at(2, 1) + dt.timedelta(k))
        with contextlib.redirect_stdout(io.StringIO()): self.assertEqual(shadow.clean(self.data), 1)
        self.go(self.at(3, 1))
        with contextlib.redirect_stdout(io.StringIO()): self.assertEqual(shadow.clean(self.data), 0)

    def test_whether_the_archive_has_it(self):
        gone = shadow.urllib.error.HTTPError("u", 404, "", {}, None); refused = shadow.urllib.error.HTTPError("u", 503, "", {}, None)
        for answer, is_ in ((gone, False), (refused, None), (OSError(), None), (None, True)):
            with mock.patch.object(shadow, "ask", side_effect=answer, return_value=b""): self.assertIs(shadow.there(dt.date(2027, 2, 1)), is_)

    def test_a_new_ensemble_is_said(self):
        code, said, _ = self.go(self.at(2, 1), version=["other fields"])
        self.assertEqual(code, 1); self.assertIn("Has NOAA changed it", said)

    def test_only_counted_months_can_be_tried(self):
        for d in ("2026-02-28", "2026-08-25", "2026-11-20", "2025-06-01"):
            with self.assertRaises(SystemExit): shadow.tried([d], {})


if __name__ == "__main__": unittest.main()
