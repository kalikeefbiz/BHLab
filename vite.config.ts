import { defineConfig } from "vitest/config";

// BH Lab is a multi-page static site: the studio home, one page per active laboratory, and the separate
// showcase entry. VITE_BASE_PATH sets the subpath it is served under (GitHub Pages: /BHLab/).
export default defineConfig({
  base: process.env.VITE_BASE_PATH || "/",
  build: {
    target: "es2022",
    rollupOptions: {
      input: {
        home: "index.html",
        character: "character/index.html",
        second: "character/2/index.html",
        somatic: "character/somatic/index.html",
        experimental: "experimental/index.html",
        showcase: "showcase/index.html",
      },
      // three.js changes rarely: its own chunk stays cached across lab releases.
      output: { manualChunks: (id) => (id.includes("node_modules/three/") ? "three" : undefined) },
    },
    chunkSizeWarningLimit: 800,
  },
  test: { include: ["tests/unit/**/*.test.ts"], environment: "node" },
});
