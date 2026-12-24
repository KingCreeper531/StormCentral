"""Step 4a: numbers that are entirely made up. Smoky air gets more energy on purpose; planted effect against what's found,
learning once, or twice with lively days taken out. Argument: a seed (run several side by side)."""
import analyze as A
from analyze import *

if __name__ == "__main__":
    rng = np.random.default_rng(int(sys.argv[1]))
    D = [d for d, m in META.items() if m["part"] == "open"][::2]
    X = ["mlcape", "shear", "lat", "lon", "hour"]
    for rep in range(100):
        for eff in (0, .15):
            S = []
            for d in D:
                n = 80
                lat, lon, c0 = rng.uniform(30, 48, n), rng.uniform(-104, -74, n), rng.uniform(-104, -74)
                k = np.abs(lon - c0) < 4 if rng.random() < .5 else np.zeros(n, bool)
                cape = rng.gamma(2, 600, n) * np.where(k, 1 + rng.random(), 1)
                sh = rng.gamma(4, 3, n)
                y = 2.5 * np.sqrt(cape / 4000) + .02 * sh + rng.normal(0, .4) + rng.normal(0, .8, n) + eff * k
                S.append(pd.DataFrame(dict(day=d, unit=META[d]["unit"], lat=lat, lon=lon, hour=rng.integers(19, 27, n),
                                           mlcape=cape, shear=sh, y=y, k=k)))
            s = pd.concat(S, ignore_index=True)
            k = s.k.values
            P, o = pairs(s, k, ~k), []
            for again in (0, 1):
                z = summary(P, daily(P, leftover(s, ~k, "y", X, again=again)), 1000)
                o += [z["m"], z["se"]]
            print(f"planted {eff:.2f} raw {s.y[k].mean() - s.y[~k].mean():.3f} once {o[0]:.3f} se {o[1]:.3f} twice {o[2]:.3f} se {o[3]:.3f}", flush=True)
