# What is known: sudden rises of lightning and tornadoes

Checked on 2026-12-24. **[full]**: read in full. **[excerpt]**: only what a search showed, not checked against the page. The journals, NASA's and NOAA's report servers refused this session, so the most important papers are excerpts here. The verdict stands under that condition. Late that evening NOAA's and the NSF's archives opened; what they added is at the end, under "Read after the rules were fixed".

## The rule being tested
Schultz, Petersen and Carey (2009, 2011), in the words of Miller, Ellis and Keighton 2015 [full] ([PDF](https://www.weather.gov/media/rnk/research/2015-JOM8.pdf)):
- Flashes per minute as means of two minutes. The rule only runs above 10 a minute.
- Six earlier means give five changes. If the new change is larger than twice their standard deviation, it is a jump.
- A jump ends when the change is zero or below; two jumps at most 6 minutes apart are one [excerpt of 2011].
- The papers warn for 45 minutes after it. Which kind of standard deviation is meant isn't said.

## What others counted: severe weather of all kinds
| Study | Read | Found of 100 | Wrong of 100 alarms |
|---|---|---|---|
| Schultz 2009, 107 storms, ground network, followed by hand | excerpt | 87 | 33 |
| Schultz 2011, 711 storms, the same | excerpt | 79 | 36 |
| Weather service test 2013, 131 storm days, automatic | full (slides) | 64 to 81 | 75 to 84 |
| Miller 2015, automatic | full | 81 to 88 | 87 to 90 |
| Curtis 2018, satellite, 930 storms | excerpt | 68 | 82 |
| Erdmann and Poelman 2023, satellite, tuned ([paper](https://journals.ametsoc.org/view/journals/apme/62/11/JAMC-D-22-0144.1.xml)) | excerpt | 60 to 70 | about 40 |

The good early numbers came from storms followed by hand. Counted automatically with the published settings, most alarms are wrong. Only the version tuned for the satellite reports about 40.

## Tornadoes alone
- **Erdmann and Poelman 2025** ([paper](https://nhess.copernicus.org/articles/25/1751/2025/)) [excerpt]: 48 of 100 tornado storms had a satellite jump, 70 a sudden drop.
- **Williams and Carey 2015** [excerpt], northern Alabama: found before 68 of 100 supercell tornadoes and 38 of 100 in squall lines.
- **Watabe 2026** ([preprint](https://doi.org/10.5281/zenodo.23656529)) [full]; not reviewed, largely made by an AI: jumps in the half hour before 35 of 53 strong tornadoes, 33 expected by chance. For severe weather of all kinds, jumps moved to random times within the same storm did as well: it mattered which storm jumps, not when. No radar, no whole days, and its own positive controls failed.
- **Several case studies** [excerpt]: lightning rather falls shortly before the tornado.
- **Stough and others 2017** [excerpt]: 70 of 100 jumps in supercells came within 10 minutes of growing rotation. So a jump may only repeat what the radar shows.

## NOAA's ProbTor
Version 2 uses the ground network's flash density beside the rotation, version 3 satellite lightning as well [excerpts]. How much lightning there is, is already in use. A jump is not among its inputs, but **it was among the candidates** (corrected, see the end).

## What seems open
No source was found that (1) counts false alarms of jumps for **tornadoes alone**, or (2) asks whether a satellite jump adds to the **radar's rotation**, or (3) does either over whole days. The hints point to little or nothing.

## The satellite's weak points
- It finds 74 of 100 flashes by day and 82 by night (2018), but only 25 to 50 from the Great Plains to the Pacific Northwest, and fewer in storms with hail (NOAA's [validation guide](https://www.ncei.noaa.gov/sites/default/files/2021-08/GOES16_GLM_FullValidation_ProductPerformanceGuide.pdf)) [full]. So it is weakest in the storms in question.
- Positions are already moved for the height of the cloud top, by an assumed height: 14 km at the equator, 6 km at the pole, since October 15, 2018 [full]. Typical error 3 to 3.5 km; a pixel is 8 to 14 km wide.
- Flashes of more than 3 seconds or 100 parts are cut [excerpt], mostly large ones behind squall lines.
- Changes: October 2018 (heights), February or April 2019 (threshold), July 25, 2019 (filter). This test begins on October 15, 2020, after all of them. GOES-19 took over from GOES-16 on April 7, 2025. Later changes of the software weren't found, which doesn't mean there were none.

## Read after the rules were fixed (2026-12-24, 23 UTC)
The rules were final and the closed days were already being calculated, no number seen. Nothing here changed a rule. The journal's own site ([journals.ametsoc.org](https://journals.ametsoc.org)) answers, but blocks programs from its articles, so Schultz 2009 and 2011, Stough 2017 and Erdmann and Poelman 2023 stay excerpts. arXiv and the NSF archive have nothing under "lightning jump" in their own search. Relevant passages read, not every page:
- **Cintineo and others 2020**, how ProbSevere 2 was built ([NOAA copy](https://repository.library.noaa.gov/view/noaa/43217/noaa_43217_DS1.pdf)): the strength of the jump by Schultz's rule and the change of the flash rate, both from the ground network, stood on the list of possible inputs. ProbTor got neither, but the flash density, paired with the rotation at 3 to 6 km. By their rule of thumb each model got at most one lightning input. So the flash density was preferred; how the jump did isn't reported. This **corrects** the text above: somebody did look at a jump beside rotation, without publishing the number. ProbTor was also taught with severe storms without a tornado as the opposite, not with all storms.
- **Sharma and others 2021** ([NSF copy](https://par.nsf.gov/servlets/purl/10294272)), one Oklahoma supercell: three jumps, one of them 3 minutes *after* a tornado report. They quote Stough 2017 as 19 supercells with at least 70 of 100 jumps within 10 minutes of growing rotation, and Murphy 2017 with 50 of 100 severe events found and more than 85 of 100 alarms wrong.
- **Murphy and others 2024** ([NOAA copy](https://repository.library.noaa.gov/view/noaa/64107/noaa_64107_DS1.pdf)), five ways to follow storms with this satellite: a jump of more than 50 of 100 in a tornado storm came from the way the storm was outlined, not from the storm. Outlines from radar gave the steadiest counts but miss some flashes. This test uses radar outlines.
- **Mecikalski and others 2021** ([NOAA copy](https://repository.library.noaa.gov/view/noaa/31706/noaa_31706_DS1.pdf)): radar, satellite and lightning together for severe storms, jumps expressly left for later work.

What seems open stays open: no published number was found for what a satellite jump adds to the radar's rotation for tornadoes.
