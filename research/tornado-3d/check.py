"""Quick checks that the made-up test itself is right."""
import numpy as np
from made_up_tornado import edges, model, project, rotation, trial

R = rotation(0.7, 0.2, -0.1)
assert np.allclose(R @ R.T, np.eye(3)) and np.isclose(np.linalg.det(R), 1)
north = np.array([0, 0, 0, 0, 0, 0, 0, 0.0])
u, v = project(north, np.array([[100.0, 1000, 100]]))
assert u[0] > 0 and v[0] < 0  # east is right of north, up is up
# The outline formula against a finely drawn upright tube.
a = np.linspace(0, 2 * np.pi, 20001)
u, _ = project(north, np.stack([300 + 100 * np.cos(a), 2000 + 100 * np.sin(a), 0 * a], -1))
l, r = edges(north, np.array([[300.0, 2000]]), np.array([100.0]), np.array([0.0]))
assert abs(l[0, 0] - u.min()) < 0.1 and abs(r[0, 0] - u.max()) < 0.1
# With hardly any errors in the phones the rebuilt funnel is right to within its own wobble and ovalness.
s = [trial(i, position=0.5, compass=0.1, clock=0.02, zoom_known=True, map_error=0.5, landmarks=6, outline_px=1, edge_bias=0, shake=0) for i in range(12)]
assert np.median([x["position"] for x in s]) < 15 and np.median([x["height"] for x in s]) < 0.05
print("all right")
