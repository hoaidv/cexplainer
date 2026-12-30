import { isDeepStrictEqual } from "node:util";
import type { Step, Tour } from "./format.js";

/**
 * A flow follows calls from frame to frame. Where a step stands in it comes
 * from the tour alone and not from what the reader did before, so jumping to a
 * step gives the same path as walking there.
 */

type Frame = NonNullable<Step["frame"]>;

export interface Crumb {
  label: string;
  /** The step that lights the call which leads on from here. The last crumb has none. */
  step?: string;
}

const stepsOf = (tour: Tour): Step[] => tour.chapters.flatMap((c) => c.steps);

const sameFrame = (a: Frame, b: Frame) => {
  const place = ({ file, side, symbol, text, to, occurrence }: Frame) => ({ file, side, symbol, text, to, occurrence });
  return isDeepStrictEqual(place(a), place(b));
};

/** What to call a frame in few words. */
export function frameName({ name, symbol, text }: Frame): string {
  const first = (name ?? symbol ?? text!).trim().split("\n")[0]!;
  return first.length > 40 ? `${first.slice(0, 39)}…` : first;
}

/** The steps whose calls lead to this one, outermost first. A step in a frame seen before got there the same way. */
function callsTo(tour: Tour, step: Step): Step[] {
  const steps = stepsOf(tour);
  const calls: Step[] = [];
  let at = steps.indexOf(step);
  while (at >= 0) {
    const { frame, via } = steps[at]!;
    if (via) {
      // Always an earlier step, so this ends.
      at = steps.findIndex((s) => s.id === via);
      calls.unshift(steps[at]!);
    } else {
      at = frame ? steps.slice(0, at).map((s) => !!s.frame && sameFrame(s.frame, frame)).lastIndexOf(true) : -1;
    }
  }
  return calls;
}

/** The way from the entry point to a step's frame, one crumb per frame. Empty for a step without one. */
export function pathOf(tour: Tour, step: Step): Crumb[] {
  if (!step.frame) return [];
  return [...callsTo(tour, step).map((s) => ({ label: frameName(s.frame!), step: s.id })), { label: frameName(step.frame) }];
}

export const inFlow = (tour: Tour, step: Step): boolean => tour.chapters.some((c) => c.flow && c.steps.includes(step));

/** Where a flow leaves the reader looking around for how they got there. */
export function roughSpots(tour: Tour): string[] {
  const rough = new Set<string>();
  for (const { flow, steps } of tour.chapters) {
    if (!flow) continue;
    for (const s of steps)
      if (!s.frame && (s.focus.length || s.layout.type === "diff")) rough.add(`${s.id}: in a flow, a step with code needs a frame`);
    // Readers can hide optional steps, and the rest must still hold together.
    for (const shown of [steps, steps.filter((s) => !s.optional)]) {
      const framed = shown.filter((s) => s.frame);
      framed.forEach((s, i) => {
        const before = framed[i - 1];
        const hidden = s.via && !s.optional && stepsOf(tour).some((x) => x.id === s.via && x.optional);
        if (hidden) rough.add(`${s.id}: via names ${s.via}, which is optional, so a reader may not have seen the call`);
        if (!before) return;
        const known = [...callsTo(tour, before), before];
        const isKnown = (frame: Frame) => known.some((k) => sameFrame(k.frame!, frame));
        if (s.via) {
          const call = stepsOf(tour).find((x) => x.id === s.via)!;
          if (!isKnown(call.frame!))
            rough.add(`${s.id}: enters from ${s.via}, but the step before, ${before.id}, is somewhere else. Go back to ${frameName(call.frame!)} first`);
        } else if (!isKnown(s.frame!)) {
          rough.add(`${s.id}: jumps from ${frameName(before.frame!)} to ${frameName(s.frame!)}. Light the call in a step before it, and name that step in via`);
        }
      });
    }
  }
  return [...rough];
}
