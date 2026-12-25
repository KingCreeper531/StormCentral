# The biggest warning days: results

Run on 2026-12-25 with the app at 44ed623c, by [FAULTS.md](FAULTS.md). The first day has [its own page](2011-04-27.md).

| Day | Warnings | Most at once | Minutes a warning was in effect | Lost, late, too long | Wrong place, order or end | Notifications due and given |
|---|---|---|---|---|---|---|
| April 27, 2011 | 1,504 | 88 | 78,595 | 0 | 0 | 1,569 |
| May 20, 2013 | 557 | 44 | 21,384 | 0 | 0 | 149 |
| December 10, 2021 | 385 | 32 | 15,247 | 0 | 0 | 278 |
| August 26 to 29, 2017 | 582 | 21 | 55,847 | 0 | 0 | 854 |
| September 26 and 27, 2024 | 509 | 61 | 76,570 | 0 | 0 | 389 |
| December 21 to 24, 2022, by zones | 590, with watches and advisories | – | 229,008 looks at 150 zones, every 5 minutes | 0 | 0 | 237 |
| the same days, snow squalls | 23 | 4 | 422 | 0 | 0 | 16 |

Places within 100 m of a line are left out. On August 27, 2017 a tornado that was seen stood above a flash flood emergency at one place for 12 minutes. That is the app's rule (`isTornadoNow`), so it isn't counted.

## Faults
1. **Mended: special marine warnings were lost** while the archive stands in (April 27, 2011).
2. **Mended: the night alarm stayed silent for a flood emergency** declared inside a sentence and without the tag: KRLX.FF.W.0050, September 27, 2024. Over the first five days ten more messages count now, all of them real emergencies; none that only mentions one does.
3. **Open: a warning that only mentions an emergency is called one** on the page and in notifications: 2 on Harvey's days and 7 on Helene's ("may be issued", "remains in effect for Jackson County"). **Once it hid the real one:** KGSP.FF.W.0066 said on September 26, 2024 at 5:54 PM that an emergency "will be issued" for Mountain Island Lake. The app told of a "Flash Flood Emergency" at once. When it was really declared, at 6:09 AM the next day, nothing more was told, because that danger had been told already. (The table's reader goes by the words alone too, so it doesn't show this.)
4. **No cure needed: an emergency before its time in the look back.** Only the archive's 2011 data does that. On December 10, 2021 it is right before, during and after, at three moments.

## The first page of a place
On a slowed phone (6 times) most of the first call's extra time is building the first clock format, about 175 ms. The first comparison of two names while sorting and the rule for test messages come after it. No cure was made.

## Not tested
The map's drawing, Special Weather Statements, river floods, hurricane and storm surge warnings by zones, Canada, browsers' push, Spanish, a phone. Of Android only `NightRulesTest`, run with plain Java and not in the app. In the winter run, how the real server lists a bulletin that has run out before its warning (5,043 of the 229,008 looks): I took it as still listed.
