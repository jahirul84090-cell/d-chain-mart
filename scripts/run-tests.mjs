// Runs the unit tests in tests/.
// The app's source uses Next.js-style imports (the "@/" alias and paths
// without file extensions), which plain Node cannot load, so the tests are
// bundled with esbuild first and then run with Node's built-in test runner.
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outdir = path.join(root, ".test-build");
const entryPoints = readdirSync(path.join(root, "tests"))
  .filter((file) => file.endsWith(".test.mjs"))
  .map((file) => path.join(root, "tests", file));

rmSync(outdir, { recursive: true, force: true });
await build({
  entryPoints,
  outdir,
  bundle: true,
  platform: "node",
  format: "esm",
  outExtension: { ".js": ".mjs" },
  packages: "external",
  alias: { "@": path.join(root, "src") },
  loader: { ".js": "jsx" },
  logLevel: "error",
});

const files = readdirSync(outdir).map((file) => path.join(outdir, file));
const result = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" });
rmSync(outdir, { recursive: true, force: true });
process.exit(result.status ?? 1);
