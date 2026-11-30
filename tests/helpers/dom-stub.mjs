import fs from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

// Minimal browser/DOM globals so ES modules in src/ can be imported directly in Node tests.
export function installDomStub() {
  if (globalThis.__domStubInstalled) return;
  globalThis.__domStubInstalled = true;

  // Treat src/*.js as ES modules even though root package.json is "type": "commonjs"
  registerHooks({
    load(url, context, nextLoad) {
      if (url.startsWith("file:///") && /\/src\/[^/]+\.js$/.test(url)) {
        return {
          format: "module",
          source: fs.readFileSync(fileURLToPath(url), "utf8"),
          shortCircuit: true,
        };
      }
      return nextLoad(url, context);
    },
  });

  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };

  const noopCtx = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "canvas") return { width: 800, height: 600 };
        if (prop === "createImageData") return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
        if (prop === "measureText") return () => ({ width: 0 });
        return () => {};
      },
    }
  );

  const makeEl = () => ({
    width: 0,
    height: 0,
    style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener() {},
    removeEventListener() {},
    getContext: () => noopCtx,
    querySelector: () => null,
    querySelectorAll: () => [],
    appendChild() {},
    prepend() {},
    remove() {},
    children: [],
    firstElementChild: null,
    lastElementChild: null,
    textContent: "",
    innerHTML: "",
  });

  globalThis.document = {
    getElementById: () => makeEl(),
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => makeEl(),
    body: makeEl(),
  };

  if (!globalThis.window) {
    globalThis.window = {
      innerWidth: 1280,
      innerHeight: 720,
      matchMedia: () => ({ matches: false }),
      addEventListener() {},
      removeEventListener() {},
      location: { protocol: "http:", host: "localhost:8080", hostname: "localhost" },
    };
  }

  if (!globalThis.Image) {
    globalThis.Image = class MockImage {
      set src(_val) {}
    };
  }
}
