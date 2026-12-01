import { copyFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import { nodePolyfills } from "vite-plugin-node-polyfills";

export default defineConfig(() => ({
  plugins: [
    nodePolyfills({
      include: ["stream", "crypto", "process"],
      globals: {
        Buffer: true,
        global: true,
        process: true,
      },
      protocolImports: true,
    }),
    react(),
    // the landing page (index.html at the top of the repo) is copied into the build as it is, so "/" shows it
    {
      name: "copy-landing-page",
      apply: "build" as const,
      closeBundle() {
        copyFileSync("index.html", "dist/index.html");
      },
    },
  ],
  build: {
    assetsDir: "_assets",
    // the app starts from app.html; the plain landing page index.html at the top of the repo is served as it is (Cloudflare Pages)
    rollupOptions: { input: "app.html" },
  },
}));
