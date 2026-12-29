# Mexico's official radar: where it stands and what comes next

As of 2026-12-29. A letter went to Mexico's weather service (SMN, CONAGUA) on 2026-12-28; no answer yet. Nothing here is in the app, and nothing asks SMN by itself.

## What is known

- SMN's terms (smn.conagua.gob.mx/es/terminos-y-condiciones): what is on its site is open for use with clear credit; no exact copies for direct profit, no official look, no mass or needless automatic requests. Radar isn't named, so the letter asks.
- The viewer `/tools/GUI/visor_radares_v3/` has its list at `/tools/PHP/RDA/static/php/RDA_repository.php?dir=ecos&type=json`, the pictures as `ecos/<name>.gif` (the one we have is a PNG, 1000 x 1000, with a palette) and their corners in `utils/radarsDB.json`. The corners were refused.
- Seen in the list on 2026-12-28, 19:17 UTC. Running: CATE (Cerro Catedral), CABO (Los Cabos), SABA (Sabancuy), COLP and STLU (90 km, places not confirmed). Silent: CANC for 3 weeks, GUAS for 7 days, RIAM (Guadalajara) since September. US radars are listed too.
- Their firewall answers a refusal with a page of 730 bytes and status 200.

## What is built (this branch, `src/lib/server/smn/`)

`ask.ts` asks: the list every 5 minutes, one request at a time and 20 seconds apart, only while somebody looks; after a refusal nothing for an hour, after three in a row nothing for a day. `look.ts` takes out specks and straight lines from the radar as "not seen", never as dry. `tile.ts` makes map tiles, the nearest radar first. Tuned on ONE real picture. Nothing uses them yet; the whole suite wasn't run on this branch.

## If SMN says yes

1. Do what the answer says about credit, how often, and the way in; it goes before anything here. Get the corners of each picture from them. Without them they could be worked out from a radar's place and its range (450 km), but that has to be checked against the coast first.
2. Bring the branch onto the newest main. Look at the way other countries' radar is built by then (`lib/radar/intl.ts`): use one way.
3. Map: a source "smn", tiles and times from our server, one fetch per scan for everybody. SMN's colors become ours only if its legend gives the values exactly; else its own colors with a key of their own.
4. A radar that is down or older than 20 minutes: a gap that says so ("Mexico's radar at Cancún hasn't sent a picture since ..."), never an empty map that looks dry. What was taken out: "not seen", gray stripes.
5. Credit on the map and in the key: "Radar: Servicio Meteorológico Nacional, CONAGUA", unless they want it otherwise. Never looking like an official channel.
6. The note "No radar sees ..." must know the new radars (`lib/radar/unseen.ts`). English and Spanish. Whole suite, first-load limits, a reader, and real pictures of several radars in rain.
7. Then the letter below may go to Mexico City and Guadalajara, if the owner wants it.

## If SMN says no

Nothing of theirs is shown, and nothing is asked of their server again. Take `src/lib/server/smn/` out by dropping this branch. People keep the satellites' gray clouds and lightning, and the note that it may rain where no radar looks. The letter below may still go to the other two, if the owner wants it.

## If no answer comes

Not a yes. The pictures stay out. Until an answer: no requests to SMN, no other name, no other way around the firewall, no second letter.

## The letter for Mexico City (SEGIAGUA) and Guadalajara (Instituto de Astronomía y Meteorología, UdeG)

NOT sent. The owner decides. Their terms weren't read, so nothing of theirs is used without a yes. Look for the address on segiagua.cdmx.gob.mx/contacto and iam.udg.mx first: those found by search differ.

> Asunto: Permiso para mostrar sus imágenes de radar en una aplicación gratuita
>
> Buenos días: Storm Central (app.stormcentralwx.com) es una aplicación del tiempo gratuita y de código abierto, sin anuncios ni ingresos, disponible también en español. Nos gustaría mostrar en su mapa las imágenes o los datos del radar meteorológico de [institución]. No hemos encontrado condiciones de uso, por lo que no los usaremos sin su autorización. ¿Nos permitirían mostrarlos? En ese caso, ¿cómo desean que aparezca el crédito, con qué frecuencia podemos consultarlos y en qué formato? Si nos piden dejar de usarlos, lo haremos de inmediato. Muchas gracias por su atención. Storm Central

In English: we'd like to show the pictures or data of their radar on our free map; we found no terms, so we won't without their permission; if yes, how to credit, how often to ask, in which format; if they ask us to stop, we will at once.

## Our own picture from the satellite

Tried and not good enough: branch `mexico-satellite`, `research/mexico-satellite/RULES.md`, "The verdict". Its test days were never opened. The downloaded pictures weren't kept; `fetch.py` loads them again.
