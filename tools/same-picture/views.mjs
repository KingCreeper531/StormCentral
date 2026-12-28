/** `at` latitude and longitude, `z` zoom, `old` a time in the archive. */
const MOORE = "2013-05-20T20:10:00.000Z";
const views = {
  chicago: { at: [41.88, -87.63], z: 10 },
  usa: { at: [38.5, -95], z: 3.7 },
  moore: { at: [35.33, -97.49], z: 9.5, old: MOORE },
  moore3d: { at: [35.335, -97.488], z: 15, pitch: 55, bearing: 20, old: MOORE, style: { buildings3d: true } },
  okc3d: { at: [35.468, -97.516], z: 15.3, pitch: 55, bearing: -20, old: MOORE, style: { buildings3d: true } },
  newyork: { at: [40.754, -73.984], z: 15, pitch: 55, bearing: 30, style: { buildings3d: true, basemap: "light" } },
  pittsburgh: { at: [40.44, -80.01], z: 12.5, pitch: 60, bearing: 60, style: { terrain3d: true, hillshade: 0.5, buildings3d: true } },
  denver: { at: [39.74, -105.3], z: 10, pitch: 60, bearing: -90, style: { terrain3d: true, hillshade: 0.5, basemap: "light" } },
  mooreterrain: { at: [35.33, -97.49], z: 9.5, pitch: 45, old: MOORE, style: { terrain3d: true, hillshade: 0.5 } },
  shaded: { at: [39.6, -106.2], z: 8, style: { hillshade: 0.8 } },
  satellite: { at: [35.468, -97.516], z: 15, pitch: 50, radar: { satelliteMap: true }, style: { buildings3d: true } },
  phone: { at: [41.882, -87.635], z: 15, pitch: 55, phone: true, style: { buildings3d: true } },
  pro: { at: [35.33, -97.49], z: 9, old: MOORE, pro: true },
  broadcast: { at: [35.33, -97.49], z: 9, old: MOORE, path: "/broadcast" },
};
export default views;
