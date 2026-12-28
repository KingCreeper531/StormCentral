"""What the reader's two stricter rules do to the counts (RESULT.md): hail that isn't known, and rotation of any rank, keep the storm a storm.
Days already opened: describes, tests nothing.   python stricter.py <folder>"""
import importlib.util
import os
import sys

import pandas as pd

spec = importlib.util.spec_from_file_location("way_judge", os.path.join(os.path.dirname(os.path.abspath(__file__)), "judge.py"))
J = importlib.util.module_from_spec(spec)
spec.loader.exec_module(J)
PAGE, PHONE = "liquid 5 or 50 F or flash 20 miles from the storm", "liquid 10 or flash 20 miles from the storm"

for half in ("learn", "test"):
    c, e = pd.read_pickle(f"{sys.argv[1]}/cases-{half}.pkl")[:2]
    c = c.assign(real=c.lit | (c.thunder == 1) | c.report | c.warning)
    for kind in ("lines", "told"):
        for named in (False, True):
            q, f = J.part(c, e, (c.kind == kind) & (c.named == named) & c.whole)
            by = lambda m: m.groupby(f.n).any().reindex(range(len(q))).fillna(True).to_numpy(bool)
            base = J.stays(q, f, PAGE if kind == "lines" else PHONE) | (kind == "told") & (q.temp < 50).to_numpy()
            hail, spin = by(f.hail.isna() | f.posh.isna()), by(f.meso.fillna(0) > 0)
            for name, s in (("as it is", base), ("unknown hail", base | hail), ("any rotation", base | spin), ("both", base | hail | spin)):
                v = J.score(q, J.Days(q.day), s)
                print(f"{half}, {'page' if kind == 'lines' else 'phone, 50 F and up'}, {'named' if named else 'other'} days, {name}: real lost {int((q.real & ~s).sum())} of {int(q.real.sum())} ({J.say(v['lost'])}), false away {int((~q.real & ~s).sum())} of {int((~q.real).sum())} (all {J.say(v['away'])}; below 50 F {J.say(v['away_cold'])})")
