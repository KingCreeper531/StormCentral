"""The network: what happens to the echo while the motion carries it along.

It sees the last four scans, each carried along the motion to now, so that a
storm lies on top of itself and what's left is how it changed. It gives, for
each lead and threshold, the chance of that much echo, still at the storm's
place now. The motion then carries the chances to where they belong.
"""
import torch, torch.nn as nn, torch.nn.functional as F

LEADS = (10, 20, 30, 44, 60)
LEVELS = (10, 20, 30, 35, 40, 45, 50)
FACTS = 6  # sine and cosine of the hour (local sun time) and of the day of the year, latitude, longitude

def coords(h, w, dtype=torch.float32):
    y, x = torch.meshgrid(torch.arange(h, dtype=dtype), torch.arange(w, dtype=dtype), indexing="ij")
    return torch.stack([x, y])[None]

def pick(img, at, mode="bilinear", pad="zeros"):
    """The picture at places given in cells (x, y)."""
    h, w = img.shape[-2:]
    g = torch.stack([(at[:, 0] * 2 + 1) / w - 1, (at[:, 1] * 2 + 1) / h - 1], -1)
    return F.grid_sample(img, g, mode=mode, padding_mode=pad, align_corners=False)

def trace(flow, minutes, square=8):
    """From where the echo of each cell comes (minutes above 0), or where it goes (below 0). `flow`: cells per 10 minutes on squares of 8 x 8."""
    h, w = flow.shape[-2:]
    home = coords(h, w); at = home.expand(len(flow), -1, -1, -1).clone()
    out, t = {}, 0
    f = flow / square
    for m in sorted(minutes, key=abs):
        k = (m - t) / 10; t = m
        step = pick(f, at, pad="border") * k
        step = pick(f, at - step / 2, pad="border") * k
        at = at - step
        big = F.interpolate(at - home, scale_factor=square, mode="bilinear", align_corners=False) * square
        out[m] = big + coords(h * square, w * square)
    return out

class Block(nn.Module):
    def __init__(self, a, b, stride=1):
        super().__init__()
        self.c1, self.n1 = nn.Conv2d(a, b, 3, stride, 1, bias=False), nn.BatchNorm2d(b)
        self.c2, self.n2 = nn.Conv2d(b, b, 3, 1, 1, bias=False), nn.BatchNorm2d(b)
        self.skip = nn.Identity() if a == b and stride == 1 else nn.Conv2d(a, b, stride, stride)
    def forward(self, x): return F.relu(self.skip(x) + self.n2(self.c2(F.relu(self.n1(self.c1(x))))))

class Net(nn.Module):
    def __init__(self, dims=(32, 48, 64, 96, 128), scans=4, extras=0):
        """`extras`: how many fields of extra.py it sees as well (NEXT.md)."""
        super().__init__()
        self.scans, self.extras = scans, extras
        self.first = nn.Conv2d(scans * 2 * 4 + 2 + FACTS + 2 * extras, dims[0], 3, 1, 1)
        self.enter = Block(dims[0], dims[0])
        self.down = nn.ModuleList(Block(a, b, 2) for a, b in zip(dims, dims[1:]))
        self.mid = Block(dims[-1], dims[-1])
        self.side = nn.ModuleList(nn.Conv2d(b, a, 1) for a, b in zip(dims, dims[1:]))
        self.up = nn.ModuleList(Block(a, a) for a in dims[:-1])
        self.last = nn.Conv2d(dims[0], len(LEADS) * len(LEVELS) * 4, 1)

    def forward(self, scans, flow, facts, extras=None):
        """`scans`: (n, 4, h, w) in dBZ, newest first, carried to now. `flow` on half the grid, cells per 10 minutes. `extras`: align_extras()."""
        x = torch.cat([scans / 40, (scans > 5).to(scans.dtype)], 1)
        x = torch.cat([F.pixel_unshuffle(x, 2), flow / 6, facts[:, :, None, None].expand(-1, -1, *flow.shape[-2:])] + ([extras] if self.extras else []), 1)
        x = self.enter(F.relu(self.first(x)))
        kept = []
        for d in self.down: kept.append(x); x = d(x)
        x = self.mid(x)
        for i in reversed(range(len(self.up))):
            x = self.up[i](kept[i] + F.interpolate(self.side[i](x), scale_factor=2, mode="nearest"))
        return F.pixel_shuffle(self.last(x), 2)  # (n, leads * levels, h, w)

def facts(minute, day, lat, lon):
    """Tensors of one number per piece."""
    sun = (minute / 60 + lon / 15) / 24 * 2 * torch.pi; year = day / 365.25 * 2 * torch.pi
    return torch.stack([sun.sin(), sun.cos(), year.sin(), year.cos(), (lat - 38) / 10, (lon + 95) / 20], 1).float()

def align(past, flow):
    """Past scans (n, [30, 20, 10, 0], h, w) in dBZ, carried to now, newest first."""
    at = trace(flow, (10, 20, 30))
    return torch.cat([past[:, 3:4]] + [pick(past[:, i:i + 1], at[m]) for i, m in ((2, 10), (1, 20), (0, 30))], 1)

# The fields of extra.py that belong to another moment than the start: minutes before (above 0) or after it.
MOMENTS = {1: 20, 5: 30, 6: -30, 7: -90}

def align_extras(x, have, flow):
    """Fields (n, fields, h / 2, w / 2) as bytes, carried to now, and whether each was there: 0 and 0 where not."""
    x = x.float() / 64; have = have[:, :, None, None].float()
    for way in (1, -1):
        some = {i: m for i, m in MOMENTS.items() if m * way > 0}
        at = trace(flow / 2, list(some.values()), 4)
        for i, m in some.items(): x[:, i:i + 1] = pick(x[:, i:i + 1], at[m], pad="border")
    return torch.cat([x * have, have.expand_as(x)], 1)

def wider(state, net):
    """The numbers of a trained network for one that sees more: what's new counts nothing at first."""
    w = state["first.weight"]; new = torch.zeros_like(net.first.weight); new[:, :w.shape[1]] = w
    return {**state, "first.weight": new}

def fetch_back(truth, seen, flow):
    """What later happened to each echo, at its place now: the scans at LEADS, carried back (nearest cell), and where that's known."""
    at = trace(flow, [-l for l in LEADS]); h, w = truth.shape[-2:]
    out, ok = [], []
    for i, l in enumerate(LEADS):
        p = at[-l]
        out.append(pick(truth[:, i:i + 1], p, "nearest")); ok.append(pick(seen[:, i:i + 1].to(truth.dtype), p, "nearest") > 0.5)
    return torch.cat(out, 1), torch.cat(ok, 1)

def carry(logits, flow):
    """Chances at the storm's place now, brought to where they belong: (n, leads, levels, h, w), and where they came from outside."""
    at = trace(flow, LEADS); n, _, h, w = logits.shape
    out, inside = [], []
    for i, l in enumerate(LEADS):
        out.append(pick(logits[:, i * len(LEVELS):(i + 1) * len(LEVELS)], at[l], pad="border"))
        inside.append(((at[l] > 0) & (at[l] < torch.tensor([w - 1, h - 1])[None, :, None, None])).all(1))
    return torch.stack(out, 1), torch.stack(inside, 1)
