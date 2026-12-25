"""Every tornado and flash flood warning and update since 2007 with the word emergency, from Iowa State's text archive. One request at a time, kept on disk."""
import os, sys, time
import requests
B = "https://mesonet.agron.iastate.edu/cgi-bin/afos/retrieve.py"
s = requests.Session(); s.headers["User-Agent"] = "Mozilla/5.0 (compatible; weather-text-research)"
n = 0
for y in range(2007, 2027):
    for a, b in ((f"{y}-01-01", f"{y}-07-01"), (f"{y}-07-01", f"{y+1}-01-01")):
        for pil in ("TOR", "SVS", "FFW", "FFS"):
            for w in ("MERG", "merg"):
                f = f"raw/{pil}-{w}-{a}.txt"
                if os.path.exists(f): continue
                for k in range(6):
                    try:
                        r = s.get(B, params=dict(fmt="text", limit=9999, order="asc", pil=pil, matches=w, sdate=a + "T00:00Z", edate=b + "T00:00Z"), timeout=300)
                        if r.status_code == 200 or (r.status_code == 404): break
                    except requests.RequestException as e: print("again", f, type(e).__name__, flush=True)
                    time.sleep(60 * (k + 1))
                else: sys.exit("gave up at " + f)
                c = r.content.count(b"\x01")
                if c >= 9999: sys.exit("limit reached: " + f)
                open(f + ".part", "wb").write(r.content); os.rename(f + ".part", f)
                n += 1; print(f, r.status_code, c, len(r.content), "" if c else r.content[:80], flush=True)
                time.sleep(4)
print("done", n)
