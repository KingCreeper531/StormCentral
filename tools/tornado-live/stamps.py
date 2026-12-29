"""
An outside clock (RFC 3161): every ten minutes, always at the same rhythm, one public service signs the newest checksums of both chains.

  python stamps.py check <stamps folder>     every answer: does it fit its text (the services' signatures are checked with openssl, see README)

The rhythm follows the clock alone, never a storm or a mark. A service gets a SHA-256 and nothing else. The text it stands for, the question
and the answer are kept: <folder>/<day>/<time>-<service>.txt, .tsq and .tsr.
"""
import datetime as dt
import glob
import hashlib
import os
import secrets
import sys
import threading
import time

EVERY_S = 600
SERVICES = {}  # name → address, filled in when their terms are read and they are tried
SHA256 = bytes.fromhex("0609608648016503040201")  # the object identifier of SHA-256


def der(tag, body):
    n = len(body)
    return bytes([tag]) + (bytes([n]) if n < 128 else bytes([0x80 | (n.bit_length() + 7) // 8]) + n.to_bytes((n.bit_length() + 7) // 8, "big")) + body


def question(text, nonce):
    """TimeStampReq: version 1, SHA-256 of the text, a nonce, and please the certificate too."""
    imprint = der(0x30, der(0x30, SHA256 + b"\x05\x00") + der(0x04, hashlib.sha256(text).digest()))
    return der(0x30, b"\x02\x01\x01" + imprint + der(0x02, nonce.to_bytes(nonce.bit_length() // 8 + 1, "big")) + b"\x01\x01\xff")


def granted(answer):
    """The answer's status is 0 (granted) or 1 (granted with changes)."""
    i = 2 + (answer[1] & 0x7F if answer[1] & 0x80 else 0)
    j = i + 2 + (answer[i + 1] & 0x7F if answer[i + 1] & 0x80 else 0)
    return answer[0] == 0x30 and answer[i] == 0x30 and answer[j : j + 2] == b"\x02\x01" and answer[j + 2] in (0, 1)


def one(folder, heads, now, order):
    """One stamp: the service whose turn it is, and if it fails, the other. Returns the service's name or None."""
    import requests

    at = dt.datetime.fromtimestamp(now, dt.timezone.utc)
    text = "".join(f"version {k}, file {n}, {last}\n" for k, (n, last) in sorted(heads.items())).encode()
    d = f"{folder}/{at:%Y-%m-%d}"
    os.makedirs(d, exist_ok=True)
    for who in order:
        q = question(text, secrets.randbits(63))
        try:
            r = requests.post(SERVICES[who], data=q, headers={"Content-Type": "application/timestamp-query"}, timeout=20)
            if r.status_code != 200 or not granted(r.content) or hashlib.sha256(text).digest() not in r.content:
                continue
        except Exception:
            continue
        for end, raw in (("txt", text), ("tsq", q), ("tsr", r.content)):
            with open(f"{d}/{at:%Y%m%dT%H%M%SZ}-{who}.{end}", "xb") as o:
                o.write(raw)
        return who
    return None


def start(folder, heads, end):
    """In a thread of its own: at every full ten minutes, the services in turn. A stamp that fails is simply missing, and that shows."""

    def run():
        while not end.wait(EVERY_S - time.time() % EVERY_S):
            k, names = int((time.time() + 5) // EVERY_S), list(SERVICES)
            try:
                if names:
                    one(folder, heads(), time.time(), names[k % len(names) :] + names[: k % len(names)])
            except Exception:
                pass

    threading.Thread(target=run, daemon=True).start()


if __name__ == "__main__":
    n = bad = 0
    for f in sorted(glob.glob(f"{sys.argv[2]}/*/*.txt")):
        with open(f, "rb") as i, open(f[:-3] + "tsr", "rb") as j:
            text, raw = i.read(), j.read()
        n += 1
        if not granted(raw) or hashlib.sha256(text).digest() not in raw:
            bad += 1
            print("doesn't fit:", os.path.basename(f))
    print(n, "stamps,", bad, "don't fit")
    sys.exit(bool(bad))
