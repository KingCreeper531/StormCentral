# Readers' findings: spanish

Verdict: READY

## 1. (should) New in this commit: "Unos 0.5 pulgadas", wrong gender wherever "about" stands before inches

fillEs now turns "0.5 in" into "0.5 pulgadas", but six sentences still have the masculine "unos" in front, which only fitted "in" and "mm". Printed with the app's own translator: "Unos 0.5 pulgadas más para las 5 p. m.", "Unos 1 pulgada más para las 5 p. m.", "El pronóstico da unos 3.00 pulgadas en total.", and on a storm's card for hail "Unos 1.75 pulgadas". Before the commit it read "Unos 0.5 in". Places: src/lib/i18n/es/daily.ts lines 48, 49, 323, 328, 329 and src/lib/i18n/es/radar.ts line 355. The meaning is still clear, so nobody is put in danger. It is on screen all day for US users.

**What to change:** Use words without gender: "Alrededor de {amount} más para {time}.", "El pronóstico da alrededor de {amount} en total.", "Alrededor de {size}". Add one check to warning-words.test.ts that no Spanish text has "unos {" or "unas {" before amount or size.

## 2. (should) Existed before: tsunami and five other sea warnings have a Spanish name on the page but an English one in Android's and the closed browser's notifications

I compared all 111 event names from api.weather.gov/alerts/types on the page, in the closed browser's service worker and in Android's Lang.java. Page: "Aviso de tsunami". A closed browser set to Spanish gets the title "Tsunami Warning: Eureka" with the body "Hasta las 12:05 p. m. PST...". Android's list has no entry either. The same goes for Tsunami Watch, Tsunami Advisory, Hurricane Force Wind Warning and Watch, Storm Watch and Freezing Spray Advisory. A Spanish reader cannot tell the warning (act now) from the watch or the advisory. Cause: the page falls back on es/canada-events.ts, which src/lib/push/worker.ts does not load and Lang.java does not have. nws-events.test.ts compares only the names in es/events.ts, so it passes.

**What to change:** Add these seven names to src/lib/i18n/es/events.ts and to EVENTS in Lang.java, with the words the page already shows. Let nws-events.test.ts compare every name in HAZARD_COLORS on the page, in the worker's own words and in Lang.java.

## 3. (should) Existed before: "911 Telephone Outage" is in English everywhere

eventName("es", "911 Telephone Outage") returns the English name on the page, in the closed browser and on Android. It is one of the 111 names on the weather service's list and has its own color in the app. Somebody who reads only Spanish does not learn that calling 911 may not work.

**What to change:** "Falla del servicio telefónico 911" in es/events.ts and in Lang.java.

## 4. (should) Untouched, 1 of 10: "Las tormentas giran" says that storms spin, not that they change course

English: "Storms turn, and new ones form." Spanish: "Las tormentas giran y se forman otras nuevas." (es/radar.ts lines 333, 792, 798). This app uses "girar" for rotation elsewhere ("vientos que giran dentro de la tormenta"; es/outlook-record.ts line 49: "donde giran las tormentas"). The sentence stands right under "Ninguna de las tormentas de la lista viene hacia ti." There it is the only caution that this can change, and in Spanish that caution is lost. Line 43 has the same fault: "pueden crecer, debilitarse o girar".

**What to change:** "Las tormentas pueden cambiar de rumbo, y se forman otras nuevas." In line 43: "pueden crecer, debilitarse o cambiar de rumbo".

## 5. (should) Untouched, 2 of 10: the heat advice can be read as "a library without air conditioning is cooler"

es/opening.ts line 346: "Visita a las personas mayores, enfermas o frágiles. Sin aire acondicionado, una biblioteca o un centro comercial es más fresco." In Spanish "sin aire acondicionado" attaches to the library. "Visita" is also not "look in on": it asks for a visit, where a call would do.

**What to change:** "Pregunta cómo están las personas mayores, enfermas o frágiles. Si no tienes aire acondicionado, ve a una biblioteca o a un centro comercial: allí está más fresco."

## 6. (should) Untouched, 3 of 10: with thunder, somebody in a boat is told to get out of the water

es/lib.ts line 365, the fishing score's safety line (src/lib/science/scores.ts line 247): "get off the water when thunder is audible" became "sal del agua cuando oigas truenos". That is what one tells a swimmer. An angler in a boat is already out of the water and does not learn to go ashore.

**What to change:** "Riesgo de rayos: vuelve a tierra y busca un edificio o un auto en cuanto oigas truenos." Shorter, and exactly the English: "Riesgo de rayos: vuelve a tierra en cuanto oigas truenos."

## 7. (small) Untouched, 4 of 10: "nunca rodees las barricadas" does not clearly say a closed road

es/opening.ts line 404. The commit changed the next sentence of this text but not this one. "Rodear" also means to surround, and in much of Latin America "barricadas" are those of a protest. The instruction "do not drive past a road closure" has to be guessed.

**What to change:** "Nunca camines ni conduzcas por agua de inundación, y nunca pases por donde una barrera cierra el camino."

## 8. (small) Untouched, 5 of 10: two Broadcast lines leave out what makes the shelter safe

es/broadcast.ts line 86: "in a sturdy building, away from windows." is "en un edificio, alejado de las ventanas." The word "sturdy" is missing, so a mobile home or a shed is not ruled out. Line 82: "Move to an interior room of a sturdy building, away from windows." is "Muévase inmediatamente al interior del edificio, alejado de ventanas." There both the interior room and "sturdy" are missing. These come from the weather service's own Spanish phone alerts, but they are weaker than the English beside them.

**What to change:** "en un edificio sólido, alejado de las ventanas." and "Muévase de inmediato a un cuarto interior de un edificio sólido, alejado de las ventanas."

## 9. (small) Untouched, 6 of 10: Broadcast counts flash flood warnings as plain "Inundación"

es/broadcast.ts line 37: "**{n}** Flash flood" is "**{n}** Inundación", and "Tornado, severe, flash flood" is "Tornado, tormenta, inundación". Three flash flood warnings read "3 Inundación", which is the milder and slower kind.

**What to change:** "**{n}** Inundación repentina" and "Tornado, tormenta, inundación repentina".

## 10. (small) Untouched, 7 of 10: a freeze is called "una helada fuerte", stronger than the English and the same as a hard freeze

es/opening.ts line 21: "a freeze" => "una helada fuerte". For a Freeze Warning the page explains "Una helada fuerte ahora o pronto", word for word what it says for a Hard Freeze Warning ("Aviso de congelación fuerte"). Until now "una helada" was taken by frost. This commit made frost "escarcha", so it is free.

**What to change:** "a freeze" => "una helada".

## 11. (small) Untouched, 8 of 10: "Estuvo vigente hasta las la medianoche"

src/lib/push/tell.ts line 176 puts midnightWords(null, "es") = "la medianoche" into "Estuvo vigente hasta las {time}." (es/push.ts line 19). For a warning that ended at midnight and reached the browser late, my run printed: "Estuvo vigente hasta las la medianoche. Abre Storm Central para ver qué está vigente ahora.", on both the 12-hour and the 24-hour clock. fillEs corrects only one o'clock.

**What to change:** In fillEs, drop the "las " before the placeholder when the value begins with "la " or "las ". The case is worth a line in warning-words.test.ts.

## 12. (small) Untouched, 9 of 10: watches, advisories and emergencies get masculine words, and "one" gets the plural

Printed: "Vigilancia de tormenta invernal ... Emitido a las 12:01 p.m." and "Emergencia de tornado ... Emitido a las 12:01 p.m." (es/opening.ts lines 56 to 58; also "Este ya terminó." in line 202). With one: "quedan 1 min", "en unos 1 min", "durante al menos 1 horas". With kilometers: "A unas 8.0 km al oeste." (line 164). All are understood, but they look careless next to a warning.

**What to change:** "Emisión: {time}, {n} min restantes."; "Ya terminó."; "en {n} min aprox."; "durante {h} h o más"; "A cerca de {distance} {side}."

## 13. (small) Untouched, 10 of 10: "Amenaza de incendio" for the day's fire danger sounds like a fire that threatens you

es/daily.ts line 174: "Fire danger is {level}" => "Amenaza de incendio {level}". Printed: "Amenaza de incendio extrema", "Amenaza de incendio crítica". It means how easily a fire would spread that day. The same panel says "El peligro de incendio oficial..." two lines on, so one thing has two names.

**What to change:** "Peligro de incendio: {level}". The level words must then be masculine (bajo, elevado, crítico, extremo). If they are also used elsewhere, use "Nivel de peligro de incendio: {level}" with separate words.

## 14. (small) UNPROVEN, new in this commit: "mitones" can mean fingerless gloves

es/opening.ts, the cold advice: "manoplas" became "mitones". From memory, the Spanish Academy's dictionary describes a "mitón" as a glove that leaves the fingers bare. In Mexico and in US health leaflets it means mittens. I could not open the dictionary from here (host blocked) and found no weather service text with either word. For readers of the first kind the advice against frostbite would say the opposite.

**What to change:** Say it so that both readings are safe: "gorro y mitones o guantes que cubran los dedos".

## Checked

No instruction in this commit can lead somebody in danger the wrong way, and nothing it changed is weaker or stronger than the English in a way that matters.

**The change itself**
- I read every changed line in the web's Spanish files, core.ts, fill.ts, the push worker, Android's Lang, Rivers and AlertsWorker, the new test, and the lifeboat page's texts before and after.
- "Evacúa ahora si te lo indican", "clóset", "No salgas a conducir ahora", "Haz ya lo que digan las autoridades", "hielo granulado" and "Aviso de vientos de tormenta" are clear. Where the weather service has a word for it, they agree with that word.
- I compared the words with weather.gov/mfl/EngSpaDict, the Spanish phone alerts (weather.gov/wrn/wea360) and real Spanish flood and tornado bulletins. Broadcast's "Vire, no se ahogue" is the weather service's own slogan, so it stays.

**Watch, warning, advisory, statement**
- Vigilancia, aviso, advertencia and comunicado are never exchanged. "Boletín" is used only for hurricane centers' advisories.

**Tú and usted**
- The app says tú everywhere. Only Broadcast's advice lines say usted, on purpose.

**Sentences built by code, run in Spanish**
- For every hazard in the app's list, plus tornado and flash flood emergencies: name, action, area, threat, end time, steps, notification title and body, the "ran until" and "right beside" lines, and the meaning now and later.
- Times at 1:05 a. m., 1:05 p. m., noon, 12:30 and midnight, on both clocks: "a la 1:05" is right everywhere. Only midnight fails, in the one sentence listed.
- Hail and rain in inches and millimeters, with one and with several.

**Android against the web**
- All 111 official event names, and 126 text pairs from the Java code by script. The only name differences are the listed ones. Two channel names differ harmlessly ("Lluvia en camino", "Tormentas que se acercan").

**Lengths**
- The longest action is now 35 letters; the old one was 37. The headline's size is worked out from the text's length.

**Tests run one at a time, all pass**
- warning-words, nws-events, alert-name, words, tell and lifeboat.

**Further Spanish files**
- Read in full: opening, alerts, notify, push, events, canada-events, broadcast, practice (all the voice says), sentences, next-hour, gauge, marine, what-came.
- In radar, daily, layers, modes, map-detail, history, map, shell, settings, community, lib and aviation, I read the lines with words of danger.

My worktree and files are removed. The branch was not changed.

## Not checked

- No browser, production build or phone: whether the longer Spanish texts wrap well on a 320-pixel screen or in a real notification is worked out from the code, not seen.
- The Java code was read and compared by script, not run. That Android shows \"Tsunami Warning\" in English follows from the missing entry in Lang.java.
- Not read line by line: the Professional guide, privacy, news, outlook-record, auto-outlook, record, layer-mistakes and add-ons.
- Not listened to: how a device's voice pronounces the practice warning. Only its text was read.
- The Spanish Academy's dictionary could not be opened from here, so the point about \"mitones\" is unproven.
- No reader from Mexico, Puerto Rico, Cuba or Central America was asked. What people there understand is my judgment as an editor, and one person from each would settle \"barricadas\" and \"mitones\" quickly.
- Canada's own warnings in Spanish were checked only by name.
