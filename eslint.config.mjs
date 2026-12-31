import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // A file that doesn't come (a weak signal, an update just now) made next/dynamic throw, and the page was gone with its warnings.
    rules: {
      "no-restricted-imports": ["error", { paths: [
        { name: "next/dynamic", message: "Use later() or usePart(): a file that doesn't come may not take the page down." },
        { name: "react", importNames: ["lazy"], message: "Use later() or usePart(): a file that doesn't come may not take the page down." },
      ] }],
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "dist/**", "android/**", "desktop/node_modules/**", "desktop/watch.js", "next-env.d.ts", "public/**", "data/**", "website/vendor/**", "website/code/**", "website/code-try.js", "shorts/vendor/**", "shorts/out/**"]),
]);
