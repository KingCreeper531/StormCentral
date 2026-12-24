/**
 * What the colours of Canada's radar composite stand for (ECCC GeoMet,
 * RADAR_1KM_RRAI): rain in mm per hour, read every 7 px off the legend its
 * server draws (style Radar-Rain_14colors).
 */
import type { LegendStop } from "./products";

const RAIN =
  "0.1:98cbff 0.37:72bffe 0.6:46b0fe 0.83:19a1fe 1.07:009df8 1.32:00bacb 1.57:00d89f 1.82:00f179 2.14:00f859 2.62:00e93b 3.1:00dc22 3.59:00cd04 4.14:00c100 5.14:00b200 6.14:00a500 7.14:009800 8.14:008a00 9.14:007d00 10.14:006e00 11.14:157200 12.14:559800 13.14:9fc500 14.14:e9f100 15.14:fef600 16.29:fee900 18.29:feda00 20.29:fecb00 22.29:fec100 24.28:feb200 26.21:fea300 28.14:fe9800 30.07:fe8a00 32.0:fe7b00 36.5:fe6c00 41.0:fe5d00 45.5:fe4000 50.0:fe2200 53.5:fe0800 57.0:fe0019 60.5:fe0146 64.0:fe016c 72.84:fe0298 81.68:e50ea5 90.53:c71cb4 99.37:ae29c1 105.7:9631c9 111.84:8722ba 117.98:7b15ae 124.12:6c069f 141.07:5f008f 159.82:500079 178.57:440066 197.32:350050";

/**
 * As reflectivity, by the usual relation for rain (Z = 200 R^1.6): in NOAA's
 * mosaic, on the same rain, half of the pixels are within 3 dBZ of it up to
 * 2.5 mm/h, and lower than it in heavier rain.
 */
export const dbzOfRain = (mmPerHour: number) => 10 * Math.log10(200 * mmPerHour ** 1.6);

/** The legend in dBZ. */
export const CANADA_RAIN: readonly LegendStop[] = RAIN.split(" ").map((s) => {
  const [mm, color] = s.split(":") as [string, string];
  return { value: dbzOfRain(Number(mm)), color: `#${color}` };
});
