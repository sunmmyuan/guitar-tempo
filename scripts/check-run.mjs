// Bundles scripts/check.ts with esbuild, then runs it under Node with jsdom.
// Keeps the self-check runnable without a TypeScript loader dependency.
import { build } from "esbuild";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const outDir = path.resolve("node_modules/.cache/qinfang-check");
const outfile = path.join(outDir, "check.mjs");

await mkdir(outDir, { recursive: true });
try {
  await build({
    entryPoints: [path.resolve("scripts/check.ts")],
    outfile,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node20",
    jsx: "automatic",
    external: ["jsdom"],
    logLevel: "error",
  });
  await import(`${pathToFileURL(outfile).href}?t=${Date.now()}`);
} finally {
  await rm(outDir, { recursive: true, force: true });
}
