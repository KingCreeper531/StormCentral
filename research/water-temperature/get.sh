# The gauges that measure water temperature now, and the airports. Then pick.py, past.py, air.py, bad.py, judge.py.
curl -o tw.json "https://mesonet.agron.iastate.edu/api/1/shef_currents.json?pe=TW&duration=I&days=2"
curl -o azos.json https://mesonet.agron.iastate.edu/geojson/network/AZOS.geojson
