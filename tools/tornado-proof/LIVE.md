# A hidden live run that counts as a proof

**The rules of the run that is planned for February 1 to June 30, 2027 stand in [`LIVE-PROOF.md`](LIVE-PROOF.md)** (2026-12-28), what its server needs in [`LIVE-RUNNER.md`](LIVE-RUNNER.md). Where they differ from this page, they count: outside stamps every 10 minutes in place of the locked bucket (part 3), a rule for repairs (part 6), and the live run is a proof beside the count from the archives, not in its place (part 8).

What a run on a server has to write down from January 2027 on, so that spring 2027 is a proof nobody can fool, us included. Nothing here is switched on yet; that needs the owner's yes. It adds to RULES.md: same marks, same truth, same limits.

## In plain words, to decide by (2026-12-25)
**What runs.** A small program on one computer that is always on. Every two minutes it reads the weather services' public files, lets the frozen model judge each storm, and puts the answer into a locked store at once. It shows nothing to anybody and warns nobody. Months later its answers are compared with the tornadoes that really came.

**What it costs.** The cheapest rented server that is enough has 2 GB of memory or more: **about 6 to 8 euros or dollars a month,** so roughly 30 to 45 from February to June. *(From price trackers, around 5.50 euros plus 0.50 for an address, without tax. The provider's own page can't be opened from here, so check it before ordering.)* The store costs nothing at Cloudflare: about 22,000 small files and under half a gigabyte a month, where [a million files and 10 gigabytes a month are free](https://developers.cloudflare.com/r2/pricing/). The time stamps are free too, but haven't been tried.

**What is stored.** Time, place and chance of every storm it looked at, which source files it used, and when. No personal data, nothing about users of the app.

**Who can see it.** Only the owner of the account and the one who keeps the proof, and neither looks at outcomes before the end. In public there is one checksum a day; it shows that nothing was changed later, and tells nothing about the marks.

**What it proves, and when.** That the marks really were there in time, before anybody could know the outcome, on a whole spring. A provisional number comes in July 2027, the final one about October, when NOAA's records for June are complete. It doesn't prove that people are helped by the marks.

**What we get without it, for nothing.** The days themselves. Every day since December 24, 2026 is closed to all who build a model, and NOAA's archives keep its data. So a later version can be tested on them from the archives, once at least 150 days are together (late May 2027), without any server. **What only the live run adds:** that the files truly came as early as we assume, that the program copes with a real storm day, and that nobody has to take our word for it. Two things speak for the assumed times already: a six-hour try, and a recount with the real delays of 560 days.

**So it isn't needed to go on** (how the days are used without it: `UNSEEN.md`). It is the strongest proof for others, not the only fair test for us.

**Could it run for nothing?** Perhaps, with less certainty:
| | cost | what would be missed |
|---|---|---|
| **A small computer at home that is always on,** such as a Raspberry Pi with 4 GB | 1 to 2 euros of power a month | Hours without power or internet: tornadoes in that time count as missed, for us alone. On the biggest days 7 GB of download, and maybe too slow: a rented core needs 2 seconds for a scan, there it was never tried. A day on an old storm day would show it |
| **Oracle's free server** | nothing | It can be taken away: free machines that have little to do are reclaimed, and ours has little to do on most days. Getting one is said to be hard, and the free size was halved in 2026 *(from reports, Oracle's own page can't be opened from here)*. A gap in April would hurt the whole proof |
| **GitHub's free runs** | nothing | Don't fit: they stop after six hours, start late, and aren't meant for this |

The proof itself is as good on a home computer as on a rented one, because the clock is the store's, not the computer's. Only the gaps are the risk. **If it is worth doing, 6 to 8 a month is the honest price;** a home computer is worth one trial day first.

**When to decide.** By the middle of February, to begin by the end of it. Of the tornadoes from January to June, 9 of 10 come from March on (open days of 2020 to 2025). Later is possible, but each week of April or May that is missing costs a lot. It only makes sense for a version that has passed its block, or together with one.

---

**The idea in one line:** every word of the model is stored the moment it is said, in a place whose clock isn't ours, and nothing said later counts.

## 1. Before the first day
One file, `registration.json`, public and stamped (part 4) before the first day it counts:
- the version: SHA-256 of code, models, levels, package list and container image
- the strong level and the weaker one
- the first day and the last day. The last day is June 30, 2027, or the 150th day if that is later. It isn't moved afterwards, whatever comes out.
- what will be counted: the four limits of RULES.md, once

**Every version that runs is registered, and every registered version is reported,** also a bad one. Otherwise five could run and the luckiest be shown. A changed version is a new one: new registration, new first day.

## 2. Every two minutes: one file
Each calculation writes one, **also when there is no storm, and also when a source is missing.**

`live/<version, 12 characters>/<day>/<YYYYMMDDTHHMMSSZ>.json.gz` holds:
- the version's hash, and a number that goes up by one each time
- **the SHA-256 of the file before it.** So a file that is changed, left out or slipped in later shows.
- when the calculation began and ended by the server's clock, and how far that clock is off
- every source file used: name, size, checksum, the provider's upload time, and when we had it. For the radars' live pieces, which aren't kept, their SHA-256 as well
- **every storm with a first chance of 0.004 or more:** id, place, motion, first chance, ProbTor, the network's values, second chance. So other levels can be counted later without calculating anything again
- the marks aren't stored: they follow from these storms by the judge's rule and the level. The registration names the judge's version for that
- what was missing, and errors in words

## 3. Where, and whose clock
In a storage bucket of its own at a provider that sets the upload time itself, for example Cloudflare R2 (`uploaded`) or Amazon S3 (`LastModified`).
- The one who uploads can't choose that time. A file uploaded again gets a later time, never an earlier one. **So cheating with it only makes us worse.**
- A lock on the bucket for at least a year: nothing is overwritten or deleted. Whoever owns the account can lift the lock, but the chain and the numbers show what is gone.
- The server's key may write there and nothing else. It writes only if the name isn't there yet.

**Cloudflare R2 is enough** (decided 2026-12-24 22:18 UTC, after reading its documents; the table is in `tools/tornado-live/README.md` on tornado-together). Its lock can be lifted by the account's owner, so the lock alone proves nothing. Together with the chain, the outside stamps and the daily public hash it does, on these conditions:
- **Each file is written in one piece** (PutObject, only if the name is free), never as a multi-part upload. At Amazon a file sent in parts carries the time at which the upload was *begun*, as far as I remember; what R2 does isn't said. If it is the same there, somebody could begin an upload now and fill it an hour later. A file sent in parts doesn't count; it can be told by its ETag, which ends in a hyphen and a number.
- **The lock covers the whole bucket,** until a date at least a year after the last day, and it is set before the first counted file.
- **Two outside stamps an hour** (part 4). A file whose upload time is later than the first stamp that covers it, or that no stamp covers, is looked into and named in the result.
- **A second pair of eyes:** the keeper gets a key that may only read. Once a day the list of all files (name, size, checksum, upload time) is copied and its SHA-256 goes into the public branch. After that no upload time can change unnoticed.
- **Tried once before the registration, with made-up files** and nothing about any storm: does the upload time follow R2's own clock, also when a file, a copy or an upload in parts tries to say something else; does the lock stop overwriting and deleting; is the server's key refused when it tries to change the lock. The answers go into the README.

## 4. A second clock that belongs to neither us nor the provider
- **Twice an hour** the SHA-256 of the newest file goes to a public time-stamping service (RFC 3161), better to two different ones. The signed answers are stored beside the files. Because of the chain one stamp covers every file before it.
- **Once a day** the day's last hash, the number of files and the stamps go into a public branch. Hashes tell nothing about the marks, so the run stays hidden.

Not tried yet: the time-stamping services can't be reached from the machine this was written on.

## 5. What counts
- **A mark begins at the upload time of its file, by the provider's clock.** Not at the time in the name or inside it. It stands where the storm has moved to by then.
- Nothing is calculated again or filled in later.
- **When the run is down, it has no marks,** and tornadoes in that time are missed. ProbTor, TVS and the warnings count all the time. The hours without a file are reported. A second number for only the hours it ran may be shown, but doesn't decide.
- ProbTor, TVS and warnings come from the public archives as always, by judge.py.
- Truth is NOAA's Storm Events for all of the days, which is out about three months after the last one. A count from the first reports can come earlier, but it is called provisional.
- **Counted once, by the keeper,** not by a session that builds the model.

## 6. Who may look before the end
Nobody compares marks with tornadoes, reports or warnings before the last day. Allowed at any time: are the files there, how long a calculation takes, which sources were missing, how many marks a day.

If that shows a fault and the code is changed, it is a new version (part 1).

## 7. A check without any tornado
Once a week the keeper takes three hours at random, calculates them again from the public archives with the same version, and compares the marks. That shows whether the times assumed in all the tests so far were honest. It is the one thing that no test on old days can show.

## 8. How it fits the rest
- These are the days of the unseen block in RULES.md. For a version registered before them, the live run is its count there. Another version may only use days after its own registration.
- The live run doesn't replace the exam and the block, and doesn't have to wait for them.
- Most tornadoes come from March to June. A version registered by the end of February loses little. One registered in April misses most of the season.
- January to June has more tornadoes than an average half year. "Right of 100" is therefore higher than over a whole year, for ProbTor as well. The result has to say so.
- It proves how good the marks are at the time they are stored. It says nothing about how people use them.

## 9. The loop that exists (`tools/tornado-live` on tornado-together, read 2026-12-24 22:09 UTC)
Since bfcd4b04 it writes one chained and numbered file for every calculation, with the version, the sources (size, SHA-256, upload time, when read) and every storm from a first chance of 0.004 on, and it runs only the version in `registration.json`, from its first day. What is still missing needs an account and the owner's yes:
1. the upload into the locked bucket, at once after each calculation (part 3)
2. the time stamps twice an hour (part 4)

**When it may start.** The first counted day is the first 12 UTC that comes at least a day after the registration is public. The keeper gives that date once a version is frozen, and nothing starts without the owner's yes.

**Trying it out before.** The live stores can be tried on real weather without a proof day being lost, as long as nothing about the storms gets out: only times, sizes, delays, errors and memory may be stored or shown, no chance, place or mark. Days before a version's registration never count for it.

## 10. If a frozen version is shown live, as an experiment somebody switches on
Written 2026-12-28 21:06 UTC as the keeper's answer to the joining session's plan (`tools/tornado-together/LIVE-PLAN.md`, ceba17eb0). Confirmed as it stands by the parent session on 2026-12-28, 21:08 UTC, which stays away from the live page itself. Nothing starts without the owner's yes; the machine is to be decided on in late February 2027, before the storm season. Parts 1 to 9 are about a hidden run that is a proof. **This one is seen, so it proves nothing,** and the count stays the frozen program on the archives (`UNSEEN.md`).

**Does being seen spoil the days?**
- **Not for the versions that are frozen.** They can't be bent any more, and neither can their last day (June 30, 2027), the limits or the way they are counted. Whatever is still open about October's count is fixed before the first day somebody sees a mark.
- **Not for a later version's test either,** because it counts only on days that begin after its own freeze. But what was seen may have shaped it. So days that were shown live before its freeze never count for it, also not from the archives, and blocks 2 and 3 hold none of them.
- **It can help version 2 a little:** somebody who sees a mark looks harder, and a tornado that is seen gets into NOAA's record. Version 1 has no such help. So the number of people who had it switched on is kept for each day, only the number, and October's result names it.

**Who may see it**
1. Nobody who builds, joins or keeps a tornado model, and nobody who decides which version is next: that includes the parent session. They don't open the page, its files or logs, and don't ask how it did.
2. Whoever watches may say to them that it runs or doesn't, nothing about marks or storms. If something slips out, the day and what was said go to the keeper and into the ledger.
3. Marks stay out of everything that lasts or travels: the time slider, replays, saved pictures, posts, notifications, the pictures on air. No page and no message counts hits before October's count.
4. Errors reach the builders without place, storm or number of marks.

**What is shown**
5. **Only the strong level.** The four limits were met by that one; the weaker was only reported.
6. A mark that was there before a silence comes back only with its old beginning and only within its 30 minutes. After more than 30 minutes of silence it is a restart.
7. Every change of the live program gets a new checksum and a line saying why. The reason may be an error or a source, never how the marks did. Switching it off is always allowed and changes nothing about the count.

**The weekly check, without anybody seeing a mark**
8. A program does all of it: it draws the hours, runs both sides and compares. It tells the keeper only "enough to compare" or "too few", and the share that is equal.
9. **The hours are drawn among those with enough rotating storms,** otherwise three hours of a week are nearly always empty and equal. The program doesn't say which hours, or how many there were.
10. **Two comparisons, only the first can stop it:**
   - *Is it the same program?* The frozen program gets the files that the live run says it had, at the times it had them. At least 99 of 100 chances have to be equal (0.001 apart at most), and every mark.
   - *Were the assumed times honest?* The frozen program on the archives as in the test. This one will differ, because about a quarter of the storm lists come later than the test assumes. What is normal is measured on open days before the start. It is reported, and it stops nothing.
