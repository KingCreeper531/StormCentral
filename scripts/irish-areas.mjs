#!/usr/bin/env node
/**
 * The areas Ireland's warnings are given for, by Met Éireann's numbers: src/lib/server/data/irish-areas.json.gz.
 * The 26 counties, put together from the local electoral areas of Ordnance Survey Ireland (2015, generalized to 20 m, CC BY
 * 4.0), which never cross a county's border, as the collection geoBoundaries has them; thinned to 100 m. Which number is
 * which county is from the map on https://www.met.ie/warnings.
 *
 * Its sea areas EI805 to EI825 aren't in here yet. The service has their outlines on data.gov.ie ("Met Éireann Sea Area
 * warning polygons"). Until then, as with any number we don't know, the warning is told by the names in it, never left out.
 *
 *   In a folder of its own:
 *     curl -o lea.json https://media.githubusercontent.com/media/wmgeolab/geoBoundaries/main/releaseData/gbOpen/IRL/ADM2/geoBoundaries-IRL-ADM2.geojson
 *     npm i mapshaper@0.6
 *   node scripts/irish-areas.mjs <folder>
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

/** By the source's own names, slips and all. */
const COUNTIES = {
  EI01: ["Carlow", "CARLOW LEA-7; MUINEBEAG LEA-5; TULLOW LEA-6"],
  EI02: ["Cavan", "BAILIEBOROUGH - COOTEHILL LEA-6; BALLYJAMESDUFF LEA-6; CAVAN - BELTURBET LEA-6"],
  EI03: ["Clare", "ENNIS LEA-7; ENNISTIMON LEA-4; KILLALOE LEA-5; KILRUSH LEA-5; SHANNON LEA-7"],
  EI04: ["Cork", "BANDON - KINSALE LEA-6; BANTRY-WEST CORK LEA-4; CARRIGALINE LEA-6; COBH LEA-6; CORK CITY NORTH EAST LEA-6; CORK CITY NORTH WEST LEA-6; CORK CITY SOUTH CENTRAL LEA-6; CORK CITY SOUTH EAST LEA-6; CORK CITY SOUTH WEST LEA-7; FERMOY LEA-6; KANTURK LEA-4; MACROOM LEA-6; MALLOW LEA-5; MIDLETON LEA-7; SKIBBEREEN-WEST CORK LEA-5"],
  EI06: ["Donegal", "BUNCRANA LEA-5; CARNDONAGH LEA-4; DONEGAL LEA-6; GLENTIES LEA-6; LETTERKENNY LEA-7; LIFFORD-STRANORLAR LEA-6; MILFORD LEA-3"],
  EI07: ["Dublin", "ARTANE-WHITEHALL LEA-6; BALBRIGGAN LEA-5; BALLYFERMOT-DRIMNAGH LEA-5; BALLYMUN-FINGLAS LEA-6; BLACKROCK LEA-6; BLANCHARDSTOWN-MULHUDDART LEA-5; CABRA-GLASNEVIN LEA-7; CASTLEKNOCK LEA-6; CLONDALKIN LEA-7; CLONTARF LEA-6; DONAGHMEDE LEA-5; DUNDRUM LEA-7; DÚN LAOGHAIRE LEA-7; FIRHOUSE-BOHERNABREENA LEA-5; GLENCULLEN-SANDYFORD LEA-7; HOWTH-MALAHIDE LEA-7; KILLINEY-SHANKILL LEA-7; KIMMAGE-RATHMINES LEA-6; LUCAN LEA-5; NORTH INNER CITY LEA-7; ONGAR LEA-5; PALMERSTOWN-FONTHILL LEA-5; PEMBROKE LEA-5; RATHFARNHAM-TEMPLEOGUE LEA-7; RUSH-LUSK LEA-5; SOUTH EAST INNER CITY LEA-5; SOUTH WEST INNER CITY LEA-5; STILLORGAN LEA-6; SWORDS LEA-7; TALLAGHT CENTRAL LEA-6; TALLAGHT SOUTH LEA-5"],
  EI10: ["Galway", "ATHENRY-ORANMORE LEA-7; BALLINASLOE LEA-6; CONAMARA NORTH LEA-4; CONAMARA SOUTH LEA-5; GALWAY CITY CENTRAL LEA-6; GALWAY CITY EAST LEA-6; GALWAY CITY WEST LEA-6; GORT-KINVARA LEA-5; LOUGHREA LEA-5; TUAM LEA-7"],
  EI11: ["Kerry", "CASTLEISLAND LEA-4; CORCA DHUIBHNE LEA-3; KENMARE LEA-6; KILLARNEY LEA-7; LISTOWEL LEA-6; TRALEE LEA-7"],
  EI12: ["Kildare", "ATHY LEA-5; CELBRIDGE LEA-4; CLANE LEA-5; KILDARE LEA-5; LEIXLIP LEA-3; MAYNOOTH LEA-5; NAAS LEA-7; NEWBRIDGE LEA-6"],
  EI13: ["Kilkenny", "CALLAN-THOMASTOWN LEA-6; CASTLECOMER LEA-6; KILKENNY LEA-7; PILTOWN LEA-5"],
  EI14: ["Leitrim", "BALLINAMORE-LEA-6; CARRICK-ON-SHANNON LEA-6; MANORHAMILTON LEA-6"],
  EI15: ["Laois", "BORRIS-IN-OSSORY -MOUNTMELLICK LEA-6; GRAIGUECULLEN -PORTARLINGTON-LEA-6; PORTLAOISE LEA-7"],
  EI16: ["Limerick", "ADARE-RATHKEALE LEA-6; CAPPAMORE-KILMALLOCK LEA-7; LIMERICK CITY EAST LEA-7; LIMERICK CITY NORTH LEA-7; LIMERICK CITY WEST LEA-7; NEWCASTLE WEST LEA-6"],
  EI18: ["Longford", "BALLYMAHON LEA-6; GRANARD LEA-5; LONGFORD LEA-7"],
  EI19: ["Louth", "ARDEE LEA-6; DROGHEDA RURAL LEA-4; DROGHEDA URBAN LEA-6; DUNDALK SOUTH LEA-7; DUNDALK-CARLINGFORD LEA-6"],
  EI20: ["Mayo", "BALLINA LEA-6; BELMULLET-LEA-3; CASTLEBAR LEA-7; CLAREMORRIS LEA-6; SWINFORD LEA-4; WESTPORT LEA-4"],
  EI21: ["Meath", "ASHBOURNE LEA-6; KELLS LEA-7; LAYTOWN  BETTYSTOWN-LEA-7; NAVAN LEA-7; RATOATH LEA-7; TRIM LEA-6"],
  EI22: ["Monaghan", "BALLYBAY-CLONES LEA-5; CARRICKMACROSS-CASTLEBLAYNEY LEA-6; MONAGHAN LEA-7"],
  EI23: ["Offaly", "BIRR LEA-6; EDENDERRY LEA-6; TULLAMORE LEA-7"],
  EI24: ["Roscommon", "ATHLONE LEA-6; BOYLE LEA-6; ROSCOMMON LEA-6"],
  EI25: ["Sligo", "BALLYMOTE-TOBERCURRY LEA-7; SLIGO-DRUMCLIFF LEA-5; SLIGO-STRANDHILL LEA-6"],
  EI26: ["Tipperary", "CAHIR LEA-4; CARRICK-ON-SUIR  LEA-5; CASHEL-TIPPERARY LEA-7; CLONMEL LEA-6; NENAGH LEA-5; NEWPORT LEA-4; ROSCREA-TEMPLEMORE LEA-4; THURLES LEA-5"],
  EI27: ["Waterford", "DUNGARVAN LEA-6; LISMORE LEA-3; PORTLAW-KILMACTHOMAS LEA-5; TRAMORE-WATERFORD CITY WEST LEA-6; WATERFORD CITY EAST LEA-6; WATERFORD CITY SOUTH LEA-6"],
  EI29: ["Westmeath", "ATHLONE LEA-5; KINNEGAD LEA-5; MOATE LEA-4; MULLINGAR LEA-6"],
  EI30: ["Wexford", "ENNISCORTHY LEA-6; GOREY LEA-6; KILMUCKRIDGE LEA-4; NEW ROSS LEA-6; ROSSLARE LEA-5; WEXFORD LEA-7"],
  EI31: ["Wicklow", "ARKLOW LEA-6; BALTINGLASS LEA-6; BRAY EAST LEA-4; BRAY WEST LEA-4; GREYSTONES LEA-6; WICKLOW LEA-6"],
};
const folder = path.resolve(process.argv[2]);
const at = (name) => path.join(folder, name);
const lea = JSON.parse(readFileSync(at("lea.json"), "utf8"));
const codeOf = new Map(Object.entries(COUNTIES).flatMap(([code, [, names]]) => names.split("; ").map((n) => [n, code])));
for (const f of lea.features) {
  const code = codeOf.get(f.properties.shapeName);
  if (!code) throw new Error(`${f.properties.shapeName}: of which county?`);
  f.properties = { code };
}
if (lea.features.length !== codeOf.size) throw new Error(`${lea.features.length} areas, not ${codeOf.size}`);
writeFileSync(at("by-county.json"), JSON.stringify(lea));
// Not "-dissolve": on these it lost a part of Cork and one of Donegal.
execFileSync(process.execPath, [at("node_modules/mapshaper/bin/mapshaper"), at("by-county.json"), "-dissolve2", "code", "-simplify", "dp", "interval=100", "keep-shapes", "-clean", "-o", at("counties.json"), "format=topojson"], { stdio: "inherit" });

const topo = JSON.parse(readFileSync(at("counties.json"), "utf8"));
const areas = {};
for (const g of Object.values(topo.objects)[0].geometries) areas[g.properties.code] = { name: COUNTIES[g.properties.code][0], rings: (g.type === "Polygon" ? [g.arcs] : g.arcs).flat() };
const packed = gzipSync(JSON.stringify({ scale: topo.transform.scale, translate: topo.transform.translate, arcs: topo.arcs.map((a) => a.flat()), areas }), { level: 9 });
writeFileSync(path.join(import.meta.dirname, "../src/lib/server/data/irish-areas.json.gz"), packed);
console.log(`${Object.keys(areas).length} areas, ${packed.length} bytes`);
