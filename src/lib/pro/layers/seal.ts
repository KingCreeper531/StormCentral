/**
 * Shuts the layer worker in: no network, no storage, no other windows. A
 * layer's code can't reach any of it anyway (it's WebAssembly that's given
 * nothing but `Math`); this is the second wall, for a mistake in ours.
 *
 * It works by what's allowed, so what browsers come up with later is out too.
 * What stays is `import()`, which is a part of JavaScript: the content policy
 * lets it load the app's own files and nothing else.
 */

/** JavaScript itself, and what the worker needs: messages, timers, a clock, and text as bytes. */
const ALLOWED = new Set([
  ...["Object", "Function", "Array", "Number", "Boolean", "String", "Symbol", "BigInt", "Date", "Promise", "RegExp", "Math", "JSON", "Reflect", "Proxy", "Intl", "Atomics", "WebAssembly", "Iterator"],
  ...["Error", "AggregateError", "EvalError", "RangeError", "ReferenceError", "SyntaxError", "TypeError", "URIError", "SuppressedError", "DOMException"],
  ...["Map", "Set", "WeakMap", "WeakSet", "WeakRef", "FinalizationRegistry", "ArrayBuffer", "SharedArrayBuffer", "DataView", "DisposableStack", "AsyncDisposableStack"],
  ...["Int8Array", "Uint8Array", "Uint8ClampedArray", "Int16Array", "Uint16Array", "Int32Array", "Uint32Array", "BigInt64Array", "BigUint64Array", "Float16Array", "Float32Array", "Float64Array"],
  ...["parseInt", "parseFloat", "isNaN", "isFinite", "decodeURI", "decodeURIComponent", "encodeURI", "encodeURIComponent", "escape", "unescape", "globalThis", "Infinity", "NaN", "undefined"],
  ...["self", "constructor", "close", "name", "console", "performance", "atob", "btoa", "setTimeout", "clearTimeout", "queueMicrotask", "structuredClone", "reportError", "TextEncoder", "TextDecoder"],
  ...["postMessage", "onmessage", "onmessageerror", "onerror", "onunhandledrejection", "onrejectionhandled", "addEventListener", "removeEventListener", "dispatchEvent"],
  ...["Event", "EventTarget", "MessageEvent", "ErrorEvent", "PromiseRejectionEvent", "DedicatedWorkerGlobalScope", "WorkerGlobalScope"],
]);

export const isAllowed = (name: string) => ALLOWED.has(name);

const native = (f: unknown) => typeof f === "function" && /\{\s*\[native code\]\s*\}\s*$/.test(Function.prototype.toString.call(f));

/** Takes everything that isn't allowed away from `scope`. Returns the names it couldn't. */
export function seal(scope: object): string[] {
  const left: string[] = [];
  for (let at: object | null = scope; at && at !== Object.prototype; at = Object.getPrototypeOf(at) as object | null) {
    for (const [name, d] of Object.entries(Object.getOwnPropertyDescriptors(at))) {
      // What our own code put there (the loader's list of modules) stays: it holds nothing the browser gave.
      const ours = at === scope && !d.get && !!d.enumerable && !native(d.value);
      if (ours || isAllowed(name)) continue;
      try {
        Object.defineProperty(at, name, { value: undefined, writable: false, configurable: false });
      } catch {
        left.push(name);
      }
    }
  }
  return left;
}

/** What would let a worker reach outside: none of these may be left. */
export const WAYS_OUT = ["fetch", "XMLHttpRequest", "WebSocket", "WebSocketStream", "WebTransport", "EventSource", "importScripts", "Worker", "SharedWorker", "BroadcastChannel", "caches", "indexedDB", "navigator", "FontFace", "fonts", "Notification", "location", "MessageChannel", "cookieStore", "webkitRequestFileSystem"] as const;

/** Those that are. */
export const waysOut = (scope: object) => WAYS_OUT.filter((n) => (scope as Record<string, unknown>)[n] !== undefined);
