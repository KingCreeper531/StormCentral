# A hidden live run that counts as a proof

What a run on a server has to write down from January 2027 on, so that spring 2027 is a proof nobody can fool, us included. Nothing here is switched on yet; that needs the owner's yes. It adds to RULES.md: same marks, same truth, same limits.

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
- the marks that begin, for both levels
- what was missing, and errors in words

## 3. Where, and whose clock
In a storage bucket of its own at a provider that sets the upload time itself, for example Cloudflare R2 (`uploaded`) or Amazon S3 (`LastModified`).
- The one who uploads can't choose that time. A file uploaded again gets a later time, never an earlier one. **So cheating with it only makes us worse.**
- A lock on the bucket for at least a year: nothing is overwritten or deleted. Whoever owns the account can lift the lock, but the chain and the numbers show what is gone.
- The server's key may write there and nothing else. It writes only if the name isn't there yet.

## 4. A second clock that belongs to neither us nor the provider
- **Once an hour** the SHA-256 of the newest file goes to a public time-stamping service (RFC 3161), better to two different ones. The signed answers are stored beside the files. Because of the chain one stamp covers every file before it.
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
It has the sealed book, the lock on closed days, a line for every file and nobody looking. What it still needs to count as this proof:
1. **Every calculation is uploaded at once** as its own file (parts 2 and 3). A book on the server's own disk with an hourly seal leaves the times inside the hour to the server's word, and half an hour is all a mark lasts.
2. `registration.json` with the first and the last day, public before the first day.
3. The hourly seal also goes to a time-stamping service (part 4).
4. In each line: the source files with their upload times, and storms from a first chance of 0.004 on.

**When it may start.** The first counted day is the first 12 UTC that comes at least a day after the registration is public. The keeper gives that date once a version is frozen, and nothing starts without the owner's yes.

**Trying it out before.** The live stores can be tried on real weather without a proof day being lost, as long as nothing about the storms gets out: only times, sizes, delays, errors and memory may be stored or shown, no chance, place or mark. Days before a version's registration never count for it.
