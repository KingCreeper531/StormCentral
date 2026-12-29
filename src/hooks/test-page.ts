import { vi } from "vitest";

/** For tests: as much of a page as React needs to put plain elements on it (`vi.unstubAllGlobals` takes it away). The element to draw in. */
export function barePage() {
  const events = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
  const document = { ...events, nodeType: 9, activeElement: null, createElement: element, createTextNode: element, createElementNS: (_: string, name: string) => element(name) };
  function element(name: string): unknown {
    const add = <T>(child: T) => child;
    return { ...events, nodeType: 1, nodeName: name, tagName: name, namespaceURI: "http://www.w3.org/1999/xhtml", ownerDocument: document, firstChild: null, textContent: "", style: {}, setAttribute() {}, removeAttribute() {}, querySelector: () => null, appendChild: add, insertBefore: add, removeChild: add };
  }
  vi.stubGlobal("window", { ...events, document, HTMLIFrameElement: class {}, matchMedia: () => ({ ...events, matches: false }) });
  vi.stubGlobal("document", document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  return element("DIV") as Element;
}
