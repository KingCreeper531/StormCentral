# LightningCast: can it be compared?

Looked 2026-12-25. **Its forecasts: no public archive found for any of our days. The model itself is published, with its trained weights, as free software (GNU GPL 3), and runs on archived satellite pictures.** Until it is counted the wording stays: over the MRMS chance only, LightningCast wasn't compared.

## Looked at
- **noaa-goes16, noaa-goes19, noaa-mrms-pds:** no LightningCast among their folders.
- **Zenodo**, by its author: record 14261376 has example forecasts for 30 days, but over Mexico and South America, and record 24347513 holds teaching data from the satellite. By their descriptions neither has forecasts for the 48 states. Not downloaded.
- **Web search:** forecasts are shown live and sent to the weather service; NOAA said in 2025 it was to become operational in 2026. Whether it has, and whether files are public since, wasn't found.
- **The model:** search results describe a repository, gitlab.ssec.wisc.edu/jcintineo/lightningcast, that runs live "or on archived cases" from four channels of the GOES satellite (2, 5, 13, 15), whose archive is open to us. There is also a package at cimss.ssec.wisc.edu/csppgeo. Read later the same day, after the hosts had been allowed: version 1.4.4 holds the weights (`static/fit_conv_model.h5`, SHA-256 debb1a8d…). By its own notes it learned from 2019 to 2021 and was checked on 2022. **None of its code or weights are in this repository:** whoever passes them on must do so under the same licence.

**Still refused:** vlab.noaa.gov.

## The rules (2026-12-25, before the model was run on any day that counts)
**Our side:** the frozen version, untouched. **Its side:** LightningCast's own weights, fed as its package does it: channels 2 and 5 as reflectance, 13 and 15 as temperature, squeezed to 0 to 255 with its limits; the place read where a cloud 9 km high above it appears, its own correction. The network is run in its own framework, the steps around it are written anew. Small gaps in a picture are filled from the nearest pixel; a picture with more than 1 of 100 pixels bad is dropped, and that time then for both sides.

**Days and times:** `cast-days.txt`, the 46 open days of 2023 to 2025 that neither side learned from (some lie next to a learning day of ours, which helps us a little, if anything). Six times each: 18:05, 20:05, 22:05, 00:05, 02:05 and 04:05 UTC, those with the most first strokes over all open days. All 81,270 places, also where no storm is yet, because that is what LightningCast is made for.

**The same "now":** the newest picture whose four files were all there at that moment. *(Changed in its favour after a trial on one learning day, before any count: by the rule used for our side, 30 seconds before, its newest picture often misses by a second and it would get one that is 5 minutes older. Ours keeps the stricter rule.)*

**Three questions, because the two promise different things.** Always first ones, within 10 km, places at a moment:
- **S, its own:** a flash seen by the satellite in the next 60 minutes, none in the 30 minutes before.
- **M, between:** a stroke to the ground in the next 60 minutes, none in the 30 minutes before.
- **A, ours:** a stroke to the ground in the next 30 minutes, none in the 30 minutes before.

**The same ground:** for S what LightningCast's 50% within 10 km covers, for M and A what the MRMS 50% covers, as always. The other ground is printed too. LightningCast may be read at the place or as the highest within 10 km; for each question the reading that sees more counts for it, which favours it.

**What decides, for each question by itself:** the difference in first ones seen, 99% range, blocks of 5 days, also without the three biggest days. Both ranges above zero: ours is ahead there. Below: LightningCast is. Otherwise: no difference shown.

**Printed beside it, deciding nothing:** the MRMS chance as it is and moved along; day and night apart (18 to 22 and 02 to 04 UTC), because two of its four channels are blind at night; places where no flash is within 25 km yet; the Brier score of both for A and S, each through a curve made on other days.

**Said before:** these are open days, 46 of them. Whatever comes out is "on open days", needs new days before anybody is told, and "better than LightningCast" is said only if ours is ahead in all three. Being ahead in A alone means only that ours answers our question.
