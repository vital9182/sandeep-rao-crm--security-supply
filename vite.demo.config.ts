// Production build of the demo front end (npm run build:demo). The CRM keeps using vite.config.ts.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "client", "src"), "@shared": path.resolve(import.meta.dirname, "shared") } },
  css: { postcss: { plugins: [] } },
  root: path.resolve(import.meta.dirname, "client"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist-demo"),
    emptyOutDir: true,
    rollupOptions: { input: path.resolve(import.meta.dirname, "client/demo.html"), output: { manualChunks: { charts: ["recharts"] } } },
  },
});
