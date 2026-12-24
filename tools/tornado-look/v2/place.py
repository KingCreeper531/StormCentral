"""
The tornado isn't in the middle of the storm, which the radars' lists give, but behind it and to the right of its motion.

  shifted(marks, back, right)    the same marks (day, t, lat, lon, east, north, score, id) moved by so many km
"""
import numpy as np

BACK_KM, RIGHT_KM = 3.4, 3.0  # measured on 2020 to 2022 (ROUNDS.md, "Where in the storm the tornado is")


def shifted(s, back=BACK_KM, right=RIGHT_KM, seconds=0):
    """Below 4 m/s the direction means little, so the move shrinks to nothing with the speed. `seconds`: back in time instead."""
    s = s.copy()
    east, north = s["east"].to_numpy(float), s["north"].to_numpy(float)
    speed = np.hypot(east, north)
    f = np.minimum(speed / 4, 1) / np.maximum(speed, 0.01)
    x = -east * seconds / 1000 - east * f * back + north * f * right
    y = -north * seconds / 1000 - north * f * back - east * f * right
    s["lat"] = s["lat"].to_numpy(float) + y / 111.195
    s["lon"] = s["lon"].to_numpy(float) + x / (111.195 * np.cos(np.radians(s["lat"].to_numpy(float))))
    return s
