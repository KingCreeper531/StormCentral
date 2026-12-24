/** How good the automatic storm outlook is (/outlook-record). */
export const OUTLOOK_RECORD: Record<string, string> = {
  "How good is the automatic storm outlook?": "¿Qué tan buena es la perspectiva automática de tormentas?",
  "Every outlook our computer published, compared with the severe weather that was reported afterwards. The outlook is an unofficial experiment, not a warning.":
    "Cada perspectiva que publicó nuestra computadora, comparada con el tiempo severo que se reportó después. La perspectiva es un experimento no oficial, no un aviso.",
  "How good has it been?": "¿Qué tan buena ha sido?",
  "{n} ({from} to {to})": "{n} (de {from} a {to})",
  "Of 100 severe reports, {n} were outside every area.": "De cada 100 reportes severos, {n} quedaron fuera de todas las áreas.",
  "Of 100 areas, {n} had no severe report in their hours.": "De cada 100 áreas, {n} no tuvieron ningún reporte severo en sus horas.",
  "too few reports yet": "aún muy pocos reportes",
  "too few yet": "aún muy pocas",
  "{n} of 100": "{n} de 100",
  "all of them, no area drawn": "todos, sin ningún área dibujada",
  Tornadoes: "Tornados",
  "Damaging wind": "Viento dañino",
  "Areas with a severe report": "Áreas con un reporte severo",
  "Severe reports inside an area": "Reportes severos dentro de un área",
  "Drawn ground with a report within {distance}": "Terreno dibujado con un reporte a menos de {distance}",
  "Ground of the lower 48 states that was drawn": "Terreno de los 48 estados contiguos que se dibujó",
  "Under {size}": "Menos de {size}",
  "{size} or more": "{size} o más",
  "Every third hour, as in the test": "Cada tercera hora, como en la prueba",
  "The hours between, never tested": "Las horas intermedias, nunca probadas",
  "No day is counted yet: storm reports often come late, so each day is counted three days after it ends.":
    "Aún no se ha contado ningún día: los reportes de tormentas suelen llegar tarde, así que cada día se cuenta tres días después de que termina.",
  "Counted until {day}. Outlooks: {outlooks}. Areas: {areas}. Days: {days}, with areas: {withAreas}.": "Contado hasta el {day}. Perspectivas: {outlooks}. Áreas: {areas}. Días: {days}, con áreas: {withAreas}.",
  "The last count was on {day}. Newer days are missing.": "El último conteo fue el {day}. Faltan los días más recientes.",
  "Days that aren't counted because their storm reports couldn't be loaded or read: {days}.": "Días que no se cuentan porque sus reportes de tormentas no se pudieron cargar o leer: {days}.",
  "Failed by the rules on {day}.": "Falló según las reglas el {day}.",
  "The storm outlook's record can't be read.": "No se puede leer el registro de la perspectiva de tormentas.",
  "The results come once there are {days} days with at least {outlooks} outlooks each ({full} so far), {areas} areas, and {withAreas} days with areas. Fewer would say more about luck than about the outlook.":
    "Los resultados llegan cuando haya {days} días con al menos {outlooks} perspectivas cada uno ({full} hasta ahora), {areas} áreas y {withAreas} días con áreas. Con menos dirían más de la suerte que de la perspectiva.",
  "The first results can come on {day} at the earliest, and later when few areas are drawn.":
    "Los primeros resultados pueden llegar el {day} como muy pronto, y más tarde si se dibujan pocas áreas.",
  "Hours missing from the record: {data} because NOAA's data was missing, {ours} because of us, {late} because the outlook went out too late to count. They are never filled in.":
    "Horas que faltan en el registro: {data} porque faltaban datos de la NOAA, {ours} por culpa nuestra, {late} porque la perspectiva salió demasiado tarde para contarla. Nunca se rellenan.",
  "{span}: {right} of 100 areas right, {found} of 100 reports found": "{span}: {right} de 100 áreas acertadas, {found} de 100 reportes encontrados",
  "{span}: too short to say": "{span}: demasiado corto para saberlo",
  "What it missed": "Lo que se le escapó",
  "Reports outside every area, by kind": "Reportes fuera de todas las áreas, por tipo",
  "The days with the most reports outside, and their share of that day": "Los días con más reportes fuera, y su parte de ese día",
  "Beside a simple rule and the test": "Junto a una regla simple y la prueba",
  "of 100, with the 90% range": "de 100, con el margen del 90%",
  "What is counted": "Qué se cuenta",
  "This outlook": "Esta perspectiva",
  "Simple rule": "Regla simple",
  "In the test": "En la prueba",
  "The simple rule draws where the weather model's own storms rotate. Drawing more ground finds more reports and gets more areas right, so the last two rows belong to the first two.":
    "La regla simple dibuja donde giran las tormentas del propio modelo. Dibujar más terreno encuentra más reportes y acierta más áreas, así que las dos últimas filas van junto con las dos primeras.",
  "By the size of the area": "Según el tamaño del área",
  "of 100 areas, those with a severe report": "de 100 áreas, las que tuvieron un reporte severo",
  Areas: "Áreas",
  "With a report": "Con reporte",
  "A very large area almost always has a report somewhere. That alone doesn't make it good.": "Un área muy grande casi siempre tiene un reporte en alguna parte. Eso solo no la hace buena.",
  "The chance for one place": "La probabilidad para un lugar",
  "of 100, a report within {distance}": "de 100, un reporte a menos de {distance}",
  "The text said": "El texto dijo",
  "It came": "Ocurrió",
  "By the hour of the model run": "Según la hora de la corrida del modelo",
  Hours: "Horas",
  "Every outlook that was published is counted, the ones without an area too. The rules were written before the first day.":
    "Se cuenta cada perspectiva publicada, también las que no tienen áreas. Las reglas se escribieron antes del primer día.",
  "Severe reports are tornadoes, hail of 1 inch or more, thunderstorm gusts of 58 mph or more and thunderstorm wind damage in the lower 48 states, collected by the National Weather Service.":
    "Son reportes severos los tornados, el granizo de 1 pulgada o más, las ráfagas de tormenta de 58 mph o más y los daños por viento de tormenta en los 48 estados contiguos, reunidos por el Servicio Nacional de Meteorología.",
  "An area is right when at least one report falls inside it, 2 to 7 hours after the time of its model run. A report counts once for every outlook whose hours it falls in, about five.":
    "Un área acierta cuando al menos un reporte cae dentro de ella, de 2 a 7 horas después de la hora de su corrida del modelo. Un reporte cuenta una vez por cada perspectiva en cuyas horas cae, unas cinco.",
  "An outlook that went out more than 2 hours after the time of its model run isn't counted: storms could have come before it.":
    "Una perspectiva que salió más de 2 horas después de la hora de su corrida del modelo no se cuenta: podría haber habido tormentas antes de ella.",
  "A day is counted three days after it ends, and again until the tenth day, because damage is often reported late.":
    "Un día se cuenta tres días después de que termina, y otra vez hasta el décimo día, porque los daños suelen reportarse tarde.",
  "The 90% range comes from drawing whole days again, 1,000 times. Outlooks an hour apart are nearly the same and prove nothing twice.":
    "El margen del 90% sale de volver a sortear días enteros, 1,000 veces. Las perspectivas con una hora de diferencia son casi iguales y no prueban nada dos veces.",
  "If after 30 days with areas the whole range of either main number is under 50 of 100, the experiment has failed.":
    "Si después de 30 días con áreas todo el margen de uno de los dos números principales queda por debajo de 50 de 100, el experimento ha fallado.",
  "Fewer storms are reported at night and where few people live, so some misses and hits are never known.":
    "De noche y donde vive poca gente se reportan menos tormentas, así que algunos fallos y aciertos nunca se conocen.",
  "A map without an area never meant that there was no danger.": "Un mapa sin áreas nunca significó que no hubiera peligro.",
  "Reports: the National Weather Service's local storm reports, from the {iem}. {rules} and {files}.": "Reportes: los reportes locales de tormentas del Servicio Nacional de Meteorología, del {iem}. {rules} y {files}.",
  "All the rules": "Todas las reglas",
  "every saved outlook": "cada perspectiva guardada",
  "By the rules written before the first day, this experiment failed in real use on {day}.": "Según las reglas escritas antes del primer día, este experimento falló en el uso real el {day}.",
  "Earlier versions": "Versiones anteriores",
};
