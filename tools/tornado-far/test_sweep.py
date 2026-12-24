"""An artificial vortex in a uniform wind, seen from three distances by both kinds of radar:  python test_sweep.py"""
import numpy as np

import sweep


def vortex(far, top, beams, gate, spin=1):
    az = (np.arange(beams) + 0.5) * 360 / beams
    r = (np.arange(int(150 / gate)) + 0.5) * gate
    a = np.radians(az)[:, None]
    x, y = r * np.sin(a), r * np.cos(a) - far
    d = np.maximum(np.hypot(x, y), 1e-6)
    speed = spin * top * np.where(d < 1, d, 1 / d)  # 1 km core
    u, v = -speed * y / d + 8, speed * x / d + 5
    toward = u * np.sin(a) + v * np.cos(a)
    return {"az": az, "gate_km": gate, "first": 0, "v": toward + np.random.default_rng(0).normal(0, 1, toward.shape), "folded": np.zeros(toward.shape, bool)}


if __name__ == "__main__":
    n = dict(zip(sweep.NAMES, range(99)))
    for beams, gate in ((720, 0.25), (360, 0.15)):
        for far in (30, 60, 85, 120):
            a, b, c = (sweep.rotation(vortex(far, t, beams, gate, s), 1.0, far + 2) for t, s in ((25, 1), (25, -1), (0, 1)))
            print(beams, far, "km: turning right way", round(float(a[n["vrot"]])), "wrong way", round(float(b[n["vrot"]])), "none", round(float(c[n["vrot"]])), "; anti", round(float(b[n["antivrot"]])), "; turning", a[n["shear"]].round(1), b[n["shear"]].round(1), "off", a[n["off"]].round(1))
            # At 120 km the beams are 1 km apart, as wide as the core: only the speed is asked for there.
            assert a[n["vrot"]] > 12 and a[n["off"]] < 4 and (far > 90 or a[n["shear"]] > 2 * b[n["shear"]])
