"""Before any jump is looked at: the usual rotation of a rotating storm at its tornado, from the open days. Goes into frozen.json."""
import json
import numpy as np
import sets as S

v, n, k = [], 0, 0
for d in S.days("open"):
    o, t = S.load(d["day"])
    gs = S.groups(o)
    for i, T, ef in S.firsts(t, S.line(o)):
        w = S.window(gs[i], T)
        n += 1
        if len(w) >= 10 and w.p98ll.max() >= S.STRONG and w.judged.sum() >= 10:
            v.append(w.p98ll.values[-5:].max())
            k += w.p98ll.max() >= S.VERY
print("tornadoes", n, "rotating and judged", len(v), "strongly", k, "quartiles", np.quantile(v, [0.25, 0.5, 0.75]))
json.dump({"usual_rotation_at_tornado": float(np.median(v)), "from_tornadoes": len(v), "open_days": len(S.days("open"))}, open(f"{S.HERE}/frozen.json", "w"), indent=1)
