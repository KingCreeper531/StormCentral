"""Yes, no or undecided, worked out from a result file alone, by the rules in PLAN.md. verdict.py FILE"""
import json
import sys

HOLM = 0.05


def holm(p):
    """Which p hold against 0.05 after Holm's correction."""
    ok, out = True, {}
    for i, k in enumerate(sorted(p, key=p.get)):
        ok = ok and p[k] <= HOLM / (len(p) - i)
        out[k] = ok
    return out


def verdict(r):
    A, B, C, D, C1 = r["A"], r["B"], r["C"], r["D"], r["C, without the biggest day"]
    g = "rotation and jump minus stronger rotation, as many marks"
    main = {"A": A["beside rotation"], "B": B["own half hours"], "D": D["beside ProbTor"]}
    h = holm({k: v["p"] for k, v in main.items()} | {"C": C[g][3]})
    out = {}
    for k, m, x in (("A", main["A"], A), ("B", main["B"], B), ("D", main["D"], D)):
        yes = {"p below 0.05 after Holm": h[k], "odds ratio 1.3 or more": m["or"] >= 1.3, "range above 1 without the biggest day": x["without the biggest day"]["lo"] > 1,
               "larger than for the fake tornadoes": x["real over fake"][1] > 1}
        if k == "A":
            yes["larger than for the look-alikes"] = x["real over look-alikes"][1] > 1
        out[k] = {"number": [m["or"], m["lo"], m["hi"]], "for yes": yes, "for no": {"whole range below 1.5": m["hi"] < 1.5}, "less often": h[k] and m["hi"] < 1}
    out["C"] = {"number": C[g][:3], "for yes": {"p below 0.05 after Holm": h["C"], "gain of 1 of 100 or more": C[g][0] >= 1, "whole range above 0": C[g][1] > 0, "whole range above 0 without the biggest day": C1[g][1] > 0},
                "for no": {"whole range below 1 of 100": C[g][2] < 1}, "less often": h["C"] and C[g][2] < 0}
    for v in out.values():
        v["answer"] = "yes" if all(v["for yes"].values()) else "no" if all(v["for no"].values()) else "undecided"
    w = {"A is a yes": out["A"]["answer"] == "yes", "holds beside the flash rate": A["beside rotation and flash rate"]["lo"] > 1, "the same over the look-alikes": A["real over look-alikes, beside flash rate"][1] > 1}
    return out, w


if __name__ == "__main__":
    r = json.load(open(sys.argv[1]))
    out, w = verdict(r)
    a, b = r["jump before the tornado, of 100"], r["jump in the other rotating storms, of 100"]
    print(f"Before {a:.0f} of 100 tornadoes there was a jump, before {100 - a:.0f} there was none. Other rotating storms at the same minutes: {b:.0f} of 100.\n")
    for k in "ABCD":
        v = out[k]
        print(f"{k}: {v['answer'].upper()}   {v['number'][0]:.2f} ({v['number'][1]:.2f} to {v['number'][2]:.2f})" + ("   LESS OFTEN" if v["less often"] else ""))
        for t in ("for yes", "for no"):
            for c, ok in v[t].items():
                print(f"   {t}: {c}: {'holds' if ok else 'FAILS'}")
    print(f"\n\"The jump itself\": {'may be said' if all(w.values()) else 'may NOT be said, only: storms with much or growing lightning'}")
    for c, ok in w.items():
        print(f"   {c}: {'holds' if ok else 'FAILS'}")
    print("\nAlways beside it:")
    x = r["A"]["real over look-alikes"]
    print(f"   A over the look-alikes: {x[0]:.2f} ({x[1]:.2f} to {x[2]:.2f}). With no effect of the jump at all A still measures about 1.19.")
    for t in ("east of 95 W", "west of 95 W"):
        x = r["checks of A"][t]
        print(f"   A {t}: {x['or']:.2f} ({x['lo']:.2f} to {x['hi']:.2f}), {x['sets']} tornadoes")
    for t in ("rotation and jump", "stronger rotation, as many marks", "ProbTor, as many marks"):
        x = r["C"][t]["right of 100"]
        print(f"   right of 100, {t}: {x[0]:.1f} ({x[1]:.1f} to {x[2]:.1f})")
