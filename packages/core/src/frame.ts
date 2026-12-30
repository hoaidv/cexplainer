import type { Step } from "./format.js";

/**
 * A frame is the block a step happens in. It stands still while a light moves
 * over it. What to dim and when to scroll is decided here, so that every
 * editor feels the same.
 */

/** Lines, zero-based and both included. */
export interface Span {
  startLine: number;
  endLine: number;
}

/** The parts of a frame that a reader walks through one by one: its places with a note. */
export const partsOf = (step: Step): Step["focus"] => (step.frame ? step.focus.filter((f) => f.note) : []);

/** What to dim while some lines are lit: strongly outside the frame, lightly inside it. */
export function dimmed(lineCount: number, frame: Span, lit: Span[]): { outside: Span[]; inside: Span[] } {
  return {
    outside: without({ startLine: 0, endLine: lineCount - 1 }, [frame, ...lit]),
    inside: without(frame, lit),
  };
}

/** The lines of an area that none of the spans holds. */
export function without(area: Span, spans: Span[]): Span[] {
  const rest: Span[] = [];
  let next = area.startLine;
  for (const { startLine, endLine } of [...spans].sort((a, b) => a.startLine - b.startLine)) {
    if (startLine > next) rest.push({ startLine: next, endLine: Math.min(startLine - 1, area.endLine) });
    next = Math.max(next, endLine + 1);
    if (next > area.endLine) return rest;
  }
  rest.push({ startLine: next, endLine: area.endLine });
  return rest;
}

/** The part a line belongs to, counted from 1, or 0 for none. The smallest wins when parts nest. */
export function partAt(parts: Span[], line: number): number {
  const size = (n: number) => parts[n]!.endLine - parts[n]!.startLine;
  const holding = [...parts.keys()].filter((n) => parts[n]!.startLine <= line && line <= parts[n]!.endLine);
  return holding.length ? holding.reduce((best, n) => (size(n) < size(best) ? n : best)) + 1 : 0;
}

/** Lines kept free above what is scrolled to, since editors may cover the first ones. */
const MARGIN = 2;

/**
 * The line to scroll to the top, or undefined to leave the view alone, which
 * is the point of a frame. Prefers to show the frame from its start.
 */
export function scrollFor(visible: Span | undefined, frame: Span, lit: Span): number | undefined {
  const height = visible ? visible.endLine - visible.startLine + 1 : 0;
  const shows = (s: Span) => !!visible && visible.startLine <= s.startLine && s.endLine <= visible.endLine;
  const fits = (s: Span) => s.endLine - s.startLine + 1 + MARGIN <= height;
  // A frame that fits is shown whole. For a longer one, seeing the lit lines is enough.
  if (shows(frame) || (!fits(frame) && shows(lit))) return undefined;
  const top = (line: number) => Math.max(0, line - MARGIN);
  if (fits({ startLine: frame.startLine, endLine: lit.endLine })) return top(frame.startLine);
  if (!fits(lit)) return top(lit.startLine);
  // Leave some of what came before in sight.
  return Math.max(0, lit.startLine - Math.floor((height - (lit.endLine - lit.startLine + 1)) / 3));
}
