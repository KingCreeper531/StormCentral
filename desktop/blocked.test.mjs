// @ts-check
import { expect, it } from "vitest";
import { isBlocked } from "./blocked.mjs";

const ID = "io.github.kingcreeper531.stormcentral";
const APPS = "HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings";
/** As reg.exe answers. @param {Record<string, number>} values */
const pc = (values) => async (/** @type {string[]} */ ...args) => {
  const [key = "", , name] = args;
  if (!name) return `${APPS}\\MSEdge\r\n${APPS}\\StormCentral.8571E95C8232_abc!StormCentral\r\n`;
  const found = Object.entries(values).find(([k]) => key.toLowerCase().endsWith(k.toLowerCase()));
  return found ? `\r\n${key}\r\n    ${name}    REG_DWORD    0x${found[1].toString(16)}\r\n\r\n` : "";
};

it("knows Windows' two switches, and that none set means on", async () => {
  const is = (/** @type {Record<string, number>} */ v, store = false) => isBlocked({ id: ID, store, ask: pc(v) });
  expect(await is({})).toBe(false);
  expect(await is({ PushNotifications: 1, [ID]: 1 })).toBe(false);
  expect(await is({ PushNotifications: 0 })).toBe(true);
  expect(await is({ [ID]: 0 })).toBe(true);
  expect(await is({ MSEdge: 0 })).toBe(false);
  expect(await is({ "abc!StormCentral": 0 }, true)).toBe(true);
  expect(await is({ [ID]: 0 }, true)).toBe(false);
});
