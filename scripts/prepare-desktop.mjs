import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const distDir = path.join(root, "dist");
const assetsDir = path.join(root, "assets");
const targetRenderer = path.join(root, "desktop", "renderer");
const targetAssets = path.join(root, "desktop", "assets");

if (!fs.existsSync(distDir)) {
  throw new Error("dist/ does not exist. Run `npm run build` first.");
}

fs.rmSync(targetRenderer, { recursive: true, force: true });
fs.cpSync(distDir, targetRenderer, { recursive: true });

fs.rmSync(targetAssets, { recursive: true, force: true });
fs.cpSync(assetsDir, targetAssets, { recursive: true });

console.log("Prepared desktop/renderer and desktop/assets.");
