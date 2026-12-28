"""Looked at AFTER the test was opened (RESULT.md). The mix, not used: 50 F and above liquid 10, below it the page's liquid 5; or a flash
within 20 miles of the storm. Describes, tests nothing.   python mixed.py <folder>"""
import importlib.util
import os
import sys

import pandas as pd

spec = importlib.util.spec_from_file_location("way_judge", os.path.join(os.path.dirname(os.path.abspath(__file__)), "judge.py"))
J = importlib.util.module_from_spec(spec)
spec.loader.exec_module(J)
OLD, COLD = "liquid 10 or flash 20 miles from the storm", "liquid 5 or flash 20 miles from the storm"

for half in ("learn", "test"):
    c, e = pd.read_pickle(f"{sys.argv[1]}/cases-{half}.pkl")[:2]
    c = c.assign(real=c.lit | (c.thunder == 1) | c.report | c.warning)
    for named in (False, True):
        q, f = J.part(c, e, (c.kind == "told") & (c.named == named) & c.whole)
        cold, unknown = q.temp < 50, q.temp.isna()
        a, b = J.stays(q, f, OLD), J.stays(q, f, COLD)
        # Where the temperature isn't known, the app keeps the notification.
        mix = pd.Series(a, index=q.index).where(~cold, b) | unknown
        for name, s in (("as tested", pd.Series(a, index=q.index)), ("the mix", mix), ("nothing held back below 50 F, as the app has it", pd.Series(a, index=q.index) | cold | unknown)):
            n = lambda m: f"{int(m.sum())}"
            v = J.score(q, J.Days(q.day), s.to_numpy(bool))
            print(f"{half}, {'named' if named else 'other'} days, {name}: real lost {n(q.real & ~s)} of {n(q.real)}, below 50 F {n(q.real & ~s & cold)} of {n(q.real & cold)} on {q.day[q.real & cold].nunique()} days; "
                  f"false away {n(~q.real & ~s)} of {n(~q.real)}, below 50 F {n(~q.real & ~s & cold)} of {n(~q.real & cold)}. Of 100, by month: lost {J.say(v['lost'])}, below 50 F {J.say(v['lost_cold'])}, false away below 50 F {J.say(v['away_cold'])}, all {J.say(v['away'])}; at 50 F and above lost {J.say(J.Days(q.day).share(~s, (q.real & ~cold)))}, false away {J.say(J.Days(q.day).share(~s, (~q.real & ~cold)))}")
