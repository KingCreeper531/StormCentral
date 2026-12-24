# A second look: can ProbTor alone make the TVS marker more honest?

Written 2026-12-24 01:40 UTC, before the counts it asks for were made. **This is not a proof.** The proof days were already open: the numbers of ProbTor and TVS on them were known when this was asked. Only the threshold comes from the choice days alone.

- TVS marks, storms, truth and limits as in RULES-TVS.md. ProbTor takes the place of the network's score.
- **ProbTor's value at a mark:** the highest one at the storm (the object that holds its place or is within 5 km) in the newest ProbSevere file uploaded when the mark begins, at most 10 minutes old. No object there counts as 0%.
- **Without such a file** the mark stays as it is. **Under a tornado warning** it always stays as it is.
- **Lowered:** the value is below the threshold. Tried: 1% to 100% in steps of 1 (1% lowers only marks with 0%).
- **Choosing, on the 72 choice days only:** the highest threshold at which at most 5 of 100 of the right marks are lost, and at most one. If less than a third of the wrong marks is lowered then, the answer is no.
- **On the days of the proof** the same three limits as in RULES-TVS.md: at most 5 of 100 right marks lost on the 60 random days, the same at the 800 tornadoes, and at least a third of the wrong marks lowered with right out of 100 rising (90% range above zero).
