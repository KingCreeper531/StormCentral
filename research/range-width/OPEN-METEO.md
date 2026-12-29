# When Open-Meteo didn't answer: GitHub's address or their side?
Kept beside the forecast record's files (branch `forecast-record-data`), to be looked at again about January 5, 2027. Times are UTC.

| When | Asked from | Requests | What came | Airports with ours |
|---|---|---|---|---|
| Dec 24, five runs | GitHub | 14 places each | the job's own 900 calls were used up | 224 of 280 |
| Dec 25, one run | GitHub | 14 places each | a timeout and a 503, then all | 280 |
| Dec 26, two runs | GitHub | 14 places each | no connection (`UND_ERR_CONNECT_TIMEOUT`) | 126 |
| Dec 27, two runs | GitHub | 14 places each | 429 (too many requests), 503 | 0 |
| Dec 28, 22:27 and 22:50 | GitHub | 14 places each | no connection (`UND_ERR_CONNECT_TIMEOUT`) | 98 |
| Dec 29, 00:20 to 00:29 | another machine, not GitHub's | about 50, for 1 or 56 places | twice `503 upstream connect error or disconnect/reset before headers … connection timeout`, else all | (a comparison, nothing saved) |

What it can tell: the 503 isn't GitHub's alone. The other machine asks through a proxy, so its two 503 may also be the proxy's. A 429 has come only from GitHub's address so far.
From December 29 on (56 places in each request) a day's file keeps Open-Meteo's own reason under `trouble`.
