"""
A MADE-UP tornado with a known shape, filmed by made-up phones, and rebuilt from what they filmed.
Nothing in here is a real tornado: a known shape is the only one the error can be measured against.

Metres; x east, y north, z above flat ground. A phone's picture is 1920 pixels wide.

The true funnel is deliberately harder than the model that is fitted to it: it isn't round, it wanders, its width
pulses and its axis is bent. The fitted model is a round tube with a bent axis that moves at a steady speed.
"""
import numpy as np

DEG = np.pi / 180
FRAMES = np.linspace(-25, 25, 6)  # the moments used from each clip (s)
F1X = 1500.0  # focal length (px) of an ordinary phone at 1x: 65 degrees across
KNOTS = np.array([0, 0.25, 0.5, 0.75, 1.0])

# What counts as useful. Set before the first run. A radar gate is 250 m long and its beam is some 900 m wide 50 km
# away, so this is finer than what the app shows around it.
USEFUL = dict(position=100.0, width=0.20, height=0.15, tilt=5.0)


# ---------------------------------------------------------------- the true, made-up tornado
def make_tornado(rng):
    top = rng.uniform(600, 1400)
    lean, way = rng.uniform(5, 30) * DEG, rng.uniform(0, 2 * np.pi)
    bend, bway = rng.uniform(0, 0.12) * top, rng.uniform(0, 2 * np.pi)
    r0 = rng.uniform(25, 200)
    return dict(
        top=top, lean=np.tan(lean) * np.array([np.cos(way), np.sin(way)]),
        bend=bend * np.array([np.cos(bway), np.sin(bway)]),
        r0=r0, r1=r0 * rng.uniform(1.2, 3.0) + 30, power=rng.uniform(1, 2.5),
        base=rng.normal(0, 200, 2),
        speed=rng.uniform(5, 22) * np.array([np.cos(a := rng.uniform(0, 2 * np.pi)), np.sin(a)]),
        shear=rng.normal(0, 1.0, 2), oval=rng.uniform(0, 0.15), spin=rng.uniform(0.05, 0.4),
        skirt=rng.uniform(50, 200), skirt_wide=rng.uniform(1.4, 3.0),  # dust: its height, and its width in funnel widths
        wander=rng.uniform(5, 20), phase=rng.uniform(0, 6.28, 3), pulse=0.08,
    )


def true_axis(T, z, t):
    s = z / T["top"]
    p = T["base"] + np.outer(z, T["lean"]) + np.outer(np.sin(np.pi * s), T["bend"])
    p = p + T["speed"] * t + np.outer(s, T["shear"]) * t
    w = 2 * np.pi * t / 40
    return p + T["wander"] * np.stack([np.sin(w + T["phase"][0] + 3 * s), np.cos(w + T["phase"][1] + 3 * s)], -1)


def true_radius(T, z, t, a=None):
    r = T["r0"] + (T["r1"] - T["r0"]) * (z / T["top"]) ** T["power"]
    r = r * (1 + T["pulse"] * np.sin(2 * np.pi * t / 25 + T["phase"][2]))
    return r if a is None else r[:, None] * (1 + T["oval"] * np.cos(2 * (a[None] - T["spin"] * t)))


# ---------------------------------------------------------------- cameras
def rotation(yaw, pitch, roll):
    """Rows: right, down, forward. Yaw clockwise from north."""
    cy, sy, cp, sp, cr, sr = np.cos(yaw), np.sin(yaw), np.cos(pitch), np.sin(pitch), np.cos(roll), np.sin(roll)
    r, d = (cy, -sy, 0.0), (sp * sy, sp * cy, -cp)
    return np.array([[cr * a + sr * b for a, b in zip(r, d)], [-sr * a + cr * b for a, b in zip(r, d)],
                     [sy * cp, cy * cp, sp]])


def project(cam, P):
    """cam: yaw, pitch, roll, log(f / F1X), x, y, z, clock."""
    q = (P - cam[4:7]) @ rotation(*cam[:3]).T
    f = F1X * np.exp(cam[3])
    w = np.maximum(q[..., 2], 1.0)
    return f * q[..., 0] / w, f * q[..., 1] / w


def edges(cam, axis, radius, z):
    """The outline a phone sees of a round tube: left and right (n x 2 pixels each)."""
    d = axis - cam[4:6]
    dist = np.hypot(d[:, 0], d[:, 1])
    k = np.minimum(radius / dist, 0.95)  # the line of sight touches the side a little in front of the middle
    n = d / dist[:, None]
    side = np.stack([n[:, 1], -n[:, 0]], -1)
    near = axis - n * (radius * k)[:, None]
    off = side * (radius * np.sqrt(1 - k * k))[:, None]
    return [np.stack(project(cam, np.column_stack([near + s * off, z])), -1) for s in (-1, 1)]


# ---------------------------------------------------------------- what the phones know and film
BASE = dict(
    n=5, near=1500, far=6000, spread=360, position=10.0, compass=10.0, clock=1.0, zoom_known=False,
    landmarks=3, map_error=3.0, outline_px=3.0, edge_bias=0.05, shake=0.05, hidden=0.0, path=None, radar=1500.0,
    mixed_up=0, pixels=None,
)


def film(rng, T, o):
    """Made-up phones, what they know about themselves (with its errors) and what's in their pictures."""
    cams, start = [], rng.uniform(0, 360)
    for i in range(o["n"]):
        if o["spread"] >= 360:
            az = (start + 360 * (i + rng.uniform(-0.35, 0.35)) / o["n"]) * DEG
        else:
            az = (start + o["spread"] * (i / max(1, o["n"] - 1) - 0.5)) * DEG
        D = np.exp(rng.uniform(np.log(o["near"]), np.log(o["far"])))
        xy = T["base"] + D * np.array([np.sin(az), np.cos(az)])
        mid = true_axis(T, np.array([T["top"] / 2]), 0)[0] - xy
        dist = np.hypot(*mid)
        # Zoomed so the funnel's height fills a half to all of an upright-ish picture, never wider than 1x.
        f = max(F1X, rng.uniform(500, 1000) / (T["top"] / dist))
        cam = np.array([np.arctan2(mid[0], mid[1]) + rng.normal(0, 3) * DEG, np.arctan2(T["top"] * 0.4, dist),
                        rng.normal(0, 2) * DEG, np.log(f / F1X), *xy, 1.6, 0.0])
        cam[7] = rng.normal(0, o["clock"])  # its clock is this much ahead
        known = cam.copy()
        known[0] += rng.normal(0, o["compass"]) * DEG
        known[1] += rng.normal(0, 1.0) * DEG  # from the horizon or the phone's level
        known[2] += rng.normal(0, 1.0) * DEG
        if not o["zoom_known"]:
            known[3] = 0.4  # nothing known: anything from 1x to 3x
        known[4:6] += rng.normal(0, o["position"], 2) / np.sqrt(2) * 1.0
        known[7] = 0.0
        sig = np.array([o["compass"] * DEG, 1 * DEG, 1 * DEG, 0.03 if o["zoom_known"] else 0.6,
                        o["position"] / np.sqrt(2), o["position"] / np.sqrt(2), 1.0, max(o["clock"], 0.01)])
        known = np.where(sig > 0, known, cam)

        # Things on the ground whose place is known from a map, in the part of the picture beside and below the funnel.
        L, Lpx = [], []
        half = np.arctan(960 / f)
        for _ in range(o["landmarks"]):
            b, dl = cam[0] + rng.uniform(-0.9, 0.9) * half, np.exp(rng.uniform(np.log(200), np.log(3000)))
            p = np.array([xy[0] + dl * np.sin(b), xy[1] + dl * np.cos(b), rng.uniform(4, 25)])
            u, v = project(cam, p)
            L.append(p + np.append(rng.normal(0, o["map_error"], 2), rng.normal(0, 1.5)))
            Lpx.append([u + rng.normal(0, 2), v + rng.normal(0, 2)])

        for j in range(min(o["mixed_up"], len(L))):  # taken for another building or mast
            L[j] = L[j] + np.append(rng.normal(0, 150, 2), 0)

        # The outline in each picture. Every phone has its own idea of where a soft edge is.
        # What hides behind trees, hills or the dust is left out.
        low = max(rng.uniform(20, 120), T["skirt"]) + (T["top"] * 0.5 if rng.uniform() < o["hidden"] else 0)
        bias = rng.normal(0, o["edge_bias"])
        ang = np.linspace(0, 2 * np.pi, 72, endpoint=False)
        z = np.linspace(0, T["top"], 60)
        obs = []
        for tc in FRAMES:
            t = tc - cam[7]
            shaken = cam.copy()
            shaken[:3] += rng.normal(0, o["shake"], 3) * DEG
            c, r = true_axis(T, z, t), true_radius(T, z, t, ang)
            P = np.stack([c[:, None, 0] + r * np.cos(ang), c[:, None, 1] + r * np.sin(ang),
                          np.repeat(z[:, None], 72, 1)], -1)
            u, v = project(shaken, P)
            il, ir = u.argmin(1), u.argmax(1)
            row = np.arange(60)
            # The last bit under the cloud melts into it, so the outline ends a little below.
            rows = np.linspace(v[np.searchsorted(z, low), 0], v[np.searchsorted(z, 0.92 * T["top"])].mean(), 12)
            left = np.interp(rows, v[row, il][::-1], u[row, il][::-1])
            right = np.interp(rows, v[row, ir][::-1], u[row, ir][::-1])
            wide = right - left
            # Neighbouring rows are wrong together, so the noise is smooth down the outline.
            def noise():
                n = rng.normal(0, 1, 16)
                n = (n[:-4] + n[1:-3] + n[2:-2] + n[3:-1] + n[4:]) / np.sqrt(5)
                return n * o["outline_px"]
            if o["pixels"]:
                from made_up_pictures import read_outline
                left, right = read_outline(rng, T, shaken, t, rows, left, right, o["pixels"])
                bias, noise = 0, lambda: 0
            obs.append((tc, rows, left - bias * wide / 2 + noise(), right + bias * wide / 2 + noise(),
                        v[-1].mean() + rng.normal(0, 0.03) * abs(v[-1].mean() - v[0].mean())))
        cams.append(dict(true=cam, known=known, sig=sig, L=np.array(L).reshape(-1, 3),
                         Lpx=np.array(Lpx).reshape(-1, 2), obs=obs))
    return cams


# ---------------------------------------------------------------- rebuilding it
def model(g, t):
    """The axis at one or more moments (moments x 21 heights x 2), the radius and the heights.
    g: base xy, axis offsets at 4 knots, log radius at 5 knots, log top, speed xy, extra speed at the top xy."""
    top = np.exp(g[15])
    s = np.linspace(0, 1, 21)
    off = np.vstack([[0, 0], g[2:10].reshape(4, 2)])
    ax = np.stack([np.interp(s, KNOTS, off[:, i]) for i in (0, 1)], -1) + g[:2]
    ax = ax + np.multiply.outer(t, g[16:18] + s[:, None] * g[18:20])
    return ax, np.exp(np.interp(s, KNOTS, g[10:15])), s * top


def cam_residuals(cam, c, o, g=None):
    out = [(cam - c["known"]) / c["sig"]]
    if len(c["L"]):
        u, v = project(cam, c["L"])
        d = np.hypot(*(c["L"][:, :2] - cam[4:6]).T)
        s = np.hypot(3.0, F1X * np.exp(cam[3]) * max(o["map_error"], 1) / d)
        out += [soft((u - c["Lpx"][:, 0]) / s), soft((v - c["Lpx"][:, 1]) / s)]
    if g is not None:
        axes, r, z = model(g, FRAMES - cam[7])
        n = len(FRAMES)
        L, R = (e.reshape(n, 21, 2) for e in edges(cam, axes.reshape(-1, 2), np.tile(r, n), np.tile(z, n)))
        for ax, l, rr, (_, rows, left, right, vtop) in zip(axes, L, R, c["obs"]):
            pl = np.interp(rows, l[::-1, 1], l[::-1, 0])
            pr = np.interp(rows, rr[::-1, 1], rr[::-1, 0])
            px = F1X * np.exp(cam[3]) / max(np.hypot(*(ax[10] - cam[4:6])), 100)  # pixels per metre there
            s = np.hypot(o["outline_px"], 15 * px) * 2.2  # 12 rows aren't 12 separate looks
            out += [np.nan_to_num(soft((pl - left) / s)), np.nan_to_num(soft((pr - right) / s))]  # not a number: not seen
            tv = (l[-1, 1] + rr[-1, 1]) / 2
            out.append([(tv - vtop) / (0.05 * max(abs(l[-1, 1] - l[0, 1]), 20) * 2.2)])
    return np.concatenate(out)


def soft(r, k=3.0):
    """Big misses count less (Huber)."""
    a = np.abs(r)
    return np.where(a < k, r, np.sign(r) * np.sqrt(2 * k * np.maximum(a, k) - k * k))


def own_residuals(g, o, guess):
    """What's believed before any film: a place from radar, a funnel no thinner than 10 m, no wild bends."""
    off = np.vstack([[0, 0], g[2:10].reshape(4, 2)])
    out = [(g[:2] - guess) / o["radar"], np.diff(off, 2, axis=0).ravel() / 100, (off[-1]) / 600,
           (np.diff(g[10:15])) / 0.7, [(g[10] - np.log(80)) / 1.2, (g[15] - np.log(1000)) / 0.5],
           g[16:18] / 20, g[18:20] / 3]
    if o["path"]:
        n, p, sd = o["path_line"]
        out.append([((g[:2] - p) @ n) / sd])
    return np.concatenate([np.ravel(x) for x in out])


def numeric(f, x, r0, h):
    J = np.empty((len(r0), len(x)))
    for i in range(len(x)):
        y = x.copy()
        y[i] += h[i]
        J[:, i] = (f(y) - r0) / h[i]
    return J


HC = np.array([1e-5, 1e-5, 1e-5, 1e-5, 0.05, 0.05, 0.05, 0.005])
HG = np.array([0.1] * 10 + [1e-4] * 6 + [0.01] * 4)


def solve(cams, o, guess, steps=40):
    """All cameras and the funnel at once (bundle adjustment). Returns the funnel, the cameras and the spread it expects."""
    C = []
    for c in cams:  # each camera from its own ground first
        x, lam = c["known"].copy(), 1e-2
        r = cam_residuals(x, c, o)
        for _ in range(25):
            J = numeric(lambda y: cam_residuals(y, c, o), x, r, HC)
            A = J.T @ J
            new = x - np.linalg.solve(A + lam * np.diag(np.diag(A)), J.T @ r)
            rn = cam_residuals(new, c, o)
            if rn @ rn < r @ r:
                x, r, lam = new, rn, lam / 5
            else:
                lam *= 5
        C.append(x)
    # Where their lines of sight come closest to each other, pulled weakly to the radar's place.
    A, b = np.eye(2) / o["radar"] ** 2, guess / o["radar"] ** 2
    for x, c in zip(C, cams):
        _, rows, l, r, _ = c["obs"][2]
        a = x[0] + np.arctan(np.nan_to_num(np.nanmean(np.append(l + r, 0))) / 2 / (F1X * np.exp(x[3])))
        n = np.array([np.cos(a), -np.sin(a)])
        w = 1 / (0.05 * 3000) ** 2
        A, b = A + w * np.outer(n, n), b + w * n * (n @ x[4:6])
    g = np.zeros(20)
    g[:2] = np.linalg.solve(A, b)
    g[10:15], g[15] = np.log([60, 70, 90, 110, 140]), np.log(1000)
    ng, nc, lam = 20, 8, 1e-2

    def total(g, C):
        return [own_residuals(g, o, guess)] + [cam_residuals(x, c, o, g) for x, c in zip(C, cams)]

    R = total(g, C)
    cost = sum(r @ r for r in R)
    H = None
    for _ in range(steps):
        N = ng + nc * len(C)
        H, q = np.zeros((N, N)), np.zeros(N)
        J = numeric(lambda y: own_residuals(y, o, guess), g, R[0], HG)
        H[:ng, :ng] += J.T @ J
        q[:ng] += J.T @ R[0]
        for i, (x, c) in enumerate(zip(C, cams)):
            Jg = numeric(lambda y: cam_residuals(x, c, o, y), g, R[i + 1], HG)
            Jc = numeric(lambda y: cam_residuals(y, c, o, g), x, R[i + 1], HC)
            k = slice(ng + nc * i, ng + nc * (i + 1))
            H[:ng, :ng] += Jg.T @ Jg
            H[:ng, k] = Jg.T @ Jc
            H[k, :ng] = H[:ng, k].T
            H[k, k] = Jc.T @ Jc
            q[:ng] += Jg.T @ R[i + 1]
            q[k] = Jc.T @ R[i + 1]
        better = False
        for _ in range(8):
            d = np.linalg.solve(H + lam * np.diag(np.diag(H)), q)
            gn = g - d[:ng]
            gn[10:16] = np.clip(gn[10:16], np.log(3), np.log(4000))
            Cn = [x - d[ng + nc * i: ng + nc * (i + 1)] for i, x in enumerate(C)]
            Rn = total(gn, Cn)
            cn = sum(r @ r for r in Rn)
            if np.isfinite(cn) and cn < cost:
                better, gain = True, cost - cn
                g, C, R, cost, lam = gn, Cn, Rn, cn, max(lam / 5, 1e-7)
                break
            lam *= 4
        if not better or gain < 1e-3 * cost:
            break
    return g, C, np.linalg.inv(H)[:ng, :ng]


# ---------------------------------------------------------------- how wrong it is
def score(T, g, cov):
    ax, r, z = model(g, 0.0)
    top = np.exp(g[15])
    out = {}
    pos = []
    for h in (0.1, 0.3, 0.5, 0.8):  # at the same height in metres in both
        zt = h * T["top"]
        ca = np.array([np.interp(zt, z, ax[:, 0]), np.interp(zt, z, ax[:, 1])])
        pos.append(np.hypot(*(ca - true_axis(T, np.array([zt]), 0)[0])))
        w, wt = 2 * np.interp(zt, z, r), 2 * true_radius(T, np.array([zt]), 0)[0]
        out[f"width{int(h * 100)}_m"], out[f"width{int(h * 100)}"] = abs(w - wt), abs(w / wt - 1)
    out["position"], out["position_worst"] = pos[0], max(pos)
    tilt = lambda a, b, dz: np.arctan2(np.hypot(*(b - a)), dz) / DEG
    q = lambda zz: np.array([np.interp(zz, z, ax[:, 0]), np.interp(zz, z, ax[:, 1])])
    a, b = 0.1 * T["top"], 0.9 * T["top"]
    ta, tb = true_axis(T, np.array([a, b]), 0)
    d1, d2 = np.append(q(b) - q(a), b - a), np.append(tb - ta, b - a)
    out["tilt"] = np.arccos(np.clip(d1 @ d2 / np.linalg.norm(d1) / np.linalg.norm(d2), -1, 1)) / DEG
    out["height_m"], out["height"] = abs(top - T["top"]), abs(top / T["top"] - 1)
    out["said"] = np.sqrt(cov[0, 0] + cov[1, 1])  # what it thinks its own position error is
    out["width"] = max(out["width30"], out["width50"], out["width80"])
    out["useful"] = float(all(out[k] <= USEFUL[k] for k in USEFUL))
    return out


def trial(seed, **changes):
    o = {**BASE, **changes}
    rng = np.random.default_rng(seed)
    T = make_tornado(rng)
    cams = film(rng, T, o)
    guess = true_axis(T, np.array([0.0]), 0)[0] + rng.normal(0, o["radar"] / 3, 2)
    if o["path"]:  # the line on the ground from the damage survey
        v = T["speed"] / np.hypot(*T["speed"])
        n = np.array([-v[1], v[0]])
        o["path_line"] = (n, true_axis(T, np.array([0.0]), 0)[0] + n * rng.normal(0, o["path"]), o["path"])
    g, C, cov = solve(cams, o, guess)
    s = score(T, g, cov)
    s["seen"] = float(np.mean([np.isfinite(b[2]).mean() for c in cams for b in c["obs"]]))
    s["off_by"] = s["position"] / s["said"]
    s["yaw"] = float(np.median([abs(x[0] - c["true"][0]) / DEG for x, c in zip(C, cams)]))
    return s
