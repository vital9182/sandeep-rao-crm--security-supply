// The demo's Express app without any dev tooling. `npm run demo` adds Vite on top (index.ts); Vercel runs it as a function (api/index.js).
import "./db.js";
import express from "express";
import compression from "compression";
import path from "path";
import { registerDemoRoutes } from "./routes.js";

export const app = express();
app.set("trust proxy", 1); // behind Vercel's proxy: real client IP for the rate limiter, and secure cookies
app.use(compression()); // lists for 1,000+ employees shrink about tenfold
app.use(express.json({ limit: "2mb" }));
app.use("/training", express.static(path.resolve("db/demo/media")));
registerDemoRoutes(app);
export default app;
