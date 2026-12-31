/**
 * Turns the project's text into HTML for the code pages: code with colors, and Markdown. Everything that comes from a file or
 * a commit goes through `esc` before it is put into a page, so none of it can become a tag, a script or an address of its own.
 */
const SIGNS = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => SIGNS[c]);

const words = (s) => new Set(s.split(" "));
const JS = words(
  "import export from default const let var function return if else for while do switch case break continue new class extends implements interface type enum async await yield throw try catch finally typeof instanceof in of as is satisfies keyof readonly static public private protected abstract declare namespace delete void super this get set",
);
const LANGS = {
  js: { line: "//", block: ["/*", "*/"], quotes: `"'\``, key: JS },
  java: { line: "//", block: ["/*", "*/"], quotes: `"'`, key: words("import package class interface extends implements enum public private protected static final abstract void int long float double boolean char byte short new return if else for while do switch case break continue default throw throws try catch finally synchronized volatile transient native instanceof this super var val fun when object") },
  py: { line: "#", quotes: `"'`, triple: true, key: words("import from as def class return if elif else for while in not and or is lambda with try except finally raise yield pass break continue global nonlocal assert async await del") },
  sh: { line: "#", quotes: `"'`, key: words("if then else elif fi for while until do done case esac in function return exit local export set unset trap exec eval source readonly") },
  yml: { line: "#", quotes: `"'`, key: words("") },
  css: { block: ["/*", "*/"], quotes: `"'`, key: words("") },
  json: { quotes: `"`, key: words("") },
  stormy: { line: "#", quotes: `"`, key: words("fn export let var return if else each for while in out or and is not to as skip stop new fail const table state unit layer") },
  xml: { block: ["<!--", "-->"], quotes: `"`, key: words("") },
  text: { quotes: "", key: words("") },
};
const BY_END = { ts: "js", tsx: "js", mjs: "js", cjs: "js", js: "js", java: "java", kt: "java", gradle: "java", py: "py", sh: "sh", properties: "sh", toml: "sh", yml: "yml", yaml: "yml", css: "css", json: "json", webmanifest: "json", stormy: "stormy", xml: "xml", html: "xml" };
export const languageOf = (file) => BY_END[file.split(".").pop().toLowerCase()] ?? "text";
const VALUES = words("true false null undefined missing None True False NaN Infinity infinity");

const span = (kind, s) => (kind && s ? `<i class="${kind}">${esc(s)}</i>` : esc(s));

/** The lines of a file as HTML, each whole by itself: a comment over five lines is five colored pieces. */
export function highlight(source, lang) {
  const L = LANGS[lang] ?? LANGS.text;
  const lines = [""];
  const put = (kind, s) =>
    s.split("\n").forEach((part, i) => {
      if (i) lines.push("");
      lines[lines.length - 1] += span(kind, part);
    });
  const n = source.length;
  const WORD = /[A-Za-z_$][\w$]*/y;
  const NUMBER = /(?:0[xX][\da-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)\w*/y;
  const PLAIN = /[^A-Za-z_$\d"'`/#<]+/y;
  let i = 0;
  while (i < n) {
    const c = source[i];
    if (L.block && source.startsWith(L.block[0], i)) {
      const end = source.indexOf(L.block[1], i + L.block[0].length);
      const to = end < 0 ? n : end + L.block[1].length;
      put("c", source.slice(i, to));
      i = to;
    } else if (L.line && source.startsWith(L.line, i) && (L.line !== "#" || i === 0 || /\s/.test(source[i - 1]))) {
      const end = source.indexOf("\n", i);
      const to = end < 0 ? n : end;
      put("c", source.slice(i, to));
      i = to;
    } else if (L.triple && (source.startsWith('"""', i) || source.startsWith("'''", i))) {
      const end = source.indexOf(source.slice(i, i + 3), i + 3);
      const to = end < 0 ? n : end + 3;
      put("s", source.slice(i, to));
      i = to;
    } else if (L.quotes.includes(c)) {
      // A quote that isn't closed on its line (an apostrophe in a page's text) colors nothing. Only `...` may go over lines.
      let to = i + 1;
      while (to < n && source[to] !== c && (c === "`" || source[to] !== "\n")) to += source[to] === "\\" ? 2 : 1;
      const closed = to < n && source[to] === c;
      const s = source.slice(i, closed ? to + 1 : i + 1);
      const name = lang === "json" && closed && /^\s*:/.test(source.slice(to + 1, to + 4));
      put(closed ? (name ? "t" : "s") : "", s);
      i += s.length;
    } else {
      WORD.lastIndex = NUMBER.lastIndex = PLAIN.lastIndex = i;
      const m = WORD.exec(source) ?? NUMBER.exec(source) ?? PLAIN.exec(source);
      const s = m ? m[0] : c;
      let kind = "";
      if (/^\d/.test(s)) kind = "n";
      else if (/^[A-Za-z_$]/.test(s) && lang !== "text") {
        if (L.key.has(s)) kind = "k";
        else if (VALUES.has(s)) kind = "n";
        else if (lang === "yml" && source[i + s.length] === ":") kind = "t";
        else if (source[i + s.length] === "(") kind = "f";
        else if (/^[A-Z][a-z]/.test(s)) kind = "t";
      }
      put(kind, s);
      i += s.length;
    }
  }
  if (source.endsWith("\n")) lines.pop();
  return lines;
}

/** What a file says about itself: the comment it starts with, in plain text. Empty when there's none, or it's only a rule for a tool. */
export function opening(source, lang) {
  const s = source.replace(/^#!.*\n/, "").replace(/^(?:\s*\/\/\/.*\n)+/, "").replace(/^(?:\s*(?:"use \w+";|\/\/ @ts-check|import "server-only";))+/, "").trimStart();
  let text = "";
  if (s.startsWith("/*")) text = s.slice(2, s.indexOf("*/")).replace(/^\*/, "").replace(/^\s*\* ?/gm, "");
  else if (s.startsWith('"""')) text = s.slice(3, s.indexOf('"""', 3));
  else {
    const mark = ["sh", "py", "yml", "stormy"].includes(lang) ? "#" : "//";
    const lines = [];
    for (const l of s.split("\n")) {
      if (!l.startsWith(mark)) break;
      lines.push(l.slice(mark.length).trim());
    }
    text = lines.join("\n");
  }
  const first = text.trim().split(/\n\s*\n/)[0].replace(/\s+/g, " ").trim();
  if (first.length < 15 || /eslint|@ts-|prettier|^Made by|licen[cs]e|copyright/i.test(first)) return "";
  return first.length > 420 ? `${first.slice(0, first.lastIndexOf(" ", 400))} …` : first;
}

export const slug = (s) => s.toLowerCase().replace(/<[^>]*>|&\w+;|&#\d+;/g, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");

/**
 * Markdown as our own files use it: headings, paragraphs, lists in lists, tables, quotes, code, links, bold and italic.
 * `link` says where an address goes (null: only its words). HTML in it is shown, never used, except <br>.
 */
export function markdown(source, { link = () => null, level = 0 } = {}) {
  const heads = [];
  const used = new Map();
  let tables = 0;
  const inline = (raw) => {
    const kept = [];
    const keep = (html) => `\u0000${kept.push(html) - 1}\u0000`;
    let s = raw.replace(/\u0000/g, "").replace(/(`+)(.+?)\1/g, (_, __, code) => keep(`<code>${esc(code.trim())}</code>`));
    s = s.replace(/<br\s*\/?>/g, () => keep("<br>"));
    // No address may have a kept piece in it (\u0000): put back inside it, that piece's quotes would end the address.
    s = s.replace(/!\[([^\]]*)\]\(([^)\s\u0000]+)[^)]*\)/g, (_, alt) => keep(esc(alt)));
    s = s.replace(/\[((?:[^[\]]|\[[^\]]*\])+)\]\(([^)\s\u0000]+)(?:\s+"[^"]*")?\)/g, (_, label, to) => {
      const href = link(to);
      return href ? keep(`<a href="${esc(href)}">${inline(label.replace(/\u0000(\d+)\u0000/g, (_m, i) => `\u0001${i}\u0001`)).replace(/\u0001(\d+)\u0001/g, (_m, i) => kept[i])}</a>`) : label;
    });
    s = s.replace(/<(https?:\/\/[^>\s\u0000]+)>/g, (_, to) => {
      const href = link(to);
      return keep(href ? `<a href="${esc(href)}">${esc(to)}</a>` : esc(to));
    });
    s = esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/(^|[\s(])\*([^\s*][^*]*)\*/g, "$1<em>$2</em>");
    for (let i = 0; i < 4 && s.includes("\u0000"); i++) s = s.replace(/\u0000(\d+)\u0000/g, (_, k) => kept[k]);
    return s;
  };
  const blocks = (lines) => {
    let out = "";
    let i = 0;
    const cells = (l) => l.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, "|").trim());
    const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
    while (i < lines.length) {
      const l = lines[i];
      const fence = l.match(/^\s*(```+|~~~+)\s*(\S*)/);
      const head = l.match(/^(#{1,6})\s+(.*?)\s*#*$/);
      if (!l.trim()) i++;
      else if (fence) {
        const body = [];
        const indent = l.match(/^\s*/)[0].length;
        for (i++; i < lines.length && !lines[i].trim().startsWith(fence[1]); i++) body.push(lines[i].slice(Math.min(indent, lines[i].match(/^\s*/)[0].length)));
        i++;
        const lang = { ts: "js", tsx: "js", js: "js", json: "json", bash: "sh", sh: "sh", stormy: "stormy", py: "py", css: "css" }[fence[2]] ?? "text";
        out += `<pre class="pre" tabindex="0"><code>${highlight(body.join("\n"), lang).join("\n")}</code></pre>`;
      } else if (head) {
        const html = inline(head[2]);
        let id = slug(html) || "part";
        const n = used.get(id) ?? 0;
        used.set(id, n + 1);
        if (n) id += `-${n}`;
        const h = Math.min(6, head[1].length + level);
        heads.push({ level: head[1].length, id, html });
        out += `<h${h} id="${esc(id)}">${html}</h${h}>`;
        i++;
      } else if (/^\s*(?:-{3,}|\*{3,})\s*$/.test(l)) {
        out += "<hr>";
        i++;
      } else if (/^\s*>/.test(l)) {
        const body = [];
        for (; i < lines.length && /^\s*>/.test(lines[i]); i++) body.push(lines[i].replace(/^\s*> ?/, ""));
        out += `<blockquote>${blocks(body)}</blockquote>`;
      } else if (l.includes("|") && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1] ?? "")) {
        const top = cells(l);
        out += `<div class="table" tabindex="0" role="region" aria-label="Table ${++tables}"><table><thead><tr>${top.map((c) => `<th scope="col">${inline(c)}</th>`).join("")}</tr></thead><tbody>`;
        for (i += 2; i < lines.length && lines[i].includes("|") && lines[i].trim(); i++) out += `<tr>${cells(lines[i]).map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`;
        out += "</tbody></table></div>";
      } else if (ITEM.test(l)) {
        const [, pad, mark] = l.match(ITEM);
        const numbered = /\d/.test(mark);
        const tag = numbered ? "ol" : "ul";
        out += `<${tag}>`;
        while (i < lines.length) {
          const m = lines[i].match(ITEM);
          if (!m || m[1].length !== pad.length || /\d/.test(m[2]) !== numbered) break;
          const body = [m[3]];
          const inner = m[1].length + m[2].length + 1;
          for (i++; i < lines.length; i++) {
            const next = lines[i];
            if (!next.trim()) {
              if (/^\s+\S/.test(lines[i + 1] ?? "") && lines[i + 1].match(/^\s*/)[0].length >= inner) body.push("");
              else break;
            } else if (next.match(/^\s*/)[0].length > pad.length) body.push(next.slice(Math.min(inner, next.match(/^\s*/)[0].length)));
            else if (ITEM.test(next) || /^(#|```|\|)/.test(next)) break;
            else body.push(next);
          }
          const html = blocks(body);
          out += `<li>${html.replace(/^<p>([\s\S]*?)<\/p>/, "$1")}</li>`;
          while (i < lines.length && !lines[i].trim() && ITEM.test(lines[i + 1] ?? "") && lines[i + 1].match(ITEM)[1].length === pad.length) i++;
        }
        out += `</${tag}>`;
      } else {
        const body = [];
        for (; i < lines.length && lines[i].trim() && !/^(#{1,6}\s|\s*```|\s*>)/.test(lines[i]) && !(body.length && ITEM.test(lines[i])); i++) body.push(lines[i].trim());
        if (!body.length) body.push(lines[i++].trim());
        out += `<p>${inline(body.join(" "))}</p>`;
      }
    }
    return out;
  };
  return { html: blocks(source.replace(/\r/g, "").replace(/<!--[\s\S]*?-->/g, "").split("\n")), heads };
}
