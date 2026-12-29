import { readFile, writeFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { TOUR_DIR, tourJsonSchema } from "./format.js";
import { withStamps } from "./stamp.js";
import { validateTour } from "./validate.js";

const USAGE = `Usage:
  validate <file.tour.json> [--root <dir>]   Check a tour against the code. When it is fine, note in
                                             it what the code looked like, to notice later changes
  schema                                     Print the JSON Schema of the format

The root defaults to the folder that holds ${TOUR_DIR}, else the current folder.`;

async function main(args: string[]): Promise<number> {
  const [command, file, flag, dir, ...rest] = args;
  if (command === "schema" && !file) {
    console.log(JSON.stringify(tourJsonSchema(), null, 2));
    return 0;
  }
  if (command !== "validate" || !file || rest.length || (flag && (flag !== "--root" || !dir))) {
    console.error(USAGE);
    return 2;
  }
  const parent = dirname(resolve(file));
  const root = dir ? resolve(dir) : basename(parent) === TOUR_DIR ? dirname(parent) : process.cwd();
  const source = await readFile(file, "utf8");
  const { tour, errors, warnings, stamps } = await validateTour(root, source);
  for (const e of errors) console.log(`error    ${e}`);
  for (const w of warnings) console.log(`warning  ${w}`);
  if (errors.length) {
    console.log(`\n${errors.length} to fix.`);
    return 1;
  }
  const stamped = withStamps(source, tour!, stamps);
  if (stamped !== source) await writeFile(file, stamped);
  console.log(`OK: "${tour!.title}", ${tour!.chapters.flatMap((c) => c.steps).length} steps.`);
  return 0;
}

main(process.argv.slice(2)).then(
  (code) => (process.exitCode = code),
  (e: Error) => {
    console.error(e.message);
    process.exitCode = 2;
  },
);
