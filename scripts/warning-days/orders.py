"""Two states of the app over the same days: python orders.py <old.json> <new.json>. What the widget names, what is told first, what has no notification of its own."""
import collections
import json
import sys

NOW = {"Tornado Warning", "Flash Flood Warning", "Severe Thunderstorm Warning", "Extreme Wind Warning"}
old, new = (json.load(open(f)) for f in sys.argv[1:3])
name = lambda a: a and a[0] + (" (%s)" % a[1] if a[1] else "")
swaps, later, head = collections.Counter(), collections.Counter(), collections.Counter()
A, B = ({(w[0], w[1]): w for w in x["widgets"]} for x in (old, new))
for k in sorted(set(A) | set(B)):
    a, b = A[k], B[k]
    assert a[5] == b[5] or sorted(map(str, a[5])) == sorted(map(str, b[5]))
    if a[3] != b[3]:
        head["the page's head differs"] += 1
    head["widget is the page's head, old"] += bool(a[2] and a[3] and a[2][0].split()[0] == a[3][0].split()[0])
    head["widget is the page's head, new"] += bool(b[2] and b[3] and b[2][0].split()[0] == b[3][0].split()[0])
    head["lists with a head"] += bool(b[3])
    if a[2] != b[2]:
        swaps[f"{a[2][0]} -> {b[2][0]}"] += 1
        if a[2][1] == "now" and b[2][1] == "later":
            later[f"{a[2][0]} -> {b[2][0]}, at {k}"] += 1
print(dict(head))
print("the widget names another one:", sum(swaps.values()), *("  %4d %s" % (n, s) for s, n in swaps.most_common()), sep="\n")
print("one that holds gave way to one still to begin:", sum(later.values()), *later.items(), sep="\n")
order, moved, rest, count = collections.Counter(), collections.Counter(), collections.Counter(), collections.Counter()
T, U = ({(x[0], x[1]): x for x in y["told"]} for y in (old, new))
count["checks with news, old and new"] = f"{len(T)} {len(U)}"
event = lambda t: t.split(": ")[0]
for k in sorted(set(T) | set(U)):
    if k not in T or k not in U:
        count["checks only in one"] += 1
        continue
    a, b = T[k][2], U[k][2]
    ta, tb = [x[0] for x in a], [x[0] for x in b]
    more = lambda t: [x for x in t if "more warning" in x]
    count["checks with more than five"] += bool(more(ta))
    if more(ta) != more(tb):
        count["other number in 'more'"] += 1
    if sorted(map(str, a)) != sorted(map(str, b)):
        ca, cb = collections.Counter(ta), collections.Counter(tb)
        for x in (ca - cb).elements():
            if "more" not in x: rest["no longer by itself: " + event(x)] += 1
        for x in (cb - ca).elements():
            if "more" not in x: rest["now by itself: " + event(x)] += 1
        if not more(ta):
            count["the same number, other words or sound"] += 1
    if ta != tb:
        count["checks in another order"] += 1
        begins = {f"{x[0]}: {p}": x[2] for p, l in U[k][3].items() for x in l}
        if ta[0] != tb[0]:
            order[f"{event(ta[0])} -> {event(tb[0])}"] += 1
            if begins.get(ta[0]) == "now" and begins.get(tb[0]) == "later":
                moved[f"first: {ta[0]} -> {tb[0]} at {k}"] += 1
print(dict(count))
print("told first:", *("  %4d %s" % (n, s) for s, n in order.most_common(25)), sep="\n")
print("told first and holds, now behind one still to begin:", sum(moved.values()), *moved.items(), sep="\n")
print("more than five:", *("  %4d %s" % (n, s) for s, n in rest.most_common()), sep="\n")
