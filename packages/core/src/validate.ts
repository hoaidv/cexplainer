import { locate, type Range } from "./anchor.js";
import { linkSide, parseTour, visualParts, type Side, type Tour } from "./format.js";
import { changedFiles, readSide, type ChangedFile, type Hunk } from "./git.js";

export interface Report {
  tour?: Tour;
  errors: string[];
  warnings: string[];
}

/** More boxes than this, and the reader starts searching instead of understanding. */
const MANY_PARTS = 12;

interface Shown {
  file: string;
  side: Side;
  range?: Range;
}

/** Checks a tour against the real code: format, every place it points at, and changes it leaves out. */
export async function validateTour(root: string, source: string): Promise<Report> {
  const parsed = parseTour(source, { strict: true });
  if (!parsed.tour) return { errors: parsed.errors!, warnings: [] };
  const { tour } = parsed;
  const errors: string[] = [];
  const warnings: string[] = [];
  const shown: Shown[] = [];

  const cache = new Map<string, Promise<string | undefined>>();
  const read = (side: Side, file: string) => {
    const key = `${side}:${file}`;
    if (!cache.has(key)) cache.set(key, readSide(root, tour, side, file));
    return cache.get(key)!;
  };

  const { before, after } = tour.versions;
  for (const [name, ref] of [["before", before], ["after", after]] as const)
    if (ref && ref !== "worktree" && !/^[0-9a-f]{40,64}$/.test(ref))
      warnings.push(`versions.${name}: "${ref}" can point at another commit later. Use the full commit hash`);

  try {
    for (const step of tour.chapters.flatMap((c) => c.steps)) {
      if (step.layout.type === "diff") {
        const { file, beforeFile = file } = step.layout;
        const [old, now] = await Promise.all([read("before", beforeFile), read("after", file)]);
        if (old === undefined && now === undefined) errors.push(`${step.id}: ${file} exists neither before nor after`);
        else if (old === now) errors.push(`${step.id}: ${file} is the same before and after, so its diff is empty`);
        shown.push({ file, side: "after" }, { file: beforeFile, side: "before" });
      }
      for (const focus of step.focus) {
        const text = await read(focus.side, focus.file);
        if (text === undefined) {
          errors.push(`${step.id}: ${focus.file} does not exist ${focus.side} the change`);
          continue;
        }
        const found = locate(text, focus);
        if (found.error !== undefined) errors.push(`${step.id}: ${found.error} in ${focus.file} (${focus.side})`);
        else shown.push({ file: focus.file, side: focus.side, range: focus.text || focus.symbol ? found.range : undefined });
      }
    }
    const used = new Set(tour.chapters.flatMap((c) => c.steps).map((s) => s.visual?.id));
    for (const [id, visual] of Object.entries(tour.visuals)) {
      if (!used.has(id)) errors.push(`visuals.${id}: no step shows it`);
      const count = visual.type === "sequence" ? visual.participants.length : visual.nodes.length;
      if (count > MANY_PARTS) warnings.push(`visuals.${id}: ${count} parts are hard to take in. Keep what the story needs`);
      for (const part of visualParts(visual)) {
        if (!part.code) continue;
        const side = linkSide(part);
        const where = `visuals.${id}${part.id ? `.${part.id}` : ""}`;
        if (side === "before" && !before) {
          errors.push(`${where}: links to code before the change, so versions.before is needed`);
          continue;
        }
        const text = await read(side, part.code.file);
        const found = text === undefined ? undefined : locate(text, part.code);
        if (!found) errors.push(`${where}: ${part.code.file} does not exist ${side} the change`);
        else if (found.error !== undefined) errors.push(`${where}: ${found.error} in ${part.code.file} (${side})`);
      }
    }
    if (before) errors.push(...unexplained(tour, await changedFiles(root, before, after), shown));
  } catch (e) {
    errors.push((e as Error).message.trim());
  }
  return { tour, errors, warnings };
}

function unexplained(tour: Tour, changes: ChangedFile[], shown: Shown[]): string[] {
  const minor = new Set(tour.minor.map((m) => m.file));
  const problems: string[] = [];
  for (const change of changes) {
    if (minor.delete(change.file)) continue;
    const here = shown.filter((s) => s.file === (s.side === "before" ? change.beforeFile : change.file));
    if (change.hunks.length === 0) {
      if (here.length === 0) problems.push(`Not explained: ${change.file} (renamed, binary or mode change)`);
      continue;
    }
    for (const hunk of change.hunks)
      if (!here.some((s) => s.range && covers(s.side, s.range, hunk)))
        problems.push(`Not explained: ${change.file} ${describeHunk(hunk)}`);
  }
  for (const file of minor) problems.push(`minor: ${file} has no changes`);
  return problems.map((p) => (p.startsWith("Not") ? `${p}. Focus a step on it, or list the file in minor` : p));
}

function covers(side: Side, range: Range, hunk: Hunk): boolean {
  const first = range.startLine + 1;
  const last = range.endLine + 1;
  const [start, count, other] =
    side === "before" ? [hunk.oldStart, hunk.oldCount, hunk.newCount] : [hunk.newStart, hunk.newCount, hunk.oldCount];
  if (count > 0) return first <= start + count - 1 && last >= start;
  // Nothing on this side. Removed code can be explained where it used to be; added code must be shown.
  return side === "after" && other > 0 && first <= start + 1 && last >= start;
}

function describeHunk(h: Hunk): string {
  if (h.newCount === Infinity) return "(new file)";
  const lines = (start: number, count: number) => (count === 1 ? `line ${start}` : `lines ${start}-${start + count - 1}`);
  if (h.newCount === 0) return `${lines(h.oldStart, h.oldCount)} of the old version (removed)`;
  return lines(h.newStart, h.newCount);
}
