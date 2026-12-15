// Demo server: `npm run demo`. Completely separate from the CRM server in server/index.ts.
import "./db.js";
import express from "express";
import compression from "compression";
import { createServer } from "http";
import fs from "fs";
import path from "path";
import { createServer as createViteServer } from "vite";
import viteConfig from "../../vite.config";
import { registerDemoRoutes } from "./routes.js";

const app = express();
const httpServer = createServer(app);
app.use(compression()); // lists for 1,000+ employees shrink about tenfold
app.use(express.json({ limit: "2mb" }));
app.use("/training", express.static(path.resolve("db/demo/media")));
registerDemoRoutes(app);

async function start() {
const vite = await createViteServer({
  ...viteConfig,
  configFile: false,
  appType: "custom",
  // Pre-bundle what is only loaded on demand, so the page never reloads itself in the middle of a demo
  optimizeDeps: { entries: ["demo.html"], include: ["leaflet", "write-excel-file/browser", "read-excel-file/browser"] },
  server: {
    middlewareMode: true,
    hmr: { server: httpServer, path: "/vite-hmr" },
    allowedHosts: true,
    // Phones on the Wi-Fi can reach this server: only front-end folders may be read through it
    fs: { strict: true, allow: ["client", "shared", "node_modules"].map((dir) => path.resolve(dir)), deny: ["**/.*", "**/Secrets*"] },
  },
});
app.use(vite.middlewares);
app.use("*", async (req, res, next) => {
  try {
    const template = fs.readFileSync(path.resolve("client", "demo.html"), "utf-8");
    res.status(200).type("html").end(await vite.transformIndexHtml(req.originalUrl, template));
  } catch (e) {
    next(e);
  }
});

const port = Number(process.env.DEMO_PORT) || 5050;
httpServer.listen(port, "0.0.0.0", () => console.log(`Demo running at http://localhost:${port}`));
}

start().catch((e) => { console.error(e); process.exit(1); });
