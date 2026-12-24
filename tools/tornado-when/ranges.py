"""Ranges for the sorting of step 0 (140 choosing days): blocks of 5 days drawn again, 10,000 times."""
import contextlib
import io

import numpy as np

with contextlib.redirect_stdout(io.StringIO()):
    import more as R
    import tries as T
ds, m = R.C.days(), R.m
w = T.draws(ds)
per = lambda k: np.array([(k & (m.day == d)).sum() for d in ds], float)
wrong = ~m.ok
near = wrong & (m.group != "nothing near")
marks = per(m.ok | wrong)


def say(name, k, of):
    a, b = per(k), per(of)
    n, s = w @ a, 100 * (w @ a) / (w @ b)
    q = lambda x: "{:.0f} to {:.0f}".format(*np.percentile(x, [5, 95]))
    print(f"{name}: {a.sum():.0f} [90% {q(n)}] of {b.sum():.0f}, {100 * a.sum() / b.sum():.0f} of 100 [{q(s)}]")


every = m.ok | wrong
say("right", m.ok, every)
say("wrong, tornado within 25 km and 60 minutes", near, wrong)
for g in ("time only", "place only", "both", "nothing near"):
    say(f"  {g}", wrong & (m.group == g), wrong)
say("  time only, over already", wrong & m.over, wrong)
say("wrong, could be mended knowing the future", wrong & m.reach, wrong)
say("right if all of those were mended", m.ok | (wrong & m.reach), every)
