import { locate, locateNear, type Range } from "./anchor.js";
import { roughSpots } from "./flow.js";
import { isVisible, linkSide, parseTour, visualParts, type Side, type Tour } from "./format.js";
import { partsOf, without } from "./frame.js";
import { changedFiles, readSide, requireCommit, type ChangedFile, type Hunk } from "./git.js";
import { compareStamp, stampOf } from "./stamp.js";

export interface Report {
  tour?: Tour;
  errors: string[];
  warnings: string[];
  /** What the code behind each step looks like now. */
  stamps: Record<string, string>;
}

/** How far the code has moved away from a tour. */
export interface Staleness {
  /** Steps that point at code, or show links to code, that is gone. */
  missing: string[];
  /** Steps whose places still exist, but hold other code than when the tour was checked. */
  changed: string[];
  /** Files with changes that the tour neither explains nor lists. */
  unexplained: string[];
  /** Why the tour could not be compared at all, such as a commit that is not here. */
  problem?: string;
}

interface Examined extends Report {
  staleness: Staleness;
}

/** More boxes than this, and the reader starts searching instead of understanding. */
const MANY_PARTS = 12;
const MANY_WORDS = 130;
/** For one part of a frame, which the reader takes in at a glance. */
const MANY_NOTE_WORDS = 60;

interface Shown {
  file: string;
  side: Side;
  range?: Range;
}

/** A place listed in minor. Without a range, the whole file. */
type SetAside = Shown & { name: string };

/** Checks a tour against the real code: format, every place it points at, and changes it leaves out. */
export async function validateTour(root: string, source: string): Promise<Report> {
  const parsed = parseTour(source, { strict: true });
  if (!parsed.tour) return { errors: parsed.errors!, warnings: [], stamps: {} };
  const { staleness, ...report } = await examine(root, parsed.tour);
  for (const id of staleness.changed)
    report.warnings.push(`${id}: the code it shows has changed since the last check. Make sure its text is still true`);
  return report;
}

export const checkStaleness = async (root: string, tour: Tour): Promise<Staleness> => (await examine(root, tour)).staleness;

async function examine(root: string, tour: Tour): Promise<Examined> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const shown: Shown[] = [];
  const stamps: Record<string, string> = {};
  const missing = new Set<string>();
  const changed: string[] = [];
  let left: Unexplained[] = [];
  let problem: string | undefined;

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

  errors.push(...roughSpots(tour));
  const steps = tour.chapters.flatMap((c) => c.steps);
  /** The lines each step lights, to see whether a call is among them. */
  const lit = new Map<string, string>();
  try {
    for (const ref of [before, after]) if (ref && ref !== "worktree") await requireCommit(root, ref);
    for (const step of steps) {
      if (step.layout.type === "diff") {
        const { file, beforeFile = file } = step.layout;
        const [old, now] = await Promise.all([read("before", beforeFile), read("after", file)]);
        const fault =
          old === undefined && now === undefined
            ? `${file} exists neither before nor after`
            : old === now && `${file} is the same before and after, so its diff is empty`;
        if (fault) {
          errors.push(`${step.id}: ${fault}`);
          missing.add(step.id);
        }
        shown.push({ file, side: "after" }, { file: beforeFile, side: "before" });
      }
      const words = countWords(step.body);
      if (step.frame && words > MANY_WORDS) warnings.push(`${step.id}: ${words} words beside the code is a lot. Make one point`);
      else if (step.focus.length && words > MANY_WORDS)
        warnings.push(`${step.id}: ${words} words between lines of code is a lot. Make one point`);
      const { frame } = step;
      let area: Range | undefined;
      const parts: Range[] = [];
      if (frame) {
        const text = await read(frame.side, frame.file);
        const found = text === undefined ? undefined : locate(text, frame);
        if (!found?.range) {
          const error = found ? `${found.error} in ${frame.file} (${frame.side})` : `${frame.file} does not exist ${frame.side} the change`;
          errors.push(`${step.id}: frame: ${error}`);
          missing.add(step.id);
          continue; // Its places are looked up inside it.
        }
        area = found.range;
        // With places, those are what the step explains, and the rest of the frame must not pass as explained.
        if (!step.focus.length) shown.push({ file: frame.file, side: frame.side, range: area });
      }
      for (const focus of step.focus) {
        const text = await read(focus.side, focus.file);
        if (text === undefined) {
          errors.push(`${step.id}: ${focus.file} does not exist ${focus.side} the change`);
          missing.add(step.id);
          continue;
        }
        const found = locate(text, focus, area);
        if (found.error !== undefined) {
          errors.push(`${step.id}: ${found.error} in ${area ? "the frame in " : ""}${focus.file} (${focus.side})`);
          missing.add(step.id);
          continue;
        }
        shown.push({ file: focus.file, side: focus.side, range: focus.text || focus.symbol ? found.range : undefined });
        parts.push(found.range);
        const lines = text.split(/\r?\n/).slice(found.range.startLine, found.range.endLine + 1);
        lit.set(step.id, [lit.get(step.id), ...lines].join("\n"));
      }
      const callee = frame?.symbol?.split(/::|\.|#/).at(-1);
      if (step.via && callee && lit.has(step.via) && !lit.get(step.via)!.includes(callee))
        warnings.push(`${step.id}: the code that ${step.via} lights does not mention ${callee}. If the call is indirect, say in the body how it gets here`);
      for (const [i, { code, note }] of step.links.entries()) {
        if (!code) continue;
        const text = await read(code.side, code.file);
        const near = frame?.file === code.file && frame.side === code.side ? area : undefined;
        const found = text === undefined ? undefined : locateNear(text, code, near);
        if (!found?.range) {
          const error = found ? `${found.error} in ${code.file} (${code.side})` : `${code.file} does not exist ${code.side} the change`;
          errors.push(`${step.id}: link ${i + 1}: ${error}`);
          missing.add(step.id);
        } else if (note) shown.push({ file: code.file, side: code.side, range: found.range });
      }
      if (area && partsOf(step).length && parts.length === step.focus.length) {
        step.focus.forEach((f, i) => {
          const count = countWords(f.note!);
          if (count > MANY_NOTE_WORDS) warnings.push(`${step.id}: part ${i + 1} has ${count} words. Shorten it, or split the part`);
        });
        const gaps = unexplainedLines((await read(frame!.side, frame!.file))!, area, parts);
        if (gaps.length) warnings.push(`${step.id}: no part of the frame explains ${gaps.join(", ")}. Add a part, or widen one`);
      }
      const stamp = await stampOf(tour, step, (file) => read("after", file));
      if (!stamp) continue;
      stamps[step.id] = stamp;
      if (compareStamp(tour, step.id, stamp) === "changed") changed.push(step.id);
    }
    const used = new Set(steps.map((s) => s.visual?.id));
    for (const [id, visual] of Object.entries(tour.visuals)) {
      if (!used.has(id)) errors.push(`visuals.${id}: no step shows it`);
      const count = visual.type === "sequence" ? visual.participants.length : visual.nodes.length;
      if (count > MANY_PARTS) warnings.push(`visuals.${id}: ${count} parts are hard to take in. Keep what the story needs`);
      for (const part of visualParts(visual)) {
        if (!part.code) continue;
        const side = linkSide(part);
        const where = `visuals.${id}${part.id ? `.${part.id}` : ""}`;
        const broken = (error: string) => {
          errors.push(`${where}: ${error}`);
          for (const step of steps) if (step.visual?.id === id && isVisible(part, step.visual.view)) missing.add(step.id);
        };
        if (side === "before" && !before) {
          broken("links to code before the change, so versions.before is needed");
          continue;
        }
        const text = await read(side, part.code.file);
        const found = text === undefined ? undefined : locate(text, part.code);
        if (!found) broken(`${part.code.file} does not exist ${side} the change`);
        else if (found.error !== undefined) broken(`${found.error} in ${part.code.file} (${side})`);
      }
    }
    if (before) {
      const setAside: SetAside[] = [];
      for (const m of tour.minor) {
        if (!m.text && !m.symbol) {
          setAside.push({ file: m.file, side: "after", name: m.file });
          continue;
        }
        const text = await read(m.side, m.file);
        const found = text === undefined ? undefined : locate(text, m);
        if (!found) errors.push(`minor: ${m.file} does not exist ${m.side} the change`);
        else if (found.error !== undefined) errors.push(`minor: ${found.error} in ${m.file} (${m.side})`);
        else setAside.push({ file: m.file, side: m.side, range: found.range, name: `${m.file} line ${found.range.startLine + 1} (${m.side})` });
      }
      const result = findUnexplained(await changedFiles(root, before, after), shown, setAside);
      left = result.left;
      const advice = "Focus a step on it if the reader needs it, else list it in minor with the reason";
      errors.push(...left.map(({ file, what }) => `Not explained: ${file} ${what}. ${advice}`));
      errors.push(...result.unused.map((m) => `minor: nothing changed at ${m.name}`));
    }
  } catch (e) {
    problem = (e as Error).message.trim();
    errors.push(problem);
  }
  const staleness = {
    missing: steps.map((s) => s.id).filter((id) => missing.has(id)),
    changed: changed.filter((id) => !missing.has(id)),
    // What two fixed commits hold never changes, so a gap there is a flaw of the tour, not its age.
    unexplained: after === "worktree" ? [...new Set(left.map((u) => u.file))] : [],
    problem,
  };
  return { tour, errors, warnings, stamps, staleness };
}

const countWords = (text: string) => text.trim().split(/\s+/).length;

/** Lines of a frame that hold code, but that no part explains. Its opening, up to the body, needs no part. */
function unexplainedLines(source: string, frame: Range, parts: Range[]): string[] {
  const lines = source.split(/\r?\n/);
  const opening = lines.slice(frame.startLine, frame.endLine + 1).findIndex((l) => /([{:]|=>)\s*$/.test(l));
  const body = { startLine: frame.startLine + Math.max(0, opening) + 1, endLine: frame.endLine };
  if (body.startLine > body.endLine) return [];
  const saysSomething = (n: number) =>
    !/^\W*(else|try|finally|do|then|begin|end|fi|done)?\W*$/i.test(lines[n]!) && !/^\s*(\/\/|#|\*|\/\*|--)/.test(lines[n]!);
  return without(body, parts).flatMap(({ startLine, endLine }) => {
    while (startLine <= endLine && !saysSomething(startLine)) startLine++;
    while (endLine > startLine && !saysSomething(endLine)) endLine--;
    if (startLine > endLine) return [];
    return [startLine === endLine ? `line ${startLine + 1}` : `lines ${startLine + 1}-${endLine + 1}`];
  });
}

interface Unexplained {
  file: string;
  what: string;
}

function findUnexplained(changes: ChangedFile[], shown: Shown[], setAside: SetAside[]) {
  const left: Unexplained[] = [];
  const used = new Set<SetAside>();
  for (const change of changes) {
    const isHere = (s: Shown) => s.file === (s.side === "before" ? change.beforeFile : change.file);
    const wholeFile = setAside.find((m) => m.file === change.file && !m.range);
    if (wholeFile) used.add(wholeFile);
    if (change.hunks.length === 0 && !wholeFile && !shown.some(isHere))
      left.push({ file: change.file, what: "(renamed, binary or mode change)" });
    for (const hunk of change.hunks) {
      const covering = (s: Shown) => isHere(s) && s.range && covers(s.side, s.range, hunk);
      const places = setAside.filter(covering);
      places.forEach((m) => used.add(m));
      if (!wholeFile && !places.length && !shown.some(covering)) left.push({ file: change.file, what: describeHunk(hunk) });
    }
  }
  return { left, unused: setAside.filter((m) => !used.has(m)) };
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
