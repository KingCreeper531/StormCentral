"""Made-up moments with known answers: python test_count.py"""
import contextlib
import io
import json
import os
import tempfile

import numpy as np

import count as C

with tempfile.TemporaryDirectory() as w:
    os.makedirs(f"{w}/came"), os.makedirs(f"{w}/lists")
    t = 1626847440 - 1626847440 % 120
    places = [[40.0, -95.0 + k / 10, "Midwest"] for k in range(6)]
    json.dump({"moments": [{"day": "2021-07-20", "t": t, "set": "A"}], "places": places}, open(f"{w}/drawn.json", "w"))
    s3 = np.full((46, 6), -99, np.int8)
    s3[10:, 0] = 55  # comes at minute 20, told 18
    s3[3:, 1] = 55  # at 6, told 30
    s3[20:, 2] = 40  # only moderate rain, at 40, told 40
    s3[:, 3] = 60  # was here
    s3[15:, 4] = 55  # at 30, not told
    s3[:, 5] = -128  # no radar
    sent = np.full((31, 6), -99, np.int8)
    sent[9:, 0] = 55
    np.savez(f"{w}/came/2021-07-20.npz", s3=s3, s10=s3, sent=sent, base=t)
    line = lambda p, told, k=0: {"m": 0, "p": p, "k": k, "told": told, "radar": "EAX", "lat": 40.0, "lon": -95.5, "dbz": 55}
    json.dump({"rows": [line(0, 18), line(1, 30), line(2, 40), line(3, 5), line(5, 9)], "cells": [1]}, open(f"{w}/said.json", "w"))
    at = "202107200500"
    open(f"{w}/lists/2021-07-20.csv", "w").write("VALID,STORM_ID,NEXRAD,MAX_DBZ,LAT,LON\n202107210540,A1,EAX,55,40.0,-95.5\n202107210540,B1,EAX,55,40.2,-95.5\n202107210550,A1,EAX,55,41.0,-95.5\n")
    r, a = C.load(w, "A")
    assert len(a) == 5 and len(r) == 4 and set(r.kind) == {"alone"}, (len(a), len(r), r.kind)
    x, off, came = C.judged(r, 50)
    assert x.p.tolist() == [0, 1, 2] and off.fillna(99).tolist() == [2, -24, 99] and came.tolist() == [True, True, False]
    x, off, came = C.judged(r, 35)
    assert off.tolist() == [2, -24, 0]
    b = io.StringIO()
    with contextlib.redirect_stdout(b):
        C.main(w, "A")
    b = b.getvalue()
    assert "3 arrivals at 1 moments, 4 places" in b and "| the storm line | 67 " in b and "| the picture moved on | 33 " in b, b
print("all fine")
