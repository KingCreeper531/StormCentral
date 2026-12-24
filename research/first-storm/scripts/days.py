"""The days, drawn with a fixed seed before anything was looked at.
May to September 2021-2026, cut into blocks of 9 neighboring days (17 a year); 6 of each year's 17 blocks stay closed."""
import csv, datetime as dt, os, random
def build():
    rng = random.Random(20261224); rows = []
    for y in range(2021, 2027):
        closed = set(rng.sample(range(17), 6))
        for i in range(153):
            d = dt.date(y, 5, 1) + dt.timedelta(i)
            rows.append((d.strftime('%Y%m%d'), f'{y}-{i//9:02d}', 'closed' if i//9 in closed else 'open'))
    return rows
if __name__ == '__main__':
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'days.csv'), 'w', newline='') as f:
        w = csv.writer(f); w.writerow(['day', 'block', 'group']); w.writerows(build())
