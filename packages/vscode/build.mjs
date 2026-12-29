import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

await build({
  entryPoints: ["src/extension.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  external: ["vscode"],
  outfile: "dist/extension.cjs",
});

// The agent instructions travel with the plugin, together with the validator they call.
const cli = "../core/dist/cli.js";
mkdirSync("dist/skill", { recursive: true });
copyFileSync("../../skills/explain-changes/SKILL.md", "dist/skill/SKILL.md");
copyFileSync(cli, "dist/skill/cexplainer.mjs");
writeFileSync("dist/tour.schema.json", execFileSync(process.execPath, [cli, "schema"]));
