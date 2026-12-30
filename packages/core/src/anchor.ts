import type { Focus } from "./format.js";

/** Zero-based; end is exclusive, as in most editors. */
export interface Range {
  startLine: number;
  startChar: number;
  endLine: number;
  endChar: number;
}
export type Located = { range: Range; error?: undefined } | { range?: undefined; error: string };

type Query = Pick<Focus, "symbol" | "text" | "to" | "occurrence">;

/**
 * Finds the place a focus points at. Places are named by their code instead of
 * by line number: authors get line numbers wrong, and code moves.
 * Returns an error, never a guess, when there is no match or more than one.
 * Within a frame, only what lies inside it counts.
 */
export function locate(source: string, query: Query, frame?: Range): Located {
  const lines = source.split(/\r?\n/);
  let area: Range = frame ?? wholeLines(lines, 0, lines.length - 1);

  if (query.symbol) {
    const found = pick(
      findSymbol(lines, query.symbol).filter((s) => !frame || (s.startLine >= frame.startLine && s.endLine <= frame.endLine)),
      `declaration of ${query.symbol}`,
      query.text ? undefined : query.occurrence,
    );
    if (found.error !== undefined || !query.text) return found;
    area = found.range;
  }
  if (!query.text) return { range: { startLine: 0, startChar: 0, endLine: 0, endChar: 0 } };

  const start = pick(findText(lines, query.text, area), describe(query.text), query.occurrence);
  if (start.error !== undefined || !query.to) return start;

  const rest = { ...area, startLine: start.range.endLine, startChar: start.range.endChar };
  const end = findText(lines, query.to, rest)[0];
  if (!end) return { error: `Found ${describe(query.text)}, but not ${describe(query.to)} after it` };
  return { range: { ...start.range, endLine: end.endLine, endChar: end.endChar } };
}

/** Like locate, but looks inside the frame first and then in the whole file. */
export function locateNear(source: string, query: Query, frame?: Range): Located {
  const inside = frame && locate(source, query, frame);
  if (inside?.range) return inside;
  const anywhere = locate(source, query);
  return anywhere.range ? anywhere : (inside ?? anywhere);
}

/**
 * The line of the new version where an explanation of an old line belongs:
 * just below the old code, going by the nearest line that both versions have.
 */
export function carryLine(before: string, after: string, line: number): number {
  const old = before.split(/\r?\n/);
  const now = after.split(/\r?\n/);
  const count = (lines: string[], text: string) => lines.filter((l) => l === text).length;
  const landmark = (i: number) => {
    const text = old[i]!;
    return text.trim() && count(old, text) === 1 && count(now, text) === 1 ? now.indexOf(text) : -1;
  };
  for (let distance = 0; distance < old.length; distance++)
    for (const i of [line + distance, line - distance]) if (old[i] !== undefined && landmark(i) !== -1) return landmark(i);
  return 0;
}

function describe(text: string): string {
  const [first, ...more] = text.trim().split(/\r?\n/) as [string, ...string[]];
  const rest = more.length ? ` and the ${more.length === 1 ? "line" : `${more.length} lines`} after it` : "";
  return `"${first.length > 60 ? first.slice(0, 60) + "…" : first}"${rest}`;
}

function pick(matches: Range[], what: string, occurrence?: number): Located {
  if (matches.length === 0) return { error: `Could not find ${what}` };
  if (occurrence !== undefined) {
    const range = matches[occurrence - 1];
    return range ? { range } : { error: `Asked for match ${occurrence} of ${what}, but there are ${matches.length}` };
  }
  if (matches.length > 1) {
    const at = matches.slice(0, 8).map((m) => m.startLine + 1).join(", ");
    return { error: `Found ${what} ${matches.length} times (lines ${at}). Quote more code, or set occurrence` };
  }
  return { range: matches[0]! };
}

const indentOf = (line: string) => line.length - line.trimStart().length;

function wholeLines(lines: string[], first: number, last: number): Range {
  return { startLine: first, startChar: indentOf(lines[first]!), endLine: last, endChar: lines[last]!.trimEnd().length };
}

function findText(lines: string[], text: string, area: Range): Range[] {
  const wanted = text.trim().split(/\r?\n/).map((l) => l.trim());
  const found: Range[] = [];

  if (wanted.length === 1) {
    const needle = wanted[0]!;
    for (let i = area.startLine; i <= area.endLine; i++) {
      const line = lines[i]!;
      const limit = i === area.endLine ? area.endChar : line.length;
      let at = line.indexOf(needle, i === area.startLine ? area.startChar : 0);
      while (at !== -1 && at + needle.length <= limit) {
        found.push({ startLine: i, startChar: at, endLine: i, endChar: at + needle.length });
        at = line.indexOf(needle, at + needle.length);
      }
    }
    return found;
  }

  // Several lines: indentation may differ, since quoted code is often re-indented.
  const first = area.startChar > indentOf(lines[area.startLine]!) ? area.startLine + 1 : area.startLine;
  for (let i = first; i + wanted.length - 1 <= area.endLine; i++) {
    if (wanted.every((w, n) => lines[i + n]!.trim() === w)) found.push(wholeLines(lines, i, i + wanted.length - 1));
  }
  return found;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const KEYWORDS =
  "function\\*?|class|interface|type|enum|struct|union|trait|impl|def|defp|defmodule|fn|func|fun|module|namespace|object|record|protocol|extension|const|let|var|val|static|mod|macro_rules!|package|sub|#\\s*define|CREATE\\s+TABLE";
const NOT_A_DECLARATION = /^\s*(return|await|new|throw|else|yield|if|while|for|switch|case|delete|typeof|assert|goto)\b/;

/**
 * Finds declarations by their shape, without a parser, so that the validator
 * and every editor plugin agree on the answer in any language.
 */
function findSymbol(lines: string[], symbol: string): Range[] {
  const parts = symbol.split(/::|\.|#/).filter(Boolean);
  let areas = [{ first: 0, last: lines.length - 1 }];

  if (parts.length > 1) {
    // Methods declared outside their type: Go's func (g *Gateway) Charge, C++'s Gateway::charge.
    const name = escape(parts.at(-1)!);
    const owner = escape(parts.at(-2)!);
    const outside = new RegExp(`^\\s*func\\s*\\(\\s*(\\w+\\s+)?\\*?${owner}\\b[^)]*\\)\\s*${name}\\b|\\b${owner}(<[^>]*>)?::${name}\\s*\\(`);
    const starts = lines.flatMap((l, i) => (outside.test(l) && !NOT_A_DECLARATION.test(l) && !/;\s*$/.test(l) ? [i] : []));
    if (starts.length) return starts.map((i) => wholeLines(lines, i, blockEnd(lines, i)));
  }

  parts.forEach((part, depth) => {
    areas = areas.flatMap(({ first, last }) =>
      findDeclarations(lines, part, depth === 0 ? first : first + 1, last).map((i) => ({
        first: i,
        last: Math.min(blockEnd(lines, i), last),
      })),
    );
  });
  return areas.map((a) => wholeLines(lines, a.first, a.last));
}

function findDeclarations(lines: string[], rawName: string, first: number, last: number): number[] {
  const name = `(?<![\\w$])${escape(rawName)}(?![\\w$])`;
  const keyword = new RegExp(`(?<![\\w.])(${KEYWORDS})\\s+(\\([^)]*\\)\\s*)?${name}`, "i");
  const callable = new RegExp(`^[\\w\\s<>,*&:\\[\\]?~@#]*${name}\\s*(<[^>(]*>)?\\(`);
  const assigned = new RegExp(`^\\s*((export|public|private|protected|static|readonly|final|declare|override)\\s+)*["']?${name}["']?\\??\\s*(:[^=]*)?(=(?!=)|:(?!:))`);

  const tiers: ((line: string, i: number) => boolean)[] = [
    (line) => keyword.test(line) && !/^\s*(\/\/|\*|\/\*)/.test(line),
    (line, i) => {
      const match = callable.exec(line);
      return !!match && !NOT_A_DECLARATION.test(line) && hasBody(lines, i, match[0].length - 1);
    },
    (line) => assigned.test(line),
  ];
  for (const isDeclaration of tiers) {
    const found: number[] = [];
    for (let i = first; i <= last; i++) if (isDeclaration(lines[i]!, i)) found.push(i);
    if (found.length) return found;
  }
  return [];
}

/** Whether the parameter list opening at this place is followed by a { body. */
function hasBody(lines: string[], line: number, char: number): boolean {
  const text = [lines[line]!.slice(char), ...lines.slice(line + 1, line + 40)].join("\n");
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")" && --depth === 0) return /^\s*(:[^;={]*|->[^;{]*|[\w\s,.<>&()]*)\{/.test(text.slice(i + 1));
  }
  return false;
}

/** Last line of the block that starts here, judged by indentation. */
function blockEnd(lines: string[], start: number): number {
  // Text inside a multi-line string need not be indented. A stray quote would
  // swallow the rest of the file, so then strings are not considered.
  return findBlockEnd(lines, start, true) ?? findBlockEnd(lines, start, false)!;
}

function findBlockEnd(lines: string[], start: number, strings: boolean): number | undefined {
  const quotes = ["`", '"""', "'''"].map((mark) => ({ mark, open: false }));
  const read = (line: string) => {
    for (const q of quotes) if (line.replaceAll("\\`", "").split(q.mark).length % 2 === 0) q.open = !q.open;
  };
  const inString = () => strings && quotes.some((q) => q.open);
  read(lines[start]!);
  const indent = indentOf(lines[start]!);
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i]!;
    const text = line.trim();
    const inside = inString();
    read(line);
    if (!text) continue;
    if (inside || indentOf(line) > indent) {
      end = i;
      continue;
    }
    if (/^#/.test(text) || /^(public|private|protected)\s*:/.test(text)) continue;
    if (indentOf(line) < indent) return end;
    if (text === "{" && end === i - 1) {
      end = i;
      continue;
    }
    if (/^([})\]]|end\b)/.test(text)) {
      end = i;
      // "): Promise<void> {" and "} else {" close one part and open the next.
      if (/[{(\[:]$/.test(text)) continue;
    }
    return end;
  }
  return inString() ? undefined : end;
}
