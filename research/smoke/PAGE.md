# For the Discoveries page: two entries

In the form of `website/discoveries.html` on main, ready to paste. Every number is from `open.txt`, `closed.txt` and `README.md`.

- **Place and mark:** neither is a find, so I'd put both under "What didn't work", the first one first. The first was checked on new days, but the answer is "undecided", so "Held up on new days" would say too much.
- **When they go live:** take "Does wildfire smoke change storms?" out of "Four more questions we're working on", and change the "Four".
- **No papers named:** we could only read search excerpts, so there's no "Known" line.
- **Please keep:** "at the same energy", the line about danger, and that a real effect could still hide. Not "smoke makes no difference".

## Entry 1

```html
        <article class="find" id="smoke-storms" aria-labelledby="smoke-storms-t">
          <div class="find-text">
            <p class="find-meta"><span class="mark no"><svg aria-hidden="true"><use href="#m-no" /></svg>Didn't work</span> <span>December 2026, checked on 613 days kept closed until the end</span></p>
            <h3 id="smoke-storms-t">Do storms in wildfire smoke make more hail or lightning? We couldn't tell</h3>
            <p>
              We compared storms in smoke with storms in clean air on the same day, at the same energy. The hail size on radar was 4% higher in smoke and the
              lightning 3% higher. Both are so close to zero that it can be chance.
            </p>
            <p>
              That doesn't mean smoke does nothing. Our smoke map is sometimes wrong, and that makes any effect look smaller than it is.
            </p>
            <p class="find-note">This says nothing about how dangerous a storm in smoke is, and it's no reason to take a warning less seriously.</p>
          </div>
          <figure class="fig">
            <figcaption>Storms in smoke, when storms in clean air at the same energy are 100. The pale part is where the true number can lie, if the smoke map is right.</figcaption>
            <ul class="bars">
              <li><span>Clean air</span> <b>100</b><i style="--w: 83.3%"></i></li>
              <li class="hit"><span>Hail size on radar, in smoke</span> <b>99 to 110</b><i style="--w: 92%; --from: 89.9%"></i></li>
              <li class="hit"><span>Lightning, in smoke</span> <b>95 to 111</b><i style="--w: 92.3%; --from: 86.1%"></i></li>
            </ul>
          </figure>
          <details>
            <summary>How we tested it<span class="sr">: storms in smoke</span></summary>
            <dl>
              <dt>The test</dt>
              <dd>
                NOAA's HRRR model says where the smoke is. For each storm we took the smoke in the air flowing toward it, two to three hours earlier. Then
                we compared storms in smoke with storms in clean air on the same day, within 500 miles and 2 hours, and allowed for differences in energy,
                wind and moisture. Hail size is NOAA's estimate from radar, the lightning is counted by satellite. We ran everything again with
                fake smoke: tomorrow's, and that of the same date in other years. The rules were written down first, a second AI went through them, and
                about two thirds of the days were opened only at the end, once.
              </dd>
              <dt>More numbers</dt>
              <dd>
                On the days kept closed, 4,251 storms in smoke could be compared, on 164 days. Hail size: 4.3% more (95% range 0.7% less to 10.4% more).
                Lightning: 2.6% more (4.6% less to 10.8% more). Tomorrow's smoke gave 0.1% less hail (4.9% less to 4.9% more) and 2.0% less lightning
                (11.0% less to 7.7% more). On the 299 days we worked with before, it was 3.9% more hail (2% less to 11% more) and 3.8% more lightning (9%
                less to 17% more).
              </dd>
              <dt>How sure we are</dt>
              <dd>
                By our own rules, hail is undecided. For lightning, there's no difference that we could have seen. We think the errors of the smoke map
                leave only about 41% of a real effect. Allowing for that, and for asking four questions at once, hail could be anywhere from 5% less to
                33% more, and lightning from 15% less to 35% more. The hail number also leans on the summer of 2021: without its smoke it's 0.9% more (4%
                less to 8% more).
              </dd>
              <dt>What it doesn't tell you</dt>
              <dd>
                Smoke dims the sun, so it may change how much energy there is, or keep storms from forming at all. We didn't test either. 46% of the
                storms in smoke had fewer than five storms in clean air to compare with, so they aren't in this. They were in thicker smoke and
                smaller. &ldquo;Clean&rdquo; means no smoke, not no haze. Real hail on the ground, what the smoke is made of, and the months October to
                April weren't tested.
              </dd>
            </dl>
          </details>
        </article>
```

## Entry 2

```html
        <article class="find" id="thick-smoke" aria-labelledby="thick-smoke-t">
          <div class="find-text">
            <p class="find-meta"><span class="mark no"><svg aria-hidden="true"><use href="#m-no" /></svg>Didn't work</span> <span>December 2026, tried again on new days</span></p>
            <h3 id="thick-smoke-t">Thick smoke looked like it makes more lightning. On new days that was gone</h3>
            <p>
              On the first days we looked at, storms in thick smoke had 30% more lightning than storms in clean air at the same energy. But where the
              thick smoke only arrived the <em>next</em> day, storms already had 37% more, and tomorrow's smoke can't cause today's lightning.
            </p>
            <p>
              So it was probably the weather that comes with such smoke, or chance. On the days we had kept closed, storms in thick smoke had 6% less
              lightning, which can be chance too.
            </p>
            <p class="find-note">This says nothing about how dangerous a storm in smoke is.</p>
          </div>
          <figure class="fig">
            <figcaption>Lightning, when storms in clean air at the same energy are 100</figcaption>
            <ul class="bars">
              <li><span>Thick smoke, first days</span> <b>130</b><i style="--w: 94.9%"></i></li>
              <li><span>Thick smoke only tomorrow, first days</span> <b>137</b><i style="--w: 100%"></i></li>
              <li class="hit"><span>Thick smoke, new days</span> <b>94</b><i style="--w: 68.6%"></i></li>
            </ul>
          </figure>
          <details>
            <summary>How we tested it<span class="sr">: thick smoke</span></summary>
            <dl>
              <dt>The test</dt>
              <dd>
                The same as for <a href="#smoke-storms">all storms in smoke</a>, only with at least twice as much smoke above the ground (60
                milligrams per square meter instead of 30). &ldquo;Only tomorrow&rdquo; means that the storm itself grew in clean air. It was a side look from the start. After the first days we wrote down that it decides nothing,
                because tomorrow's smoke did just as well.
              </dd>
              <dt>More numbers</dt>
              <dd>
                Lightning, first days: 30% more (95% range 4% to 59% more), from only 277 storms on 31 days. Thick smoke only tomorrow: 37% more (11% to
                73% more), 159 storms on 22 days. New days: 6% less (16.9% less to 7.5% more), 1,048 storms on 70 days, and 3% less (17% less to 15% more) with
                tomorrow's thick smoke.
              </dd>
              <dt>Hail is less tidy</dt>
              <dd>
                The hail size on radar was 16% higher in thick smoke on the first days (0.1% less to 37% more), and 27% higher where the smoke came
                tomorrow (9% to 65% more). On the new days it was 6.4% higher (0.3% to 14% more), and tomorrow's smoke showed nothing (1.4% less; 10%
                less to 6% more). That's just above zero, and it was one of many side looks. With that many, one or two come out like this by chance, so
                we don't count it.
              </dd>
              <dt>What it doesn't tell you</dt>
              <dd>
                Whether thick smoke changes lightning a little. The new days leave room for that in both directions. Storms without
                enough clean air near them to compare with are missing here too, and those were in thicker smoke on average.
              </dd>
            </dl>
          </details>
        </article>
```
