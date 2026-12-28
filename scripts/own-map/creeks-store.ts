/** Once: puts the prepared creeks (creeks.py) into the storage, when they are what the log said and nothing is there yet. */
import { readdirSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { each } from "./build";
import { CREEKS_FOLDER, type Creeks } from "./creeks";
import { inFolder, r2Store } from "./store";

const EXPECTED = { files: 107, squares: 14_868, lines: 498_265, mb: "130.0" };
const { OWN_MAP_ACCOUNT: account, OWN_MAP_BUCKET: bucket, OWN_MAP_KEY_ID: id, OWN_MAP_KEY_SECRET: secret } = process.env;
const store = inFolder(r2Store(account!, bucket!, { id: id!, secret: secret! }), "map");
const files = readdirSync("creeks-1").map((name) => ({ name, data: new Uint8Array(readFileSync(`creeks-1/${name}`)) }));
const found = { files: files.length, squares: 0, lines: 0, mb: (files.reduce((n, f) => n + f.data.length, 0) / 1e6).toFixed(1) };
for (const f of files) {
  if (!/^\d+-\d+\.json\.gz$/.test(f.name)) throw new Error(`Not a file of creeks: ${f.name}`);
  const cells = Object.values(JSON.parse(gunzipSync(f.data).toString()) as Creeks);
  found.squares += cells.length;
  found.lines += cells.reduce((n, c) => n + c.length, 0);
}
console.log("found", JSON.stringify(found));
if (JSON.stringify(found) !== JSON.stringify(EXPECTED)) throw new Error(`Expected ${JSON.stringify(EXPECTED)}`);
const there = new Map((await store.list(`${CREEKS_FOLDER}/`)).map((f) => [f.path, f.size]));
const left = files.filter((f) => {
  const size = there.get(`${CREEKS_FOLDER}/${f.name}`);
  if (size !== undefined && size !== f.data.length) throw new Error(`${f.name} is there already, and another one: nothing is written over`);
  return size === undefined;
});
console.log(`${there.size} are there, ${left.length} to write`);
await each(left, 8, (f) => store.put({ path: `${CREEKS_FOLDER}/${f.name}`, type: "file", data: f.data }));
const now = await store.list(`${CREEKS_FOLDER}/`);
const bytes = now.reduce((n, f) => n + f.size, 0);
if (now.length !== files.length || bytes !== files.reduce((n, f) => n + f.data.length, 0)) throw new Error(`The storage has ${now.length} files with ${bytes} bytes`);
console.log(`stored: ${now.length} files, ${bytes} bytes`);
