/** Small marks inside flood warnings: roads that go under water, and dams (lib/water-marks). */
export const WATER_MARKS: Record<string, string> = {
  // lib/water-marks/crossings.ts
  "{road} at {creek}": "{road} en {creek}",
  "a road at {creek}": "una carretera en {creek}",
  "this crossing": "este cruce",
  "Goes under water more often than every 3 years: {place}": "Se inunda más de una vez cada 3 años: {place}",
  "Goes under water every few years or more often: {place}": "Se inunda cada pocos años o más a menudo: {place}",
  "Goes under water in some floods: {place}": "Se inunda en algunas crecidas: {place}",
  "The road beside the bridge goes under water in some floods: {place}": "La carretera junto al puente se inunda en algunas crecidas: {place}",

  // crossings-layer.tsx, water-notes.tsx
  "By the bridge inspectors' rating. Whether it is under water now isn't known here.": "Según los inspectores de puentes. Aquí no se sabe si ahora está bajo el agua.",
  "By the bridge inspectors' rating, which leaves open how often. Whether it is under water now isn't known here.": "Según los inspectores de puentes, que no precisan con qué frecuencia. Aquí no se sabe si ahora está bajo el agua.",
  "By the bridge inspectors' rating about once in 3 to 10 years; the bridge itself stays above the water. Whether the road is under water now isn't known here.":
    "Según los inspectores de puentes, más o menos una vez cada 3 a 10 años; el puente mismo queda sobre el agua. Aquí no se sabe si ahora la carretera está bajo el agua.",
  "By the bridge inspectors' rating about once in 3 to 10 years. Whether it is under water now isn't known here.": "Según los inspectores de puentes, más o menos una vez cada 3 a 10 años. Aquí no se sabe si ahora está bajo el agua.",
  "Only some roads that flood are marked. Turn around when there is water on the road.": "Solo están marcadas algunas de las carreteras que se inundan. Da la vuelta si hay agua en la carretera.",
  "No road is marked here, but roads here can flood too. Turn around when there is water on the road.": "Aquí no hay ninguna calle marcada, pero las de aquí también pueden inundarse. Da la vuelta si hay agua en la calle.",
  "Roads that flood can't be shown right now. Turn around when there is water on the road.": "Ahora no se pueden mostrar las carreteras que se inundan. Da la vuelta si hay agua en la carretera.",
  "The warning speaks of an ice jam: the level can change fast.": "El aviso habla de hielo acumulado en el río: el nivel puede cambiar rápido.",
  "This warning says:": "Este aviso dice:",
  "This warning speaks of a dam or levee:": "Este aviso habla de una presa o un dique:",
  "A crossing without a mark can flood too. Turn around when there is water on the road.": "Un cruce sin marca también puede inundarse. Da la vuelta si hay agua en la carretera.",
  "US DOT bridge inventory, 2025": "Inventario de puentes del Departamento de Transporte de EE. UU., 2025",

  // lib/water-marks/dams.ts
  "{name} (dam)": "{name} (presa)",
  "{name}, on {river}": "{name}, en {river}",
  "{name}, near {river}": "{name}, cerca de {river}",

  // dams-layer.tsx
  "If this dam failed, people below it would likely die. That is true of it at any time.": "Si esta presa fallara, probablemente moriría gente río abajo. Eso es así en cualquier momento.",
  "The warning here names this dam. Read the warning.": "El aviso de aquí nombra esta presa. Lee el aviso.",
  "National Inventory of Dams, US Army Corps of Engineers, 2025": "Inventario Nacional de Presas, Cuerpo de Ingenieros del Ejército de EE. UU., 2025",
  "copy by SeerAI, Inc., CC BY 4.0": "copia de SeerAI, Inc., CC BY 4.0",
  "shortened to dams whose failure would cost lives, names changed": "reducido a las presas cuyo fallo costaría vidas, con los nombres cambiados",
};
