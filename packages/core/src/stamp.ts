import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { locate, locateNear, type Range } from "./anchor.js";
import type { Step, Tour } from "./format.js";
import { partsOf } from "./frame.js";

/**
 * A stamp says what the code behind a step looked like when the tour was last
 * checked. It has two halves: which places the step shows, and what they hold.
 * An author who points a step elsewhere changes the first half, and that must
 * not look like code that has changed.
 */
export async function stampOf(
  tour: Tour,
  step: Step,
  read: (file: string) => Promise<string | undefined>,
): Promise<string | undefined> {
  // Code in a commit cannot change. Only files on disk can.
  if (tour.versions.after !== "worktree") return undefined;
  const { frame } = step;
  // A step that explains its whole frame must notice a change between two parts of it.
  const whole = frame && (!step.focus.length || partsOf(step).length) ? [frame] : [];
  // A link with a note explains the code it leads to.
  const linked = step.links.flatMap((l) => (l.code && l.note ? [l.code] : []));
  const shown = [...whole, ...step.focus, ...linked].filter((f) => f.side === "after");
  const places = shown.map(({ file, symbol, text, to, occurrence }) => ({ file, symbol, text, to, occurrence }));
  if (step.layout.type === "diff" && !step.focus.length) places.push({ file: step.layout.file } as (typeof places)[number]);
  if (!places.length) return undefined;
  const code: string[] = [];
  for (const [i, place] of places.entries()) {
    const source = await read(place.file);
    if (source === undefined) return undefined;
    const around = frame?.file === place.file && frame.side === "after" ? locate(source, frame) : undefined;
    if (around?.error !== undefined) return undefined;
    const find = linked.includes(shown[i] as (typeof linked)[number]) ? locateNear : locate;
    const { range } = find(source, place, around?.range);
    if (!range) return undefined;
    code.push(normalize(source, place.symbol || place.text ? range : undefined));
  }
  return `${hash(JSON.stringify(places))}.${hash(JSON.stringify(code))}`;
}

/** Without a stamp for the same places there is nothing to compare, so the answer is unknown. */
export function compareStamp(tour: Tour, stepId: string, now: string): "same" | "changed" | "unknown" {
  const steps = tour.checked?.steps ?? {};
  const then = Object.hasOwn(steps, stepId) ? steps[stepId]! : "";
  if (then === now) return "same";
  return then.split(".")[0] === now.split(".")[0] ? "changed" : "unknown";
}

/** The tour's source with new stamps at its end. The rest keeps the author's formatting. */
export function withStamps(source: string, tour: Tour, stamps: Record<string, string>): string {
  if (isDeepStrictEqual(tour.checked?.steps ?? {}, stamps)) return source;
  const checked = Object.keys(stamps).length ? { at: new Date().toISOString(), steps: stamps } : undefined;
  const { checked: _, ...rest } = JSON.parse(source) as Record<string, unknown>;
  const wanted = { ...rest, ...(checked && { checked }) };

  const old = /,\s*"checked"\s*:\s*\{[^{}]*\{[^{}]*\}[^{}]*\}\s*\}\s*$/;
  const body = old.test(source) ? source.replace(old, "") : source.trimEnd().slice(0, -1).trimEnd();
  const member = checked ? `,\n  "checked": ${JSON.stringify(checked, null, 2).replaceAll("\n", "\n  ")}` : "";
  const result = `${body}${member}\n}\n`;
  try {
    if (isDeepStrictEqual(JSON.parse(result), wanted)) return result;
  } catch {
    // The author put it in an unusual place, so the formatting is not worth saving.
  }
  return `${JSON.stringify(wanted, null, 2)}\n`;
}

/** Whole lines, so that a change beside a quoted excerpt counts. Indentation does not. */
function normalize(source: string, range?: Range): string {
  const lines = source.split(/\r?\n/);
  const part = range ? lines.slice(range.startLine, range.endLine + 1) : lines;
  return part.map((l) => l.trim()).join("\n").trim();
}

const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 12);
