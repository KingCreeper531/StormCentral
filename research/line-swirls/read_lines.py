"""What the reader saw in the pictures of sheets.py (reflectivity only, before any wind picture was opened): line, no or unsure.
The first 100 "line" in the drawn order are the tornadoes of step 1.

  python read_lines.py <lines folder> > step1-lines.csv
"""
import json
import sys

LINE = """2 3 9 10 11 12 16 17 19 20 21 22 25 26 28 29 30 31 34 35 36 39 45 49 53 54 61 66 67 68 70 73 76 77 78 80 82 89 90 91 95 97 98
101 104 105 106 107 109 112 114 115 116 123 124 128 129 131 133 138 140 143 146 150 152 155 156 159 161 162 164 166 169 170 171 178 180
185 186 187 188 196 197 201 203 204 208 209 215 216 217 218 219 221 222 224 225 227 229 230"""
UNSURE = "1 4 43 46 75 92 93 99 141 151 158 192 211"

if __name__ == "__main__":
    line, unsure = [int(x) for x in LINE.split()], {int(x) for x in UNSURE.split()}
    print("n,day,event_id,radar,km,automatic,eye")
    for n in range(231):
        r = json.load(open(f"{sys.argv[1]}/{n:04d}.json"))
        eye = "line" if n in line else "unsure" if n in unsure else "no" if r["line"] else "not shown"
        print(f"{n},{r['day']},{r['id']},{r.get('site','')},{r.get('far',float('nan')):.0f},{int(r['line'])},{eye}")
