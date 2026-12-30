import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const { metafile } = await build({
  entryPoints: ["src/extension.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  external: ["vscode"],
  outfile: "dist/extension.cjs",
  metafile: true,
});

// The libraries inside the bundle ask for their licenses to travel with it.
const libraries = Object.keys(metafile.inputs).flatMap((path) => path.match(/.*node_modules\/(?:@[^/]+\/)?[^/]+/) ?? []);
const notices = [...new Set(libraries)].sort().map((library) => {
  const name = library.replace(/.*node_modules\//, "");
  const license = readdirSync(library).find((file) => /^licen[cs]e/i.test(file));
  if (!license) throw new Error(`${name} has no license file`);
  return `${name}\n\n${readFileSync(`${library}/${license}`, "utf8").trim()}\n`;
});
const own = readFileSync("../../LICENSE", "utf8");
const thirdParty = `cexplainer contains code from these libraries.\n\n${notices.join("\n----\n\n")}`;
writeFileSync("LICENSE", own);
writeFileSync("dist/THIRD_PARTY_LICENSES.txt", thirdParty);

// The agent instructions travel with the plugin, together with the validator they call.
const cli = "../core/dist/cli.js";
mkdirSync("dist/skill", { recursive: true });
for (const file of ["SKILL.md", "aspects.md", "format.md"]) copyFileSync(`../../skills/explain-changes/${file}`, `dist/skill/${file}`);
// This file is copied into projects on its own, so it carries the licenses itself.
writeFileSync("dist/skill/cexplainer.mjs", `${readFileSync(cli, "utf8")}\n/*\n${own}\n${thirdParty}*/\n`);
writeFileSync("dist/tour.schema.json", execFileSync(process.execPath, [cli, "schema"]));
