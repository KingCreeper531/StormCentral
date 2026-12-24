"""Where the airport radars (TDWR) are, and their names in the Level III store (NOAA's station list; three letters, without the T)."""
import json
import os
import sys

if __name__ == "__main__":
    out = {}
    for line in open(sys.argv[1]):
        if line.rstrip().endswith("TDWR"):
            icao, lat, lon, elev = line[9:13], float(line[106:115]), float(line[116:126]), int(line[127:133])
            out[icao[1:]] = [round(lat, 4), round(lon, 4), round(elev * 0.3048)]
    json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "airport-radars.json"), "w"))
    print(len(out), out)
