/**
 * A small reader for warning files from strangers. One pass, no recursion, nothing from the file is ever expanded or
 * loaded: a DOCTYPE, where XML bombs live, is refused, and an entity that isn't one of XML's own five stays as written.
 * It knows tags by their last part ("cap:info" is "info"). What isn't well-formed throws: the caller counts it as unread.
 */
export interface Node {
  tag: string;
  text: string;
  /** As written, and only of a <link>, where an Atom list says its address, and of Japan's <Warning>, which says so whose list it is. */
  attrs?: string;
  kids: Node[];
}

/** The most tags in one file. The largest real one so far (Colombia's 301 polygons) has some two thousand. */
const NODES_MOST = 60_000;
const DEPTH_MOST = 24;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export const unescape = (s: string) =>
  s.includes("&")
    ? s.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w{1,8}));/gi, (as, hex?: string, dec?: string, name?: string) => {
        const n = hex ? parseInt(hex, 16) : dec ? Number(dec) : null;
        if (n == null) return ENTITIES[name!] ?? as;
        return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
      })
    : s;

export function readXml(xml: string): Node {
  const root: Node = { tag: "", text: "", kids: [] };
  const open: Node[] = [root];
  let nodes = 0;
  for (let at = 0; at < xml.length; ) {
    const lt = xml.indexOf("<", at);
    const here = open.at(-1)!;
    const text = xml.slice(at, lt < 0 ? xml.length : lt);
    if (text) here.text += unescape(text);
    if (lt < 0) break;
    const until = (end: string) => {
      const i = xml.indexOf(end, lt);
      if (i < 0) throw new Error(`no ${end}`);
      return i;
    };
    if (xml.startsWith("<!--", lt)) at = until("-->") + 3;
    else if (xml.startsWith("<![CDATA[", lt)) {
      const end = until("]]>");
      here.text += xml.slice(lt + 9, end);
      at = end + 3;
    } else if (xml.startsWith("<?", lt)) at = until("?>") + 2;
    else if (xml.startsWith("<!", lt)) throw new Error("a DOCTYPE");
    else {
      const gt = until(">");
      const inside = xml.slice(lt + 1, gt);
      const name = /^\/?([\w.:-]{1,80})/.exec(inside)?.[1];
      if (!name) throw new Error("not a tag");
      const tag = name.slice(name.lastIndexOf(":") + 1);
      if (inside[0] === "/") {
        if (open.length < 2 || here.tag !== tag) throw new Error(`</${tag}> closes nothing`);
        open.pop();
      } else {
        if (++nodes > NODES_MOST) throw new Error("too many tags");
        const node: Node = { tag, text: "", kids: [], ...((tag === "link" || tag === "Warning") && { attrs: inside.slice(name.length, name.length + 2_000) }) };
        here.kids.push(node);
        if (!inside.endsWith("/")) {
          if (open.length > DEPTH_MOST) throw new Error("too deep");
          open.push(node);
        }
      }
      at = gt + 1;
    }
  }
  if (open.length !== 1) throw new Error(`<${open.at(-1)!.tag}> isn't closed`);
  const top = root.kids[0];
  if (!top) throw new Error("empty");
  return top;
}

export const kids = (n: Node, tag: string): Node[] => n.kids.filter((k) => k.tag === tag);
/** The text of the first such tag, "" without one. */
export const textOf = (n: Node, tag: string): string => n.kids.find((k) => k.tag === tag)?.text.trim() ?? "";
