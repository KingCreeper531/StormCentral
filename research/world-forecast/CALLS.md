# Requests to Open-Meteo made for this study

The live service (`api.open-meteo.com`) and the public store (`openmeteo` on AWS), by UTC day. Store requests are calculated from the number of reads (about 2 requests a read), not counted on the line.

| Day | Live service | Public store |
|---|---|---|
| 29 December 2026, until 02:30 | 4: two failed tries for Canada (00:12, 00:13), one answer for Delhi, one cut off | about 165,000 reads of single grid squares, some 330,000 small requests; 200 places in one minute at the fastest test; 17 whole files (0.8 GB) for the cost of the globe |
