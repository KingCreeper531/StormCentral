# Requests to Open-Meteo made for this study

The live service (`api.open-meteo.com`) and the public store (`openmeteo` on AWS), by UTC day. Store requests are calculated from the number of reads (about 2 requests a read), not counted on the line.

| Day | Live service | Public store |
|---|---|---|
| 31 December 2026, 00:21 to about 01:30 | none | about 29,600 small requests: Turkey's runs of 27 November to 19 December, temperature only, 30 seconds between files; one whole file of heights |
| 30 December 2026, 00:25 to 03:20 | none | about 76,000 small requests: Turkey's open days, temperature only, paced over three hours |
| 29 December 2026, until 02:40 | 4: two failed tries for Canada (00:12, 00:13), one answer for Delhi, one cut off | about 190,000 reads of single grid squares, some 380,000 small requests; 200 places in one minute at the fastest test; 17 whole files (0.8 GB) for the cost of the globe |
| 29 December 2026, 09:10, Europe's planned file check | none | about 43,000 small requests, and some 430 for the files' sizes |

**From now on, for this study:** at most 100,000 requests to the store a day; what needs more takes two days. Wind isn't read any more, as it isn't corrected. Stations in the same block of a file are read together, and a new region is spread over hours. The live service isn't asked without permission. 29 December was far above this limit, so nothing more is read from the store that day except the check of Europe's files that was already planned.
