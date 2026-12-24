"""What is different from the files that are there."""
import collections
import sys

from .files import KINDS, PARTS
from .near import Near, metres

# More than this share of a kind gone, moved or renamed is more likely a list with other columns than a new edition.
MOST_CHANGED = 0.1
# A place of the same name this close has moved. Further away it is another one.
MOVED = 30_000


def compare(before, after):
    """
    {kind: {"new", "gone", "moved", "renamed": lines}} for two lists of (kind, north, east, name), positions in parts of
    a degree.
    """
    found = {}
    for kind in KINDS:
        old, new = (collections.Counter(place for place in places if place[0] == kind) for places in (before, after))
        gone, come = list((old - new).elements()), list((new - old).elements())
        at = lambda place: (place[2] / PARTS, place[1] / PARTS)  # noqa: E731
        show = lambda place: f"{place[3] or 'no name'} ({place[1] / PARTS:.4f}, {place[2] / PARTS:.4f})"  # noqa: E731
        lines = {"new": [], "gone": [], "moved": [], "renamed": []}

        here = collections.defaultdict(list)
        for place in come:
            here[place[1:3]].append(place)
        still = []
        for place in gone:
            if here[place[1:3]]:
                lines["renamed"].append(f"{show(place)} is {here[place[1:3]].pop()[3] or 'no name'} now")
            else:
                still.append(place)
        come = [place for places in here.values() for place in places]
        # The nearest pairs first.
        near = Near(range(len(come)), lambda i: at(come[i]), 0.1)
        close = [(away, i, j) for i, place in enumerate(still) if place[3] for away, j in near.within(at(place), MOVED) if come[j][3] == place[3]]
        from_here, to_here = set(), set()
        for _, i, j in sorted(close):
            if i not in from_here and j not in to_here:
                from_here.add(i)
                to_here.add(j)
                lines["moved"].append(f"{show(still[i])}, {metres(at(still[i]), at(come[j])):,.0f} m to ({come[j][1] / PARTS:.4f}, {come[j][2] / PARTS:.4f})")
        lines["gone"] = [show(place) for i, place in enumerate(still) if i not in from_here]
        lines["new"] = [show(place) for j, place in enumerate(come) if j not in to_here]
        found[kind] = lines
    return found


def report(before, after, details, allowed=()):
    """Prints how many, and writes all of them to a file. Stops when it is too many for a kind that isn't `allowed`."""
    found = compare(before, after)
    many = [collections.Counter(place[0] for place in places) for places in (before, after)]
    for kind, lines in found.items():
        counts = ", ".join(f"{len(which):,} {what}" for what, which in lines.items() if which)
        print(f"  {kind}: {many[1][kind]:,} ({many[0][kind]:,} before){': ' + counts if counts else ', all the same'}")
        for what, which in lines.items():
            for line in sorted(which)[:3]:
                print(f"      {what}: {line}")
    details.write_text("".join(f"{kind}\t{what}\t{line}\n" for kind, lines in found.items() for what, which in lines.items() for line in sorted(which)), encoding="utf-8")
    print(f"  all of them: {details}")
    for kind, lines in found.items():
        changed = sum(len(which) for what, which in lines.items() if what != "new")
        if changed > MOST_CHANGED * many[0][kind] and kind not in allowed:
            sys.exit(
                f"{changed:,} of {many[0][kind]:,} places of the kind {kind} would be gone, moved or renamed. Nothing was written.\n"
                f"Look at {details}. If that is right, run this again with --changed {kind}."
            )
