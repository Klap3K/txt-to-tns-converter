import { defineConfig } from "vite";

export default defineConfig({
  root: "src",
  base: "./",
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    target: "es2022",
    assetsInlineLimit: 0
  },
  optimizeDeps: {
    exclude: ["pdfjs-dist"]
  }
});
