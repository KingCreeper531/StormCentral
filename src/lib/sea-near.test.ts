import { expect, it } from "vitest";
import { seaNear } from "./sea-near";

const at = (list: Record<string, [number, number]>) => Object.entries(list).filter(([, [lat, lon]]) => seaNear({ lat, lon })).map(([name]) => name);

it("knows the towns beside the sea or a Great Lake, in the US and in Canada", () => {
  const towns: Record<string, [number, number]> = {
    Monterey: [36.6, -121.894], Sausalito: [37.859, -122.485], Boston: [42.36, -71.06], Chatham: [41.682, -69.96], Westport: [46.89, -124.104], "Port Townsend": [48.117, -122.76],
    Chicago: [41.88, -87.63], Milwaukee: [43.04, -87.91], Duluth: [46.79, -92.1], Erie: [42.13, -80.09], Honolulu: [21.31, -157.86], "San Juan": [18.47, -66.11], Nome: [64.5, -165.41], Adak: [51.88, -176.65], Attu: [52.84, 173.18], Hagåtña: [13.47, 144.75],
    "Prince Rupert": [54.31, -130.32], Kingston: [44.23, -76.48], Halifax: [44.65, -63.57], Toronto: [43.65, -79.38], Vancouver: [49.28, -123.12], Windsor: [42.3, -83.03],
    "Brentwood, California": [37.936, -121.719], "West Palm Beach": [26.747, -80.126], Koror: [7.342, 134.479], Colonia: [9.514, 138.129],
  };
  expect(at(towns)).toEqual(Object.keys(towns));
});
it("and those that aren't", () => {
  expect(at({ Norman: [35.22, -97.44], Denver: [39.74, -104.99], Atlanta: [33.75, -84.39], Memphis: [35.15, -90.05], "St. Louis": [38.63, -90.2], "Las Vegas": [36.17, -115.14], Fresno: [36.74, -119.79], Fairbanks: [64.84, -147.72], Calgary: [51.05, -114.07], Regina: [50.45, -104.62], Paris: [48.86, 2.35] })).toEqual([]);
});
