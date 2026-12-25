"""Which of the five regions a place in the 48 states belongs to, by its position and height alone, so that the app can do the same:
coast     within 60 km of the sea (coast.json: a rough line, without the Great Lakes)
mountains west of 103.5 W, 800 m or higher
west      west of 103.5 W, lower
plains    from 103.5 W to 92.5 W
east      the rest
Alaska, Hawaii, Puerto Rico: none, they keep the one width."""
import json, math, os
COAST = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'coast.json')))
def to_sea(lat, lon):
    k = math.cos(math.radians(lat)); best = 1e9
    for l in COAST:
        for (ax, ay), (bx, by) in zip(l, l[1:]):
            dx, dy, px, py = (bx - ax) * k, by - ay, (lon - ax) * k, lat - ay; n = dx * dx + dy * dy
            t = max(0, min(1, (px * dx + py * dy) / n)) if n else 0; best = min(best, math.hypot(px - t * dx, py - t * dy))
    return best * 111.2
def region(lat, lon, metres):
    if to_sea(lat, lon) <= 60: return 'coast'
    if lon < -103.5: return 'mountains' if metres >= 800 else 'west'
    return 'plains' if lon <= -92.5 else 'east'
