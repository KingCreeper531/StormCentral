"""
Messages in the raw radar data that the frozen decoder doesn't know (from about February 15, 2027 the radars' Build 25.0 sends a new one once an hour) are taken
out before it sees them. The decoder passes over them by itself if they have the usual length, or if they say theirs in the long form; a longer one in the short form,
in front of rays or of the scan pattern in the same record, would cost those. A record without an unknown message stays as it is, byte for byte.
"""
import struct

import radar

KNOWN = {*range(19), 29, 31, 32, 33}  # as in the format up to Build 24; all but 29 and 31 come in frames of 2,432 bytes
FRAME, HEAD = 2432, 28


def message(r, p):
    """Its type (0: an empty frame) and the places where the next one can begin, the likeliest first. None: no message begins here."""
    size, kind = struct.unpack_from(">H", r, p + 12)[0], r[p + 15]
    if not size:
        return 0, [FRAME]
    day, ms = struct.unpack_from(">HI", r, p + 18)
    if kind in KNOWN:
        if size == 65535:
            return kind, [12 + struct.unpack_from(">I", r, p + 24)[0]]
        return kind, [12 + 2 * size if kind in (29, 31) else FRAME]
    if size < 8 or not kind or not 10000 < day < 40000 or ms > 86400000:
        return None
    if size == 65535:
        return kind, [12 + struct.unpack_from(">I", r, p + 24)[0]]
    return kind, [FRAME, 12 + 2 * size] if 12 + 2 * size <= FRAME else [12 + 2 * size]


def fits(r, p):
    """Whether a message can begin at p, or the record ends there."""
    if p >= len(r) - HEAD:
        return p <= len(r) or p - len(r) < FRAME
    m = message(r, p)
    if m is None:
        return False
    day, ms = struct.unpack_from(">HI", r, p + 18)
    return not m[0] or (10000 < day < 40000 and ms <= 86400000)


def without(r):
    """The record without the messages the decoder doesn't know."""
    keep, p, found = [], 0, False
    while p + HEAD <= len(r):
        m = message(r, p)
        if m is None:
            break  # nothing that can be read: the rest as it is
        kind, steps = m
        step = max(HEAD, next((s for s in steps if fits(r, p + s)), steps[0]))
        if kind == 0 or kind in KNOWN:
            keep.append(r[p : p + step])
        else:
            found = True
        p += step
    return b"".join(keep) + r[p:] if found else r


def unpack(buf, *a, **k):
    records, pos = plain(buf, *a, **k)
    return [without(r) for r in records], pos


def framed(buf, pos=24):
    """Where the records in the bytes end; each is a length and a bzip2 stream."""
    while pos + 7 <= len(buf) and buf[pos + 4 : pos + 7] == b"BZh":
        pos += 4 + abs(struct.unpack_from(">i", buf, pos)[0])
    return pos


if radar.unpack is not globals().get("unpack") and not hasattr(radar, "plain"):
    radar.plain, radar.unpack = radar.unpack, unpack
plain = radar.plain
