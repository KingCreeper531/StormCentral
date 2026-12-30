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
| Dec 29, 14:20, 19:20, 21:20 | GitHub | 56 places each, 20 seconds apart | the first question answered 12 of 12 times, the Blend's 20 seconds later no connection 12 of 12 times | 0 |
| Dec 29, 21:17 | GitHub | 56 places | 429 "Daily API request limit exceeded" | 0 |
| Dec 29, 22:24 | GitHub | 55 places each, 2 seconds apart, on one connection | both answered at once | 55 |
| Dec 30, 14:20 | GitHub | 56 places each, 2 seconds apart, on one connection | everything answered at the first try, 567 calls (6 for places asked again because the nearest square is the sea or far above) | 280 |

**Found on December 29:** a second connection from GitHub's machine soon after the first often gets no answer. Node gives a connection up after 4 seconds without a request, so the pauses (6 seconds until December 28, then 20) made a new one for every question. With 2 seconds all go over one. Why the second gets none isn't known, and one run is one run.
A used-up daily limit on a shared address is a second cause, and no pause helps against it.

What it can tell: the 503 isn't GitHub's alone. The other machine asks through a proxy, so its two 503 may also be the proxy's. A 429 has come only from GitHub's address so far.
From December 29 on (56 places in each request) a day's file keeps Open-Meteo's own reason under `trouble`.
