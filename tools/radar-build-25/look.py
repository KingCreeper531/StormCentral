"""
Which messages do real Level II files hold? For NOAA's Build 25 (from about February 15, 2027): the radars then send a
new message every hour (notice 26-54), and nobody here has seen a real one.

  python3 tools/radar-build-25/look.py KTLX 2027-02-20 00        files that begin in the first 10 minutes after 00 UTC,
                                                                and that hour's _MDM files
  python3 tools/radar-build-25/look.py --file some_V06           a file on disk

Needs only Python. For every type that isn't long known it prints the header, and whether the next message begins at the
frame (2,432 bytes) or at the message's own length. The reader is unknownBytes in src/lib/pro/nexrad/level2.ts: it takes
whichever has a message. If it says "own" or "frame" here, the reader copes. "Neither" with messages left behind it, or a
type up to 18 at its own length, needs a change there. Files ending in _MDM aren't in the app's list; the new message may
come in files like that.
"""
import bz2, collections, re, struct, sys, urllib.request

BUCKET = "https://unidata-nexrad-level2.s3.amazonaws.com/"
OLD = set(range(1, 19)) | {31}


def header(rec, p):
    return struct.unpack(">HBBHHIHH", rec[p + 12 : p + 28]) if p + 28 <= len(rec) else None


def believable(h, day):
    return bool(h and h[0] >= 8 and h[2] and day - 366 <= h[4] <= day + 1 and h[5] < 86_400_000 and (h[0] == 65535 or 1 <= h[7] <= h[6]))


def look(name, b):
    # _MDM files begin with a record, without the volume's 24 bytes: the day is the first message's then.
    bare = b[4:7] == b"BZh"
    day = None if bare else struct.unpack(">I", b[12:16])[0]
    count, pos, number = collections.Counter(), 0 if bare else 24, 0
    print(f"{name}: {len(b):,} bytes, {b[:12]!r}")
    while pos + 4 <= len(b):
        size = abs(struct.unpack(">i", b[pos : pos + 4])[0])
        pos += 4
        if not size or pos + size > len(b):
            break
        rec = bz2.decompress(b[pos : pos + size])
        pos += size
        p = 0
        while (h := header(rec, p)) is not None:
            halfwords, _, kind, _, date, ms, segments, segment = h
            if not halfwords:
                p += 2432
                continue
            count[kind] += 1
            day = day or date
            own = 12 + ((segments << 16 | segment) if halfwords == 65535 else 2 * halfwords)
            step = own if kind in (29, 31) or halfwords == 65535 else 2432
            if kind not in OLD:
                at = {"frame": believable(header(rec, p + 2432), day), "own": believable(header(rec, p + own), day)}
                behind = " and ".join(k for k, v in at.items() if v) or "neither"
                print(f"  type {kind}: record {number} of {len(rec):,} bytes, at {p:,}, {own:,} bytes long, day {date - day:+}, {ms} ms, segment {segment} of {segments}; next message at: {behind}; {len(rec) - p - own:,} bytes behind it")
                if at["own"] and not at["frame"] or own > 2432 and not at["frame"]:
                    step = own
            p += max(28, step)
        number += 1
    print("  types:", dict(sorted(count.items())))


def main(args):
    if args[:1] == ["--file"]:
        for f in args[1:]:
            look(f, open(f, "rb").read())
        return
    site, date, hour = args
    prefix = f"{date.replace('-', '/')}/{site}/{site}{date.replace('-', '')}_{hour}"
    listing = urllib.request.urlopen(f"{BUCKET}?list-type=2&prefix={prefix}", timeout=30).read().decode()
    names = [k for k in re.findall(r"<Key>([^<]+)</Key>", listing) if k.endswith("_MDM") or re.search(r"_\d\d0\d\d\d_V", k)]
    print(f"{len(names)} files" if names else "No files: is the radar on, and the day right?")
    for k in names:
        try:
            look(k, urllib.request.urlopen(BUCKET + k, timeout=60).read())
        except (OSError, ValueError, struct.error) as e:
            print(f"{k}: can't be read ({e})")


if __name__ == "__main__":
    main(sys.argv[1:]) if len(sys.argv) > 2 else print(__doc__)
