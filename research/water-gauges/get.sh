# The gauges that report water temperature now. Then meta.py (names), year.py (the 15th of each month of 2026; both slowly), judge.py
# (bad.json and how far off a gauge nearby is), table.py (src/lib/feeds/water-gauges-data.ts).
curl -o tw.json "https://mesonet.agron.iastate.edu/api/1/shef_currents.json?pe=TW&duration=I&days=2"
