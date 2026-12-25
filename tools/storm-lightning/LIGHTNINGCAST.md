# LightningCast: can it be compared?

Looked 2026-12-25. **Its forecasts: no public archive found for any of our days. The model itself: published, but this machine's network refuses its page.** Nothing was counted. Until then the wording stays: over the MRMS chance only, LightningCast wasn't compared.

## Looked at
- **noaa-goes16, noaa-goes19, noaa-mrms-pds:** no LightningCast among their folders.
- **Zenodo**, by its author: record 14261376 has example forecasts for 30 days, but over Mexico and South America, and record 24347513 holds teaching data from the satellite. By their descriptions neither has forecasts for the 48 states. Not downloaded.
- **Web search:** forecasts are shown live and sent to the weather service; NOAA said in 2025 it was to become operational in 2026. Whether it has, and whether files are public since, wasn't found.
- **The model:** search results describe a repository, gitlab.ssec.wisc.edu/jcintineo/lightningcast, that runs live "or on archived cases" from four channels of the GOES satellite (2, 5, 13, 15), whose archive is open to us. There is also a package at cimss.ssec.wisc.edu/csppgeo. **Not read, both hosts are refused:** whether the trained weights are in it, under what licence, how it is run.

**Refused hosts:** vlab.noaa.gov, gitlab.ssec.wisc.edu, cimss.ssec.wisc.edu.

## The plan, if the model may be used (written before anything is seen)
1. **First the licence and the weights.** If they aren't free to use, it ends here.
2. **Days:** open days only, the 57 the frozen version didn't learn from; at most the six daytime and evening times with the most first strokes over all days, if computing is short. Never the check days before their one count.
3. **The same "now":** the newest satellite picture that was there 30 seconds before, by its real upload.
4. **It forecasts something else, so three counts, none hidden:** LightningCast gives the chance of any flash seen by the satellite within 60 minutes. Ours is a stroke to the ground within 10 km in 30 minutes.
   - a. Our question: first strokes seen at the same ground, its chance taken as the highest within 10 km and at the place, the better one counts for it.
   - b. Its own question: any satellite flash within 10 km in 60 minutes, first ones only. Ours was never trained for it, and this count is the fairer one to LightningCast.
   - c. Honest chance: ours as it is, LightningCast through one curve made on other days.
5. **Said before:** a gain in a. alone is not "better than LightningCast". Only a. and b. together would be, and then on new days.
