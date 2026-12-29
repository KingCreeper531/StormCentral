"""
An outside clock (RFC 3161): every ten minutes, always at the same rhythm, one public service signs the newest checksums of both chains.

  python stamps.py try <service> <folder>    one single request over a made-up text, for the server's first set-up
  python stamps.py check <stamps folder>     every answer: does it fit its text (the services' signatures are checked with openssl, see README)

The rhythm follows the clock alone, never a storm or a mark. A service gets a SHA-256 and nothing else. The text it stands for, the question
and the answer are kept: <folder>/<day>/<time>-<service>.txt, .tsq and .tsr. A service that refuses or is silent is skipped and noted in
<folder>/missed.csv (time, service, kind). It isn't asked again before its next turn, and no other is asked in its place.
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
# freeTSA's usage page allows one request a second for each address. Sectigo asks scripts for 15 seconds between two; it is still to be tried
# from the server and its page to be read. Which ones are used stands in the registration ("stamps").
SERVICES = {"freetsa": "https://freetsa.org/tsr", "sectigo": "http://timestamp.sectigo.com"}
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


def one(folder, text, now, who):
    """One request to one service. Returns "" or the kind of the failure, which is noted."""
    import requests

    at, q = dt.datetime.fromtimestamp(now, dt.timezone.utc), question(text, secrets.randbits(63))
    d, wrong, raw = f"{folder}/{at:%Y-%m-%d}", "", b""
    os.makedirs(d, exist_ok=True)
    try:
        r = requests.post(SERVICES[who], data=q, headers={"Content-Type": "application/timestamp-query"}, timeout=20)
        raw = r.content
        if r.status_code != 200:
            wrong = f"status {r.status_code}"
        elif not granted(raw) or hashlib.sha256(text).digest() not in raw:
            wrong = "not a stamp for this text"
    except Exception as e:
        wrong = type(e).__name__
    if wrong:
        with open(f"{folder}/missed.csv", "a") as o:
            o.write(f"{at:%Y-%m-%dT%H:%M:%SZ},{who},{wrong}\n")
        return wrong
    for end, x in (("txt", text), ("tsq", q), ("tsr", raw)):
        with open(f"{d}/{at:%Y%m%dT%H%M%SZ}-{who}.{end}", "xb") as o:
            o.write(x)
    return ""


def start(folder, names, heads, end):
    """In a thread of its own: at every full ten minutes, the services in turn; one alone at every second."""

    def run():
        while not end.wait(EVERY_S - time.time() % EVERY_S):
            k = int((time.time() + 5) // EVERY_S)
            if len(names) == 1 and k % 2:
                continue
            try:
                text = "".join(f"version {k}, file {n}, {last}\n" for k, (n, last) in sorted(heads().items())).encode()
                one(folder, text, time.time(), names[k % len(names)])
            except Exception:
                pass

    threading.Thread(target=run, daemon=True).start()


if __name__ == "__main__":
    if sys.argv[1] == "try":
        wrong = one(sys.argv[3], b"a first try, no weather in it\n", time.time(), sys.argv[2])
        print(sys.argv[2], wrong or "gave a stamp")
        sys.exit(bool(wrong))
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
