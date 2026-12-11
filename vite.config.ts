import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

const simulateQubicon = process.env.BREWHOUSE_QUBICON_SIMULATION === "1";
const fermentationView = String.raw`^/api/(?:live/gaerung|history/gaerung/\d{4}-\d{2}-\d{2})\?(?:[^#]*&)?view=qubicon(?:&|$)`;

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./client/src"),
    },
  },
  root: "./client",
  build: {
    outDir: "../dist",
    emptyOutDir: true,
  },
  server: {
    port: 3000,
    host: simulateQubicon ? "127.0.0.1" : true,
    proxy: simulateQubicon ? {
      [fermentationView]: { target: "http://127.0.0.1:8787", changeOrigin: true },
    } : undefined,
  },
});