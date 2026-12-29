import dagre from "@dagrejs/dagre";
import { isVisible, type Change, type CodeLink, type Graph, type Sequence, type SequenceEvent, type View, type Visual } from "./format.js";

/**
 * Draws visuals as plain SVG text, without a browser, so that every editor
 * plugin shows the same picture. Colors come from the --cx-* variables that
 * VISUAL_CSS uses and the host page defines.
 */
export interface DrawOptions {
  view: View;
  highlight: string[];
  /** Attributes that make a part with a code link clickable. */
  link: (code: CodeLink, change: Change) => string;
}

export const VISUAL_CSS = `
.cx { display: block; font-family: var(--cx-font); font-size: 13px; fill: var(--cx-text); }
.cx .shape { fill: var(--cx-surface); stroke: var(--cx-line); stroke-width: 1.25; }
.cx .external .shape { stroke-dasharray: 2 3; }
.cx .solid { fill: var(--cx-text); stroke: var(--cx-text); }
.cx .line { fill: none; stroke: var(--cx-line); stroke-width: 1.25; }
.cx .dashed { stroke-dasharray: 5 4; }
.cx .tip { fill: var(--cx-line); }
.cx .open { fill: none; stroke: var(--cx-line); stroke-width: 1.25; }
.cx .lifeline { stroke: var(--cx-line); opacity: .45; }
.cx .frame { fill: var(--cx-text); fill-opacity: .035; stroke: var(--cx-line); stroke-opacity: .5; }
.cx .name { font-weight: 600; }
.cx .small { font-size: 11.5px; }
.cx .muted { fill: var(--cx-muted); }
.cx .halo { paint-order: stroke; stroke: var(--cx-background); stroke-width: 5px; stroke-linejoin: round; }
.cx .badge { font-size: 10px; font-weight: 600; }
.cx .added > .shape, .cx .added > .line, .cx .added > .open { stroke: var(--cx-added); stroke-width: 1.75; }
.cx .removed > .shape, .cx .removed > .line, .cx .removed > .open { stroke: var(--cx-removed); stroke-width: 1.75; stroke-dasharray: 5 4; }
.cx .changed > .shape, .cx .changed > .line, .cx .changed > .open { stroke: var(--cx-changed); stroke-width: 1.75; }
.cx .added > .tip, .cx .added > .badge { fill: var(--cx-added); }
.cx .removed > .tip, .cx .removed > .badge { fill: var(--cx-removed); }
.cx .changed > .tip, .cx .changed > .badge { fill: var(--cx-changed); }
.cx .failed > .line, .cx .failed > .open { stroke: var(--cx-removed); }
.cx .focus > .shape { stroke: var(--cx-focus); stroke-width: 2.5; fill: var(--cx-focus-surface); }
.cx .focus > .line, .cx .focus > .open { stroke: var(--cx-focus); stroke-width: 2.5; }
.cx .focus > .tip { fill: var(--cx-focus); }
.cx [data-message] { cursor: pointer; }
.cx [data-message]:hover > .name { text-decoration: underline; }
.cx [data-message]:focus-visible { outline: 2px solid var(--cx-focus); outline-offset: 2px; }`;

const BADGES = { added: "NEW", removed: "REMOVED", changed: "CHANGED" };
const LINE = 17;
const SMALL_LINE = 15;

export function drawVisual(visual: Visual, options: DrawOptions): string {
  return visual.type === "sequence" ? drawSequence(visual, options) : drawGraph(visual, options);
}

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const round = (n: number) => Math.round(n * 10) / 10;

/** Estimated on the wide side, since the reader's font is unknown here. */
function widthOf(text: string, size = 13): number {
  let em = 0;
  for (const c of text.normalize("NFC")) {
    if (/[ilj.,:;'|!()[\] ]/.test(c)) em += 0.34;
    else if (/[mwMW@%]/.test(c)) em += 0.92;
    else if (/[A-Z]/.test(c)) em += 0.7;
    else if (c.codePointAt(0)! >= 0x2e80) em += 1.05;
    else em += 0.58;
  }
  return em * size;
}

function wrap(text: string, max: number, size = 13): string[] {
  const lines: string[] = [];
  let line = "";
  const pushLong = (word: string) => {
    // A long identifier has no spaces, so break between its words, or anywhere if it has none.
    let part = "";
    for (const piece of word.split(/(?<=[a-z0-9])(?=[A-Z])|(?<=[_./-])/))
      for (const bit of widthOf(piece, size) > max ? piece : [piece]) {
        if (part && widthOf(part + bit, size) > max) {
          lines.push(part);
          part = "";
        }
        part += bit;
      }
    return part;
  };
  for (const word of text.trim().split(/\s+/)) {
    const joined = line ? `${line} ${word}` : word;
    if (widthOf(joined, size) <= max) line = joined;
    else {
      if (line) lines.push(line);
      line = pushLong(word);
    }
  }
  return line ? [...lines, line] : lines;
}

function textLines(lines: string[], x: number, y: number, step: number, className: string, anchor = "middle"): string {
  return lines
    .map((l, i) => `<text class="${className}" x="${round(x)}" y="${round(y + i * step)}" text-anchor="${anchor}">${escape(l)}</text>`)
    .join("");
}

function group(part: { id?: string; label?: string; change?: Change; code?: CodeLink }, extra: string, o: DrawOptions, inner: string): string {
  // Before the change there was nothing to mark yet.
  const mark = o.view === "before" ? "" : (part.change ?? "");
  const focus = part.id !== undefined && o.highlight.includes(part.id) ? "focus" : "";
  const link = part.code ? ` role="button" tabindex="0" aria-label="${escape(`Open code: ${part.label ?? ""}`)}" ${o.link(part.code, part.change)}` : "";
  return `<g class="${[extra, mark, focus].filter(Boolean).join(" ")}"${link}>${inner}</g>`;
}

const badge = (change: Change, o: DrawOptions, x: number, y: number) =>
  change && o.view !== "before" ? `<text class="badge halo" x="${round(x)}" y="${round(y)}" text-anchor="end">${BADGES[change]}</text>` : "";

function svg(title: string, x: number, y: number, width: number, height: number, inner: string): string {
  const box = [x, y, width, height].map((n) => Math.round(n)).join(" ");
  return `<svg class="cx" xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="${Math.round(width)}" height="${Math.round(height)}" role="group" aria-label="${escape(title)}">${inner}</svg>`;
}

interface Point {
  x: number;
  y: number;
}

function tip(at: Point, from: Point, open = false): string {
  const angle = Math.atan2(at.y - from.y, at.x - from.x);
  const corner = (turn: number) => `${round(at.x - 9 * Math.cos(angle + turn))},${round(at.y - 9 * Math.sin(angle + turn))}`;
  return `<polyline class="${open ? "open" : "tip"}" points="${corner(0.42)} ${round(at.x)},${round(at.y)} ${corner(-0.42)}"/>`;
}

// ---------------------------------------------------------------- maps, flows, states and data

type Node = Graph["nodes"][number];
interface Sized {
  node: Node;
  name: string[];
  detail: string[];
  width: number;
  height: number;
}

/** Room at the end of every row for NEW, REMOVED or CHANGED, if any row needs it. */
const markWidth = (node: Node) => (node.fields.some((f) => f.change) ? 62 : 0);

function measure(node: Node, type: Graph["type"]): Sized {
  const max = node.shape === "decision" ? 130 : 190;
  const name = wrap(node.label, max, 13.5);
  const detail = node.detail ? wrap(node.detail, max, 11.5) : [];
  const marks = markWidth(node);
  const rows = node.fields.map((f) => widthOf(f.name) + (f.type ? widthOf(f.type, 11.5) + 24 : 0) + marks);
  const content = Math.max(...name.map((l) => widthOf(l, 13.5)), ...detail.map((l) => widthOf(l, 11.5)), ...rows);
  const text = name.length * LINE + detail.length * SMALL_LINE;
  if (node.shape === "decision") return { node, name, detail, width: content * 1.5 + 36, height: text * 1.7 + 26 };
  const fields = node.fields.length ? node.fields.length * 20 + 10 : 0;
  const extra = node.shape === "store" || node.shape === "person" ? 12 : 0;
  return { node, name, detail, width: Math.max(content + 30, type === "states" ? 90 : 76), height: text + 20 + extra + fields };
}

function drawNode(s: Sized, x: number, y: number, type: Graph["type"], o: DrawOptions): string {
  const { node, name, detail, width: w, height: h } = s;
  const left = x - w / 2;
  const top = y - h / 2;
  const rect = (r: number) => `<rect class="shape" x="${round(left)}" y="${round(top)}" width="${round(w)}" height="${round(h)}" rx="${r}"/>`;
  let shape = rect(type === "states" ? 16 : 5);
  let textTop = top + 10;
  if (node.shape === "decision") {
    shape = `<polygon class="shape" points="${round(x)},${round(top)} ${round(left + w)},${round(y)} ${round(x)},${round(top + h)} ${round(left)},${round(y)}"/>`;
    textTop = y - (name.length * LINE + detail.length * SMALL_LINE) / 2;
  } else if (node.shape === "store") {
    const [l, r, t, b] = [left, left + w, top + 7, top + h - 7].map(round);
    const arc = `a${round(w / 2)},7 0 0 1`;
    shape = `<path class="shape" d="M${l},${t} ${arc} ${round(w)},0 V${b} ${arc} ${round(-w)},0 Z"/><path class="line" d="M${l},${t} a${round(w / 2)},7 0 0 0 ${round(w)},0"/>`;
    textTop += 10;
  } else if (node.shape === "person") {
    shape = rect(20) + `<circle class="shape" cx="${round(x)}" cy="${round(top)}" r="7"/>`;
    textTop += 6;
  } else if (node.shape === "start") {
    shape = rect(h / 2) + `<circle class="solid" cx="${round(left + 11)}" cy="${round(y)}" r="3.5"/>`;
  } else if (node.shape === "end") {
    shape = rect(h / 2) + `<rect class="line" x="${round(left + 3)}" y="${round(top + 3)}" width="${round(w - 6)}" height="${round(h - 6)}" rx="${round(h / 2 - 3)}"/>`;
  }
  let inner = shape + textLines(name, x, textTop + 13, LINE, "name");
  inner += textLines(detail, x, textTop + name.length * LINE + 11, SMALL_LINE, "small muted");
  if (node.fields.length) {
    const start = top + h - node.fields.length * 20 - 5;
    inner += `<path class="line" d="M${round(left)},${round(start - 3)} h${round(w)}"/>`;
    node.fields.forEach((f, i) => {
      const at = start + i * 20 + 13;
      const marked = f.change && o.view !== "before";
      const typeEnd = left + w - 10 - markWidth(node);
      // A field missing from this view leaves its row empty, so the others stay in place.
      if (!isVisible(f, o.view)) return;
      inner += group({ change: f.change }, "", o,
        textLines([f.name], left + 12, at, 0, "", "start") +
        (f.type ? textLines([f.type], typeEnd, at, 0, "small muted", "end") : "") +
        (marked ? `<text class="badge" x="${round(left + w - 10)}" y="${round(at)}" text-anchor="end">${BADGES[f.change!]}</text>` : ""));
    });
  }
  const [badgeX, badgeY] = node.shape === "decision" ? [x + w / 4 + 46, y - h / 4 - 3] : [left + w - 6, top + 1];
  return group(node, node.shape, o, inner + badge(node.change, o, badgeX, badgeY));
}

/** Where a line toward the middle of a shape meets its outline. */
function outline(s: Sized, center: Point, toward: Point): Point {
  const dx = toward.x - center.x;
  const dy = toward.y - center.y;
  const [a, b] = [Math.abs(dx) / (s.width / 2), Math.abs(dy) / (s.height / 2)];
  const t = 1 / ((s.node.shape === "decision" ? a + b : Math.max(a, b)) || 1);
  return { x: center.x + dx * t, y: center.y + dy * t };
}

function curve(points: Point[]): string {
  const p = points.map(({ x, y }) => ({ x: round(x), y: round(y) }));
  let d = `M${p[0]!.x},${p[0]!.y}`;
  for (let i = 1; i < p.length - 1; i++) {
    const end = i === p.length - 2 ? p[i + 1]! : { x: round((p[i]!.x + p[i + 1]!.x) / 2), y: round((p[i]!.y + p[i + 1]!.y) / 2) };
    d += ` Q${p[i]!.x},${p[i]!.y} ${end.x},${end.y}`;
  }
  return p.length === 2 ? `${d} L${p[1]!.x},${p[1]!.y}` : d;
}

function drawGraph(visual: Graph, o: DrawOptions): string {
  const g = new dagre.graphlib.Graph({ multigraph: true, compound: true });
  g.setGraph({ rankdir: visual.direction === "right" ? "LR" : "TB", nodesep: 34, ranksep: 46, edgesep: 18 });
  g.setDefaultEdgeLabel(() => ({}));

  // Everything takes part in the layout, even what this view hides, so that
  // parts stay where they are when the reader goes from before to after.
  const sized = new Map(visual.nodes.map((n) => [n.id, measure(n, visual.type)]));
  const frames = [...new Set(visual.nodes.flatMap((n) => n.group ?? []))];
  frames.forEach((f) => g.setNode(`frame:${f}`, {}));
  for (const [id, s] of sized) {
    g.setNode(id, { width: s.width, height: s.height });
    if (s.node.group) g.setParent(id, `frame:${s.node.group}`);
  }
  const labels = visual.edges.map((e) => (e.label ? wrap(e.label, 150, 11.5) : []));
  visual.edges.forEach((e, i) => {
    const lines = labels[i]!;
    const width = lines.length ? Math.max(...lines.map((l) => widthOf(l, 11.5))) + 10 : 0;
    g.setEdge(e.from, e.to, { width, height: lines.length * SMALL_LINE + (lines.length ? 6 : 0), labelpos: "c" }, String(i));
  });
  dagre.layout(g);

  const shown = visual.nodes.filter((n) => isVisible(n, o.view));
  const ids = new Set(shown.map((n) => n.id));
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  const include = (x: number, y: number) => {
    box.left = Math.min(box.left, x);
    box.right = Math.max(box.right, x);
    box.top = Math.min(box.top, y);
    box.bottom = Math.max(box.bottom, y);
  };

  let back = "";
  for (const f of frames) {
    const { x, y, width, height } = g.node(`frame:${f}`);
    const top = y - height / 2 - 14;
    include(x - width / 2, top);
    include(x + width / 2, y + height / 2);
    include(x - width / 2 + widthOf(f, 11.5) + 20, top);
    if (!shown.some((n) => n.group === f)) continue;
    back += `<rect class="frame" x="${round(x - width / 2)}" y="${round(top)}" width="${round(width)}" height="${round(height + 14)}" rx="6"/>`;
    back += textLines([f], x - width / 2 + 8, top + 15, 0, "small muted", "start");
  }

  let lines = "";
  let texts = "";
  visual.edges.forEach((e, i) => {
    if (e.from === e.to) {
      const s = sized.get(e.from)!;
      const at = g.node(e.from);
      const text = labels[i]!;
      const down = visual.direction === "down";
      // The loop goes on the side where the layout kept room for it.
      const [a, b, c] = down
        ? [{ x: at.x + s.width / 2, y: at.y - 9 }, { x: at.x + s.width / 2, y: at.y + 9 }, { x: at.x + s.width / 2 + 30, y: at.y }]
        : [{ x: at.x - 11, y: at.y + s.height / 2 }, { x: at.x + 11, y: at.y + s.height / 2 }, { x: at.x, y: at.y + s.height / 2 + 30 }];
      const bend = down ? `C${round(c.x)},${round(a.y - 8)} ${round(c.x)},${round(b.y + 8)}` : `C${round(a.x - 8)},${round(c.y)} ${round(b.x + 8)},${round(c.y)}`;
      const width = Math.max(0, ...text.map((l) => widthOf(l, 11.5)));
      include(down ? c.x + width : c.x - width / 2, c.y);
      include(c.x + width / 2, c.y + (down ? 0 : text.length * SMALL_LINE));
      if (!ids.has(e.from) || !isVisible(e, o.view)) return;
      lines += group({ change: e.change }, "", o, `<path class="line${e.dashed ? " dashed" : ""}" d="M${round(a.x)},${round(a.y)} ${bend} ${round(b.x)},${round(b.y)}"/>${tip(b, { x: b.x + (down ? 9 : 3), y: b.y + (down ? 3 : 9) })}`);
      texts += down
        ? textLines(text, c.x - 2, c.y + 4 - ((text.length - 1) * SMALL_LINE) / 2, SMALL_LINE, "small halo", "start")
        : textLines(text, c.x, c.y + 7, SMALL_LINE, "small halo");
      return;
    }
    const laid = g.edge(e.from, e.to, String(i));
    const points: Point[] = laid.points.map((p: Point) => ({ ...p }));
    const [from, to] = [g.node(e.from), g.node(e.to)];
    points[0] = outline(sized.get(e.from)!, from, points[1]!);
    points[points.length - 1] = outline(sized.get(e.to)!, to, points.at(-2)!);
    points.forEach((p) => include(p.x, p.y));
    const text = labels[i]!;
    if (text.length) {
      include(laid.x! - laid.width / 2, laid.y! - laid.height / 2);
      include(laid.x! + laid.width / 2, laid.y! + laid.height / 2);
    }
    if (!ids.has(e.from) || !ids.has(e.to) || !isVisible(e, o.view)) return;
    // A line between two highlighted parts is part of the story too.
    const focused = o.highlight.includes(e.from) && o.highlight.includes(e.to) ? "focus" : "";
    lines += group({ change: e.change }, focused, o, `<path class="line${e.dashed ? " dashed" : ""}" d="${curve(points)}"/>${tip(points.at(-1)!, points.at(-2)!)}`);
    if (text.length) texts += textLines(text, laid.x!, laid.y! - ((text.length - 1) * SMALL_LINE) / 2 + 4, SMALL_LINE, "small halo");
  });

  let nodes = "";
  for (const [id, s] of sized) {
    const { x, y } = g.node(id);
    include(x - s.width / 2, y - s.height / 2 - 10);
    include(x + s.width / 2, y + s.height / 2);
    if (ids.has(id)) nodes += drawNode(s, x, y, visual.type, o);
  }
  const pad = 14;
  return svg(visual.title, box.left - pad, box.top - pad, box.right - box.left + 2 * pad, box.bottom - box.top + 2 * pad, back + lines + nodes + texts);
}

// ---------------------------------------------------------------- sequences

const MESSAGE_WIDTH = 210;

function drawSequence(visual: Sequence, o: DrawOptions): string {
  const people = visual.participants;
  const names = people.map((p) => wrap(p.label, 130, 13.5));
  const widths = names.map((n) => Math.max(70, ...n.map((l) => widthOf(l, 13.5) + 24)));
  const index = new Map(people.map((p, i) => [p.id, i]));
  const headHeight = Math.max(...names.map((n) => n.length)) * LINE + 16;

  // Columns leave room for every label, also the hidden ones, so views line up.
  const x = [widths[0]! / 2];
  const flat = visual.events.flatMap((e) => (e.kind === "group" ? e.events : [e]));
  const messageLines = (label: string) => wrap(label, MESSAGE_WIDTH, 11.5);
  const widest = (lines: string[]) => Math.max(...lines.map((l) => widthOf(l, 11.5)));
  let right = 0;
  for (let i = 1; i < people.length; i++) x.push(x[i - 1]! + (widths[i - 1]! + widths[i]!) / 2 + 28);
  const spread = (from: number, to: number, needed: number) => {
    const missing = needed - (x[to]! - x[from]!);
    if (missing > 0) for (let i = to; i < x.length; i++) x[i]! += missing;
  };
  for (let to = 0; to < people.length; to++)
    for (const e of flat) {
      if (e.kind === "note") continue;
      const [a, b] = [index.get(e.from)!, index.get(e.to)!].sort((m, n) => m - n) as [number, number];
      const needed = widest(messageLines(e.label));
      if (a !== b && b === to) spread(a, b, needed + 26);
      if (a === b && a + 1 === to) spread(a, to, needed + 56);
    }

  let y = headHeight + 34;
  let body = "";
  const arrow = (e: Exclude<SequenceEvent, { kind: "group" | "note" }>) => {
    const [a, b] = [x[index.get(e.from)!]!, x[index.get(e.to)!]!];
    const lines = messageLines(e.label);
    const dashed = e.kind === "return" ? " dashed" : "";
    const labelWidth = widest(lines);
    let inner: string;
    if (a === b) {
      const top = y - 4;
      y = top + Math.max(24, lines.length * SMALL_LINE);
      inner =
        `<path class="line${dashed}" d="M${round(a)},${round(top)} h28 v${round(y - top)} h-28"/>` +
        (e.kind === "failed" ? cross(a + 28, (top + y) / 2) : tip({ x: a, y }, { x: a + 28, y }, e.kind === "async")) +
        textLines(lines, a + 38, top + 13, SMALL_LINE, "small halo name", "start");
      right = Math.max(right, a + 44 + labelWidth);
    } else {
      y += (lines.length - 1) * SMALL_LINE;
      const way = Math.sign(b - a);
      const end = e.kind === "failed" ? b - way * 16 : b;
      inner =
        textLines(lines, (a + b) / 2, y - 7 - (lines.length - 1) * SMALL_LINE, SMALL_LINE, "small halo name") +
        `<path class="line${dashed}" d="M${round(a)},${round(y)} H${round(end)}"/>` +
        (e.kind === "failed" ? cross(end, y) : tip({ x: b, y }, { x: a, y }, e.kind !== "call"));
    }
    if (e.change && o.view !== "before") inner += textLines([BADGES[e.change]], Math.max(a, b) - 12, y + 12, 0, "badge halo", "end");
    body += group(e, e.kind, o, inner);
    y += e.change ? 46 : 38;
  };
  const note = (e: Extract<SequenceEvent, { kind: "note" }>) => {
    const lines = messageLines(e.label);
    const width = widest(lines) + 20;
    const height = lines.length * SMALL_LINE + 12;
    const at = Math.max(x[index.get(e.over)!]!, width / 2);
    const top = y - 18;
    body += group(e, "note", o, `<rect class="shape" x="${round(at - width / 2)}" y="${round(top)}" width="${round(width)}" height="${height}" rx="2"/>` + textLines(lines, at, top + 17, SMALL_LINE, "small"));
    right = Math.max(right, at + width / 2);
    y = top + height + 32;
  };

  const frames: { top: number; bottom: number; label: string; change: Change }[] = [];
  for (const e of visual.events) {
    if (!isVisible(e, o.view)) continue;
    if (e.kind === "note") note(e);
    else if (e.kind !== "group") arrow(e);
    else {
      const inner = e.events.filter((i) => isVisible(i, o.view));
      if (!inner.length) continue;
      const top = y - 20;
      y += 30;
      for (const i of inner) i.kind === "note" ? note(i) : arrow(i);
      frames.push({ top, bottom: y - 20, label: e.label, change: e.change });
      y += 14;
    }
  }
  const bottom = y - 8;
  right = Math.max(right, x.at(-1)! + widths.at(-1)! / 2, ...frames.map((f) => widthOf(f.label, 11.5) + 20));

  let back = "";
  for (const f of frames)
    back += group({ change: f.change }, "", o, `<rect class="frame" x="-10" y="${round(f.top)}" width="${round(right + 20)}" height="${round(f.bottom - f.top)}" rx="4"/>` + textLines([f.label], 0, f.top + 15, 0, "small name", "start"));
  people.forEach((p, i) => {
    if (!isVisible(p, o.view)) return;
    const [w, at] = [widths[i]!, x[i]!];
    back += `<path class="line lifeline" d="M${round(at)},${headHeight} V${round(bottom)}"/>`;
    body += group(p, "", o,
      `<rect class="shape" x="${round(at - w / 2)}" y="0" width="${round(w)}" height="${headHeight}" rx="5"/>` +
      textLines(names[i]!, at, 8 + 13 + ((headHeight - 16 - names[i]!.length * LINE) / 2), LINE, "name") +
      badge(p.change, o, at + w / 2 - 6, 1));
  });
  return svg(visual.title, -24, -22, right + 48, bottom + 34, back + body);
}

const cross = (x: number, y: number) =>
  `<path class="open" d="M${round(x - 5)},${round(y - 5)} l10,10 m0,-10 l-10,10"/>`;
