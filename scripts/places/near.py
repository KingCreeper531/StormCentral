"""Distances, and finding what is close to what. A point is (longitude, latitude)."""
import collections
import math

DEGREE = 111_195  # metres in a degree of latitude


def metres(a, b):
    return math.hypot((a[0] - b[0]) * math.cos(math.radians((a[1] + b[1]) / 2)), a[1] - b[1]) * DEGREE


class Near:
    """Finds things near a point."""

    def __init__(self, things, point, step=0.02):
        self.step, self.cells = step, collections.defaultdict(list)
        for thing in things:
            at = point(thing)
            self.cells[self.cell(at)].append((at, thing))

    def cell(self, at):
        return math.floor(at[0] / self.step), math.floor(at[1] / self.step)

    def within(self, at, far):
        """(metres, thing) for all that is at most `far` metres away, the nearest first."""
        rows = int(far / DEGREE / self.step) + 1
        # A degree of longitude gets shorter to the north.
        columns = int(far / DEGREE / self.step / max(0.05, math.cos(math.radians(abs(at[1]) + 0.1)))) + 1
        east, north = self.cell(at)
        found = []
        for x in range(east - columns, east + columns + 1):
            for y in range(north - rows, north + rows + 1):
                for there, thing in self.cells.get((x, y), ()):
                    if (away := metres(at, there)) <= far:
                        found.append((away, thing))
        return sorted(found, key=lambda pair: pair[0])


def pairs(points, far):
    """(i, j, metres) for every two points at most `far` metres apart, each pair once."""
    near = Near(range(len(points)), points.__getitem__, far / DEGREE)
    for i, at in enumerate(points):
        for away, j in near.within(at, far):
            if j > i:
                yield i, j, away


class Groups:
    """Puts numbers into groups: whatever is joined, also through others, is one."""

    def __init__(self, count):
        self.parent = list(range(count))

    def find(self, i):
        while self.parent[i] != i:
            self.parent[i] = self.parent[self.parent[i]]
            i = self.parent[i]
        return i

    def join(self, i, j):
        a, b = sorted((self.find(i), self.find(j)))
        self.parent[b] = a

    def all(self):
        groups = collections.defaultdict(list)
        for i in range(len(self.parent)):
            groups[self.find(i)].append(i)
        return list(groups.values())
