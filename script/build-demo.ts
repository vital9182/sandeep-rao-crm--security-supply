// Builds everything Vercel serves: the front end (dist-demo) and the API function (api/index.js).
import { build as viteBuild } from "vite";
import { build as esbuild } from "esbuild";
import { cp, rename } from "fs/promises";

await viteBuild({ configFile: "vite.demo.config.ts" });
await rename("dist-demo/demo.html", "dist-demo/index.html");
await cp("db/demo/media", "dist-demo/training", { recursive: true }); // training photos and videos

await esbuild({
  entryPoints: ["server/erp/app.ts"],
  outfile: "api/index.js",
  bundle: true,
  minify: true,
  platform: "node",
  target: "node20",
  format: "esm",
  banner: { js: 'import { createRequire as __cr } from "module"; const require = __cr(import.meta.url);' },
  logLevel: "info",
});
console.log("demo build ready: dist-demo/ + api/index.js");
