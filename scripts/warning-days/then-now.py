"""What the app said then and says now, on the same places: python then-now.py <out-days> <day>...   (<day>-old-?.json, <day>-new-?.json)"""
import collections, datetime as dt, glob, json, re, sys
clock = lambda ms: dt.datetime.fromtimestamp(ms / 1000, dt.timezone.utc).strftime("%d %H:%M")
folder, *days = sys.argv[1:]
for day in days:
    o, n = ([json.load(open(f)) for f in sorted(glob.glob(f"{folder}/{day}-{v}-?.json"))] for v in ("old", "new"))
    print("=====", day)
    # The country's list: the same warnings, ends and tags at each minute?
    d, tags = 0, {}
    for (t, a, u), (_, b, w) in zip(o[0]["list"], n[0]["list"]):
        x, y = {k[0]: k[1:] for k in a}, {k[0]: k[1:] for k in b}
        d += [k[0] for k in a] != [k[0] for k in b] or u != w
        for k in x:
            if k in y and x[k] != y[k]:
                tags.setdefault((k, str(x[k][1]), str(y[k][1])), clock(t))
    print("list: minutes with other warnings or another order", d, "| other tags or ends", len(tags), list(tags.items())[:6])
    S = lambda r: {(t, p): rest for x in r for t, p, *rest in x["states"]}
    a, b = S(o), S(n)
    diff = collections.Counter(); ex = collections.defaultdict(list)
    for k in sorted(set(a) | set(b)):
        if a.get(k) != b.get(k):
            x, y = a.get(k), b.get(k)
            kind = "only then" if y is None else "only now" if x is None else ",".join(m for m, i, j in zip(("kind", "name", "until", "inside", "order", "threat", "none"), x, y) if i != j)
            diff[kind] += 1; ex[kind].append((clock(k[0]), k[1], x, y))
    print("page:", len(a), "states then,", len(b), "now | differ", dict(diff))
    for k, v in ex.items():
        for e in v[:3]: print("    ", k, str(e)[:430])
    N = lambda r: {(p, t, title): (i, body) for x in r for t, p, i, title, body in x["notes"]}
    a, b = N(o), N(n)
    print("notifications:", len(a), "then,", len(b), "now | gone", len(set(a) - set(b)), "| new", len(set(b) - set(a)), "| other words", sum(a[k][1] != b[k][1] for k in set(a) & set(b)))
    for k in sorted(set(a) - set(b))[:8]: print("     GONE", k[0], clock(k[1]), k[2], "|", a[k][1][:160], "| now at that place", [(clock(t), ti) for (p, t, ti) in sorted(b) if p == k[0] and abs(t - k[1]) < 36e5][:4])
    for k in sorted(set(b) - set(a))[:8]: print("     NEW", k[0], clock(k[1]), k[2], "|", b[k][1][:200], "| then", [(clock(t), ti) for (p, t, ti) in sorted(a) if p == k[0] and abs(t - k[1]) < 36e5][:4])
    kinds = collections.defaultdict(list)
    for k in set(a) & set(b):
        if a[k][1] != b[k][1]: kinds[re.sub(r":.*", "", k[2])].append((a[k][1], b[k][1]))
    for k, v in sorted(kinds.items()):
        print("     WORDS", k, len(v)); [print("        then:", x[:230].replace("\n", " / "), "\n        now: ", y[:330].replace("\n", " / ")) for x, y in v[:1]]
    P = lambda r: {(t, e, w): (l, nm) for t, e, w, l, nm, *_ in r[0]["push"]}
    a, b = P(o), P(n)
    print("our server's news:", len(a), "then,", len(b), "now | gone", [(clock(k[0]), *k[1:], a[k]) for k in sorted(set(a) - set(b))][:8], "| new", [(clock(k[0]), *k[1:], b[k]) for k in sorted(set(b) - set(a))][:8], "| other level", [(clock(k[0]), *k[1:], a[k], b[k]) for k in sorted(set(a) & set(b)) if a[k] != b[k]][:8])
