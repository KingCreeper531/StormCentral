/** Small marks inside flood warnings: roads that go under water (lib/water-marks). */
export const WATER_MARKS: Record<string, string> = {
  // lib/water-marks/crossings.ts
  "{road} at {creek}": "{road} en {creek}",
  "a road at {creek}": "una carretera en {creek}",
  "this crossing": "este cruce",
  "Often under water: {place}": "Se inunda a menudo: {place}",
  "Goes under water in some floods: {place}": "Se inunda en algunas crecidas: {place}",

  // crossings-layer.tsx
  "Bridge inspectors rate it as going under more often than every 3 years. Whether it is under water now isn't known here.":
    "Según los inspectores de puentes, queda bajo el agua más de una vez cada 3 años. Aquí no se sabe si ahora está bajo el agua.",
  "Bridge inspectors rate it as going under every few years. Whether it is under water now isn't known here.":
    "Según los inspectores de puentes, queda bajo el agua cada pocos años. Aquí no se sabe si ahora está bajo el agua.",
  "A crossing without a mark can flood too. Turn around when there is water on the road.": "Un cruce sin marca también puede inundarse. Da la vuelta si hay agua en la carretera.",
  "US DOT bridge inventory, 2025": "Inventario de puentes del Departamento de Transporte de EE. UU., 2025",
};
