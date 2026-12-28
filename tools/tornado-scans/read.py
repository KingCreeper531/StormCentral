"""
Reads the scans of a list of jobs (tornado-look/v2/scan.py jobs) and keeps, per look, the network's values as scan.py does, and the
network's input itself as a small cut-out, so nothing has to be fetched again for learning.

  python read.py <jobs.json> <out> <decode.cjs> <tornet-more.onnx> [processes] [at most so many jobs]

<out>/<n>.jsonl    scan.py's rows (key, start, day, up, end, looks), with "at": [begin, length] of the cut-outs in <out>/<n>.bin
<out>/<n>.bin      zlib of looks × 14 × 120 × 240 bytes: 0 is missing, 1 to 255 run evenly over RANGES; the last two channels are 0 or 1
"""
import base64
import glob
import json
import os
import sys
import zlib
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Process

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(1, f"{HERE}/../tornado-look")
sys.path.insert(1, f"{HERE}/../tornado-look/v2")

# DBZ, VEL (m/s), KDP, RHOHV, ZDR, WIDTH; two tilts each.
RANGES = [(-32.0, 80.0), (-76.2, 76.2), (-4.0, 12.0), (0.2, 1.05), (-8.0, 8.0), (0.0, 20.0)]


def pack(x):
    out = np.zeros(x.shape, np.uint8)
    for c, (lo, hi) in enumerate(RANGES):
        v = x[:, 2 * c : 2 * c + 2]
        with np.errstate(invalid="ignore"):
            out[:, 2 * c : 2 * c + 2] = np.where(np.isnan(v), 0, 1 + np.round((np.clip(np.nan_to_num(v), lo, hi) - lo) / (hi - lo) * 254))
    out[:, 12:] = np.nan_to_num(x[:, 12:]) > 0
    return zlib.compress(out.tobytes(), 1)


def unpack(b):
    q = np.frombuffer(zlib.decompress(b), np.uint8).reshape(-1, 14, 120, 240)
    x = q.astype(np.float32)
    for c, (lo, hi) in enumerate(RANGES):
        v = q[:, 2 * c : 2 * c + 2]
        x[:, 2 * c : 2 * c + 2] = np.where(v == 0, np.nan, lo + (v.astype(np.float32) - 1) / 254 * (hi - lo))
    return x


def work(js, out, decoder_js, model, ahead=10):
    import onnxruntime as ort
    import radar
    import scan
    from network import coordinates, scale

    o = ort.SessionOptions()
    o.intra_op_num_threads = o.inter_op_num_threads = 1
    net = ort.InferenceSession(model, o, providers=["CPUExecutionProvider"])
    dec = radar.Decoder(decoder_js)
    code = lambda a: base64.b64encode(np.asarray(a, "<f2").tobytes()).decode()
    with ThreadPoolExecutor(ahead) as ex, open(out + ".jsonl", "a") as f, open(out + ".bin", "ab") as cut:
        it, waiting = iter(js), []

        def more():
            while len(waiting) < ahead and (j := next(it, None)):
                waiting.append((j, ex.submit(radar.fetch, j["key"], j["kdp"], j["vel"])))

        more()
        while waiting:
            j, fut = waiting.pop(0)
            more()
            row = {k: j[k] for k in ("key", "start", "day", "up")}
            try:
                buf, kdp, vel = fut.result()
                if buf is None:
                    raise ValueError("no file")
                cells = j["cells"]
                info, data, row["end"] = scan.decode(dec, j["key"], buf, kdp, [(c[1], c[2]) for c in cells], vel)
                if data is None or not all(info.get("guided") or [0]):
                    raise ValueError(info.get("why") or "no velocity guide")
                looks = []
                for i in range(0, len(cells), 8):
                    c = cells[i : i + 8]
                    logit, maps, inner = net.run(["logit", "heatmap", "head1_r"], {"x": scale(data[i : i + 8]), "coordinates": np.stack([coordinates(q[2] - 30000) for q in c])})
                    for q, z, m, (v, a, b, h) in zip(c, logit[:, 0], maps[:, 0], scan.near(maps[:, 0], inner, c)):
                        looks.append([q[0], q[1], q[2], round(float(z), 3), round(v, 3), a, b, code(m), code(h)])
                b = pack(data)
                row["at"] = [cut.tell(), len(b)]
                cut.write(b)
                cut.flush()
                row["looks"] = looks
            except Exception as e:  # one broken file mustn't stop the rest
                row["why"] = f"{type(e).__name__}: {e}"[:120]
                if dec.p.poll() is not None:
                    dec = radar.Decoder(decoder_js)
            f.write(json.dumps(row) + "\n")
            f.flush()
    dec.close()


if __name__ == "__main__":
    src, out, script, model, *n = sys.argv[1:]
    os.makedirs(out, exist_ok=True)
    js, n, most = json.load(open(src)), int(n[0]) if n else 4, int(n[1]) if len(n) > 1 else None
    done = {(r["key"], r["day"]) for f in glob.glob(f"{out}/*.jsonl") for l in open(f) if l.endswith("\n") for r in [json.loads(l)]}
    js = [j for j in js if (j["key"], j["day"]) not in done]
    if most:  # evenly over the list, to try it out
        js = js[:: max(1, len(js) // most)][:most]
    ps = [Process(target=work, args=(js[i::n], f"{out}/{i}", script, model)) for i in range(n)]
    [p.start() for p in ps]
    [p.join() for p in ps]
    print("read", len(js))
