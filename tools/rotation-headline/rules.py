"""Which cells lead the page. Each takes the rows of rotating cells (rank 5 and more, or a TVS); `today` is the app as it is."""
RULES = {
    "today": lambda q: q.t > 0,
    "TVS": lambda q: q.tvs,
    "TVS or 45 dBZ": lambda q: q.tvs | (q.dbz >= 45),
    "45 dBZ": lambda q: q.dbz >= 45,
    "TVS or 50 dBZ": lambda q: q.tvs | (q.dbz >= 50),
    "50 dBZ": lambda q: q.dbz >= 50,
    "warned": lambda q: q.warned_storm,  # a tornado or severe thunderstorm warning in effect where the cell is
    "warned, or 50 dBZ": lambda q: q.warned_storm | (q.dbz >= 50),
    "warned, or TVS with 50 dBZ": lambda q: q.warned_storm | (q.tvs & (q.dbz >= 50)),
    "warned, or 55 dBZ and top 30": lambda q: q.warned_storm | ((q.dbz >= 55) & (q.top >= 30)),
    "warned, or 50 dBZ, top 25, 2 scans": lambda q: q.warned_storm | ((q.dbz >= 50) & (q.top >= 25) & (q.scans >= 2)),
    "warned, or 50 dBZ and 3 scans": lambda q: q.warned_storm | ((q.dbz >= 50) & (q.scans >= 3)),
    # The proposal: what leads, and what is told at all (the rest of it as a plain line further down).
    "LEAD": lambda q: q.warned_storm | (q.tvs & (q.dbz >= 50)) | ((q.dbz >= 55) & (q.top >= 30)),
    "TOLD": lambda q: q.warned_storm | (q.dbz >= 45),
}
