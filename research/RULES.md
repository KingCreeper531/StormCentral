# How Storm Central tests an open question about weather

One question, one folder (`research/<name>/`), one branch. A clear "no" is worth as much as a "yes", and "can't be decided with this data" is an answer too.

## 1. What's known, before any data
- `KNOWN.md`: what is settled, what is open, how others tested it, with links. Only what was really read counts as read; an excerpt from a search is marked as one.
- If somebody has answered it well, say so. Then test the part that's still open, or stop.

## 2. The rules, before any result
- `PLAN.md`, pushed before the first real number: at most four ideas, one main number for each, and in advance what counts as yes, as no and as undecided. For "it makes no difference": how small a difference could still be seen.
- A run on made-up data first: does the calculation find an effect that's there, stay quiet when there's none, and what does a measuring error do to it?

## 3. Days
- The unit is the day, not the storm: storms of one day aren't independent. Neighboring days stay together.
- Open days are for building. Closed days (a third at least) are drawn with a fixed seed before anything is looked at, and opened once, after the final rules are pushed. Days other tests here have used are marked.
- Ranges are 95%, from drawing whole days again. Several ideas: corrected for it (Holm). Every result also without its biggest day.

## 4. Things that fool people
- **People:** reports follow people, roads, daylight and phones. Where radar or satellites can answer, they do.
- **Radar:** it sees more nearby and lower down. Always the same distance and beam height in both groups. Its software changed over the years.
- **Weather:** two groups that differ in heat, moisture or wind differ in storms. Compare like with like: the same day, or the same place in the same season with the same surroundings from the model.
- **A fake control for every idea:** the same calculation on something that can't have an effect (a city moved to where there's none, tomorrow's smoke, a river mirrored). If the fake shows something too, the real one is worth nothing.
- **Looking twice:** whatever was tried and dropped is written down with its number.

## 5. What may be said
- "Goes together with", not "causes".
- Nothing that lets anybody feel safe in a warning. If a result could, it's written the other way round, with what to do.
- Every number with its range, its number of days and what wasn't tested.

## 6. Being a good guest
- Amazon's open data (`*.amazonaws.com`): at most 4 downloads at a time. Iowa State and NOAA's own servers: one at a time, with a pause of a second, never the same thing twice.
- A host that's refused stays refused: go on with the rest, and name it once at the end.
- Raw data stays out of the repository; scripts, settings, small tables and results go in, so anybody can run it again.
