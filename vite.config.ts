import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";

// BH Lab is a multi-page static site: the studio home, one page per active laboratory, and the separate
// showcase entry. VITE_BASE_PATH sets the subpath it is served under (GitHub Pages: /BHLab/).
export default defineConfig({
  base: process.env.VITE_BASE_PATH || "/",
  plugins: [{
    name: "bh-experimental-entry",
    transformIndexHtml: {
      order: "pre",
      handler(html, context) {
        if (!context.filename.endsWith("/experimental/index.html")) return html;
        return readFileSync("heartwell/index.html", "utf8")
          .replaceAll('"./', '"../heartwell/');
      },
    },
  }],
  build: {
    target: "es2022",
    rollupOptions: {
      input: {
        home: "index.html",
        library: "library/index.html",
        vehicle: "vehicle/index.html",
        closet: "closet/index.html",
        gang: "gang/index.html",
        heartwell: "heartwell/index.html",
        character: "character/index.html",
        second: "character/2/index.html",
        third: "character/3/index.html",
        somatic: "character/somatic/index.html",
        protagonist: "hero/index.html",
        stride: "stride/index.html",
        flacco: "flacco/index.html",
        quanny: "quanny/index.html",
        mookie: "mookie/index.html",
        lildeuce: "lil-deuce/index.html",
        justice: "justice/index.html",
        mega: "mega/index.html",
        dizzy: "dizzy/index.html",
        joker: "joker/index.html",
        mrLewis: "mr-lewis/index.html",
        babycanon: "baby-canon/index.html",
        female: "female/index.html",
        bodies: "bodies/index.html",
        experimental: "experimental/index.html",
        prototype: "experimental/v3/index.html",
        showcase: "showcase/index.html",
      },
      // three.js changes rarely: its own chunk stays cached across lab releases.
      output: { manualChunks: (id) => (id.includes("node_modules/three/") ? "three" : undefined) },
    },
    chunkSizeWarningLimit: 800,
  },
  test: { include: ["tests/unit/**/*.test.ts"], environment: "node" },
});
