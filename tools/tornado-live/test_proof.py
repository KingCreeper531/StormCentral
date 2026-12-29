"""
What of proof.py and stamps.py can be tried without any weather: python test_proof.py   (needs openssl)
The time-stamping service here is made up and lives only in a temporary folder.
"""
import gzip
import http.server
import json
import os
import subprocess
import tempfile
import threading

import marks
import proof
import stamps


def book(d):
    v = "ab" * 32
    b = proof.Book(d, v)
    for t in (1000.0, 1000.4, 1120.0):  # two in one second: the second file gets a later name
        b.write(t, {"storms": []})
    open(f"{d}/live/{v[:12]}/{proof.name(1120)}/19700101T001900Z.json.gz.part", "w").close()  # stopped while writing
    c = proof.Book(d, v)
    assert (c.n, c.last) == (b.n, b.last) and c.n == 3
    c.write(90000.0, {"storms": []})
    q, last = marks.read(marks.Folder(d))
    assert len(q) == 4 and last == c.last, "the chain goes on after a stop"
    f = sorted(x for x, _ in marks.Folder(d).all())[1]
    raw = json.loads(gzip.decompress(open(f, "rb").read()))
    os.remove(f)
    with open(f, "wb") as o:
        o.write(gzip.compress(json.dumps(raw | {"storms": [1]}).encode(), mtime=0))
    try:
        marks.read(marks.Folder(d))
    except SystemExit:
        return "a changed file is found"
    raise AssertionError("a changed file wasn't found")


def stamp(d):
    sh = lambda *a, **k: subprocess.run(["openssl", *a], cwd=d, check=True, capture_output=True, **k)
    with open(f"{d}/c.cnf", "w") as f:
        f.write("[tsa]\ndefault_tsa=t\n[t]\nserial=s\ncrypto_device=builtin\nsigner_cert=c.pem\nsigner_key=k.pem\nsigner_digest=sha256\ndefault_policy=1.2.3.4\ndigests=sha256\naccuracy=secs:1\ness_cert_id_alg=sha256\n[req]\ndistinguished_name=n\n[n]\n[x]\nextendedKeyUsage=critical,timeStamping\n")
    open(f"{d}/s", "w").write("01")
    sh("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "k.pem", "-out", "c.pem", "-days", "2", "-subj", "/CN=made up", "-config", "c.cnf", "-extensions", "x")

    class H(http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            with open(f"{d}/q", "wb") as f:
                f.write(self.rfile.read(int(self.headers["Content-Length"])))
            if self.path == "/broken":
                self.send_response(503)
                self.end_headers()
                return
            sh("ts", "-reply", "-config", "c.cnf", "-queryfile", "q", "-out", "r")
            self.send_response(200)
            self.end_headers()
            self.wfile.write(open(f"{d}/r", "rb").read())

        def log_message(self, *_):
            pass

    s = http.server.HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    os.environ["NO_PROXY"] = "127.0.0.1"
    a = f"http://127.0.0.1:{s.server_port}"
    stamps.SERVICES = {"broken": a + "/broken", "good": a + "/good"}
    text = b"version 1, file 3, aa\n"
    assert stamps.one(f"{d}/stamps", text, 1e9, "broken") == "status 503"
    assert open(f"{d}/stamps/missed.csv").read() == "2001-09-09T01:46:40Z,broken,status 503\n", "a refusal is noted"
    assert not [f for _, _, x in os.walk(f"{d}/stamps") for f in x if "good" in f], "and no other service is asked for it"
    assert stamps.one(f"{d}/stamps", text, 1e9, "good") == ""
    f = f"{d}/stamps/2001-09-09/20010909T014640Z-good"
    out = sh("ts", "-verify", "-data", f + ".txt", "-in", f + ".tsr", "-CAfile", "c.pem")
    assert b"OK" in out.stdout + out.stderr
    assert subprocess.run(["openssl", "ts", "-verify", "-queryfile", f + ".tsq", "-in", f + ".tsr", "-CAfile", "c.pem"], cwd=d, capture_output=True).returncode == 0
    with open(f + ".txt", "a") as o:
        o.write("x")
    assert subprocess.run(["openssl", "ts", "-verify", "-data", f + ".txt", "-in", f + ".tsr", "-CAfile", "c.pem"], cwd=d, capture_output=True).returncode != 0
    return "a stamp fits its text, and only that"


def words():
    for a, b in {"KTLX 1680300000: ValueError: no tilts": "scan ValueError", "started, gap of 40 s": "started", "path 2: ChildProcessError": "path 2 ChildProcessError", "something at 35.1 -97.2": "other", "path 1: KeyError": "path 1 KeyError"}.items():
        assert proof.safe(a) == b, (a, proof.safe(a))
    return "no radar, place or time gets into health.json"


def join():
    import pandas as pd

    one = pd.DataFrame({"t": [1.7e9], "lat": [35.0], "lon": [-97.0], "east": [10.0], "north": [0.0], "score": [0.2], "id": ["7"]})
    j = proof.Join()
    a = j(1.7e9, [("one", one)])
    b = j(1.7e9 + 60, [("two", one.assign(t=1.7e9 + 60, id="9"))])
    both = pd.concat([one] * 2, ignore_index=True)
    c = j(1.7e9 + 120, [("one", both.assign(t=[1.7e9 + 90, 1.7e9 + 90], lon=[-97.0, -90.0], id=["7", "8"]))])
    assert len(a) == len(b) == 1 and len(c) == 2
    assert b.score[0] != proof.Join()(1.7e9 + 60, [("two", one.assign(id="9"))]).score[0], "the neighbour counts"
    return "one row or two, and each beside the other path's"


if __name__ == "__main__":
    for t in (book, stamp):
        with tempfile.TemporaryDirectory() as d:
            print(t(d))
    print(words())
    print(join())
