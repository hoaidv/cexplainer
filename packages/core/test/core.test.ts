import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { carryLine, changedFiles, checkStaleness, dimmed, drawVisual, locate, parseDiff, parseTour, partAt, pathOf, readAt, scrollFor, validateTour, withStamps } from "../src/index.js";

const lines = (source: string, query: Parameters<typeof locate>[1]) => {
  const found = locate(source, query);
  return found.range ? [found.range.startLine + 1, found.range.endLine + 1] : found.error;
};

const TS = `import { post } from "./http";

export async function charge(
  req: Request,
): Promise<Receipt> {
  const res = await post(req);
  return res.body;
}

export class Gateway {
  constructor(private url: string) {}

  async charge(req: Request): Promise<Receipt> {
    if (!req) {
      throw new Error("empty");
    }
    return post(req);
  }

  refund = async (id: string) => {
    return post(id);
  };
}

const LIMIT = 3;
charge(a, () => {
  done();
});
`;

test("locates symbols by their shape", () => {
  assert.deepEqual(lines(TS, { symbol: "Gateway" }), [10, 23]);
  assert.deepEqual(lines(TS, { symbol: "Gateway.charge" }), [13, 18]);
  assert.deepEqual(lines(TS, { symbol: "Gateway.refund" }), [20, 22]);
  assert.deepEqual(lines(TS, { symbol: "charge" }), [3, 8]);
  assert.deepEqual(lines(TS, { symbol: "LIMIT" }), [25, 25]);
  assert.match(String(lines(TS, { symbol: "nope" })), /Could not find/);
});

test("locates symbols in other languages", () => {
  const py = "class A:\n    def run(\n        self,\n    ):\n        x = 1\n\n        return x\n\n    def stop(self):\n        pass\n\nB = 2\n";
  assert.deepEqual(lines(py, { symbol: "A.run" }), [2, 7]);
  assert.deepEqual(lines(py, { symbol: "A" }), [1, 10]);
  const go = "type G struct {\n\turl string\n}\n\nfunc (g *G) Charge(r int) error {\n\treturn nil\n}\n\nfunc main() {\n}\n";
  assert.deepEqual(lines(go, { symbol: "G.Charge" }), [5, 7]);
  assert.deepEqual(lines(go, { symbol: "G" }), [1, 3]);
  const c = "int add(int a, int b);\n\nstatic int\nadd(int a, int b)\n{\n#ifdef X\n    a++;\n#endif\n    return a + b;\n}\n\nint x;\n";
  assert.deepEqual(lines(c, { symbol: "add" }), [4, 10]);
  const cpp = "class Q {\npublic:\n  void push(int v);\n};\n\nvoid Q::push(int v) {\n  items.push(v);\n}\n";
  assert.deepEqual(lines(cpp, { symbol: "Q::push" }), [6, 8]);
  assert.deepEqual(lines(cpp, { symbol: "Q" }), [1, 4]);
});

test("keeps unindented strings inside their block", () => {
  const page = "function page() {\n  return `\n<main>\n</main>\n`;\n}\n\nconst x = 1;\n";
  assert.deepEqual(lines(page, { symbol: "page" }), [1, 6]);
  const py = 'def usage():\n    print("""\nUsage:\n""")\n    return 1\n\nx = 1\n';
  assert.deepEqual(lines(py, { symbol: "usage" }), [1, 5]);
  assert.deepEqual(lines("function f() {\n  // a stray ` mark\n}\n\nconst x = 1;\n", { symbol: "f" }), [1, 3]);
});

test("locates quoted text, whatever its indentation", () => {
  assert.deepEqual(locate(TS, { text: "post(req)", symbol: "charge" }).range, {
    startLine: 5, startChar: 20, endLine: 5, endChar: 29,
  });
  assert.deepEqual(lines(TS, { text: "if (!req) {\nthrow new Error(\"empty\");\n}" }), [14, 16]);
  assert.deepEqual(lines(TS.replaceAll("\n", "\r\n"), { text: "if (!req) {\n  throw new Error(\"empty\");\n}" }), [14, 16]);
  assert.deepEqual(lines(TS, { text: "if (!req)", to: "return post(req);" }), [14, 17]);
});

test("reports ambiguous places instead of guessing", () => {
  assert.match(String(lines(TS, { text: "post(req)" })), /2 times \(lines 6, 17\)/);
  assert.deepEqual(lines(TS, { text: "post(req)", occurrence: 2 }), [17, 17]);
  assert.match(String(lines(TS, { text: "post(req)", occurrence: 3 })), /there are 2/);
});

test("finds where removed code used to be", () => {
  assert.equal(carryLine("a\nb\nold\nc\nd", "a\nb\nc\nd", 2), 2);
  assert.equal(carryLine("a\nb\nold", "new\na\nb", 2), 2);
  assert.equal(carryLine("a\n}\nold\n}\nb", "a\n}\n}\nb", 2), 3);
  assert.equal(carryLine("gone", "", 0), 0);
});

const step = <T extends object>(extra = {} as T) => ({ id: "s1", title: "T", body: "B", ...extra });
const tour = (steps: object[], extra: object = {}) =>
  JSON.stringify({ version: 1, title: "Tour", chapters: [{ title: "C", steps }], ...extra });

test("rejects unsafe paths and revisions", () => {
  for (const file of ["../secret", "/etc/passwd", "a/../../b", "C:/x", "a\\b"])
    assert.match(parseTour(tour([step({ focus: [{ file }] })])).errors?.join() ?? "", /inside the project/, file);
  assert.match(parseTour(tour([step()], { versions: { before: "--output=x" } })).errors!.join(), /git revision/);
});

test("rejects contradictory steps", () => {
  assert.match(parseTour(tour([step(), step()])).errors!.join(), /used twice/);
  assert.match(parseTour(tour([step({ focus: [{ file: "a", side: "before" }] })])).errors!.join(), /versions\.before/);
  const diff = step({ layout: { type: "diff", file: "a" }, focus: [{ file: "b" }] });
  assert.match(parseTour(tour([diff], { versions: { before: "abc" } })).errors!.join(), /not in the diff/);
});

test("only authoring is strict about unknown fields", () => {
  const source = tour([step({ audio: {} })]);
  assert.ok(parseTour(source).tour);
  assert.match(parseTour(source, { strict: true }).errors!.join(), /audio/);
});

test("does not mistake changed content for diff syntax", () => {
  const files = parseDiff(
    "diff --git a/x y.sql b/x y.sql\n--- a/x y.sql\t\n+++ b/x y.sql\t\n@@ -1,2 +1 @@\n--- old\n-diff --git a/q b/q\n+@@ -9 +9 @@\n",
  );
  assert.deepEqual(files, [
    { file: "x y.sql", beforeFile: "x y.sql", hunks: [{ oldStart: 1, oldCount: 2, newStart: 1, newCount: 1 }] },
  ]);
});

const map = {
  type: "map",
  title: "M",
  nodes: [
    { id: "a", label: "A <b>" },
    { id: "b", label: "Added", change: "added" },
    { id: "c", label: "Removed", change: "removed" },
  ],
  edges: [
    { from: "a", to: "b", label: "new way", change: "added" },
    { from: "a", to: "c", label: "old way", change: "removed" },
    { from: "a", to: "a", label: "again" },
  ],
};
const withVisual = (visual: object, show: object, extra: object = {}) =>
  tour([step({ visual: { id: "v", ...show } })], { visuals: { v: visual }, ...extra });

test("rejects visuals that refer to nothing", () => {
  const errors = (source: string) => parseTour(source).errors?.join("\n") ?? "";
  assert.match(errors(withVisual({ ...map, edges: [{ from: "a", to: "x" }] }, {})), /visuals\.v\.edges\.0\.to: there is no "x"/);
  assert.match(errors(withVisual({ ...map, nodes: [...map.nodes, { id: "a", label: "Z" }] }, {})), /"a" is used twice/);
  assert.match(errors(withVisual(map, { view: "before", highlight: ["b"] })), /"b" is not in the before view/);
  assert.match(errors(tour([step({ visual: { id: "nope" } })])), /there is no visual "nope"/);
  assert.equal(errors(withVisual(map, { view: "after", highlight: ["b"] })), "");
});

const draw = (visual: object, view: "before" | "after" | "both", highlight: string[] = []) => {
  const parsed = parseTour(withVisual(visual, {}));
  return drawVisual(parsed.tour!.visuals.v!, { view, highlight, link: (code) => `data-file="${code.file}"` });
};

test("draws each view of a graph with parts in the same place", () => {
  const [before, after, both] = [draw(map, "before"), draw(map, "after"), draw(map, "both")];
  assert.ok(before.includes("Removed") && !before.includes("Added") && !before.includes("new way"));
  assert.ok(after.includes("Added") && !after.includes("Removed") && !after.includes("old way"));
  assert.ok(both.includes(">NEW<") && both.includes(">REMOVED<") && !before.includes(">REMOVED<"));
  const place = (svg: string) => [/viewBox="[^"]*"/.exec(svg)![0], /<text[^>]*>A &lt;b&gt;/.exec(svg)![0]];
  assert.deepEqual(place(before), place(after));
  for (const svg of [before, after, both]) assert.ok(!/NaN|Infinity|undefined|<b>/.test(svg));
});

test("draws every kind of sequence event", () => {
  const sequence = {
    type: "sequence",
    title: "S",
    participants: [{ id: "a", label: "A", code: { file: "a.ts" } }, { id: "b", label: "B" }],
    events: [
      { kind: "call", from: "a", to: "b", label: "ask" },
      { kind: "group", label: "Loop", events: [{ kind: "failed", id: "f", from: "b", to: "a", label: "lost" }, { kind: "call", from: "b", to: "b", label: "self" }] },
      { kind: "async", from: "b", to: "a", label: "tell", change: "added" },
      { kind: "return", from: "b", to: "a", label: "done" },
      { kind: "note", over: "b", label: "remember" },
    ],
  };
  const svg = draw(sequence, "both", ["f"]);
  for (const text of ["ask", "Loop", "lost", "self", "tell", "done", "remember", 'data-file="a.ts"', 'class="failed focus"']) assert.ok(svg.includes(text), text);
  assert.ok(!/NaN|Infinity|undefined/.test(svg));
  assert.ok(!draw(sequence, "before").includes("tell"));
});

const lined = (startLine: number, endLine: number) => ({ startLine, endLine });

test("dims everything but the lit lines, more strongly outside the frame", () => {
  assert.deepEqual(dimmed(20, lined(5, 14), [lined(9, 10), lined(5, 6)]), { outside: [lined(0, 4), lined(15, 19)], inside: [lined(7, 8), lined(11, 14)] });
  assert.deepEqual(dimmed(10, lined(0, 9), [lined(0, 9)]), { outside: [], inside: [] });
  assert.deepEqual(dimmed(10, lined(0, 9), [lined(2, 6), lined(3, 4)]).inside, [lined(0, 1), lined(7, 9)]);
});

test("finds the smallest part around a line", () => {
  const parts = [lined(2, 9), lined(4, 5)];
  assert.deepEqual([1, 3, 4, 9, 10].map((line) => partAt(parts, line)), [0, 1, 2, 1, 0]);
});

test("scrolls a frame only when it must", () => {
  const view = lined(100, 139);
  // In sight, or too long to fit but with the lit lines in sight: stand still.
  assert.equal(scrollFor(view, lined(110, 130), lined(120, 121)), undefined);
  assert.equal(scrollFor(view, lined(90, 200), lined(120, 121)), undefined);
  // Partly out of sight: show it from its start.
  assert.equal(scrollFor(view, lined(130, 150), lined(131, 131)), 128);
  assert.equal(scrollFor(view, lined(0, 10), lined(0, 10)), 0);
  // Lit lines too far down a long frame: some context above them, and all of them in sight.
  const top = scrollFor(view, lined(90, 300), lined(200, 209))!;
  assert.ok(top < 200 && top + 40 > 209);
  assert.equal(scrollFor(view, lined(90, 300), lined(200, 290)), 198);
  assert.equal(scrollFor(undefined, lined(50, 60), lined(50, 60)), 48);
});

test("rejects frames that contradict their step", () => {
  const errors = (extra: object, more: object = {}) => parseTour(tour([step(extra)], more)).errors?.join("\n") ?? "";
  const frame = { file: "a", symbol: "f" };
  const places = (count: number, extra: object = {}) => Array.from({ length: count }, () => ({ file: "a", text: "x", ...extra }));
  assert.equal(errors({ frame, focus: places(20, { note: "n" }) }), "");
  assert.match(errors({ focus: places(7) }), /more than 6 places/);
  assert.match(errors({ frame, focus: places(21) }), /20/);
  assert.match(errors({ frame: { file: "a" } }), /needs symbol or text/);
  assert.match(errors({ frame, focus: [{ file: "a" }] }), /needs symbol or text in a frame/);
  assert.match(errors({ frame, focus: [{ file: "b", text: "x" }] }), /not in the frame/);
  assert.match(errors({ frame, focus: [...places(1), ...places(1, { note: "n" })] }), /every place a note, or none/);
  assert.match(errors({ frame: { ...frame, side: "before" } }), /versions\.before/);
  assert.match(errors({ frame, layout: { type: "diff", file: "a" } }, { versions: { before: "abc" } }), /cannot be shown in a diff/);
});

// A repository whose project sits in a subfolder, to prove paths are relative to the project.
const repo = mkdtempSync(join(tmpdir(), "cexplainer-"));
after(() => rmSync(repo, { recursive: true, force: true }));
const root = join(repo, "app");
const put = (file: string, text: string) => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
};
const git = (...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], {
    cwd: repo, encoding: "utf8",
  }).trim();

put("pay.ts", "function charge() {\n  return post();\n}\n\nfunction log() {\n  print();\n}\n");
put("old.ts", "export const a = 1;\nexport const b = 2;\nexport const c = 3;\n");
put("gone.ts", "bye();\n");
git("init", "-q");
git("add", ".");
git("commit", "-qm", "base");
const base = git("rev-parse", "HEAD");
put("pay.ts", "function charge() {\n  return retry(post);\n}\n\nfunction log() {\n}\n");
renameSync(join(root, "old.ts"), join(root, "new.ts"));
rmSync(join(root, "gone.ts"));
put("retry.ts", "export function retry() {}\n");
put(".cexplainer/x.tour.json", "{}");
git("add", "-N", "app/new.ts");

test("reads both versions", async () => {
  assert.equal(await readAt(root, base, "gone.ts"), "bye();\n");
  assert.equal(await readAt(root, "worktree", "gone.ts"), undefined);
  assert.equal(await readAt(root, base, "retry.ts"), undefined);
  await assert.rejects(readAt(root, "deadbeef", "pay.ts"), /no commit deadbeef/);
});

test("lists changes, with renames and new files, without our own files", async () => {
  const names = (await changedFiles(root, base, "worktree")).map((f) => f.file).sort();
  assert.deepEqual(names, ["gone.ts", "new.ts", "pay.ts", "retry.ts"]);
});

test("reports every change the tour leaves out", async () => {
  const versions = { before: base };
  const one = await validateTour(root, tour([step({ focus: [{ file: "pay.ts", symbol: "charge" }] })], { versions }));
  assert.deepEqual(
    one.errors.map((e) => e.split(". ")[0]).sort(),
    [
      "Not explained: gone.ts line 1 of the old version (removed)",
      "Not explained: new.ts (renamed, binary or mode change)",
      "Not explained: pay.ts line 6 of the old version (removed)",
      "Not explained: retry.ts (new file)",
    ],
  );
  const all = await validateTour(
    root,
    tour(
      [
        step({ layout: { type: "diff", file: "pay.ts" }, focus: [{ file: "pay.ts", symbol: "charge" }, { file: "pay.ts", side: "before", text: "print();" }] }),
        step({ id: "s2", focus: [{ file: "retry.ts", symbol: "retry" }, { file: "gone.ts", side: "before", text: "bye" }] }),
      ],
      { versions, minor: [{ file: "new.ts", reason: "Renamed only" }] },
    ),
  );
  assert.deepEqual([all.errors, all.warnings], [[], []]);
});

test("reports places that do not exist", async () => {
  const report = await validateTour(root, tour([step({ focus: [{ file: "pay.ts", text: "nothing" }, { file: "no.ts" }] })]));
  assert.equal(report.errors.length, 2);
  assert.match(report.errors[0]!, /Could not find "nothing" in pay\.ts/);
  assert.match(report.errors[1]!, /no\.ts does not exist after/);
});

test("checks the code that visuals link to", async () => {
  const linked = (code: object, change?: string) => ({ ...map, nodes: [{ id: "a", label: "A", code, change }], edges: [] });
  const check = async (visual: object, extra: object = {}) =>
    (await validateTour(root, withVisual(visual, {}, extra))).errors.filter((e) => !e.startsWith("Not explained"));
  assert.deepEqual(await check(linked({ file: "retry.ts", symbol: "retry" })), []);
  assert.match((await check(linked({ file: "retry.ts", symbol: "no" })))[0]!, /visuals\.v\.a: Could not find declaration of no/);
  // A removed part is looked up in the old version.
  assert.deepEqual(await check(linked({ file: "gone.ts" }, "removed"), { versions: { before: base } }), []);
  assert.match((await check(linked({ file: "gone.ts" }, "removed")))[0]!, /versions\.before is needed/);
  const unused = await validateTour(root, tour([step()], { visuals: { v: map } }));
  assert.deepEqual(unused.errors, ["visuals.v: no step shows it"]);
});

test("lets a tour set aside part of a file, but nothing that did not change", async () => {
  const minor = (...entries: object[]) => [
    ...["new.ts", "gone.ts", "retry.ts"].map((file) => ({ file, reason: "r" })),
    ...entries.map((e) => ({ file: "pay.ts", reason: "r", ...e })),
  ];
  const check = async (...entries: object[]) =>
    (await validateTour(root, tour([step()], { versions: { before: base }, minor: minor(...entries) }))).errors.map((e) => e.split(". ")[0]);
  assert.deepEqual(await check({ symbol: "charge" }, { side: "before", text: "print();" }), []);
  assert.deepEqual(await check({ symbol: "charge" }), ["Not explained: pay.ts line 6 of the old version (removed)"]);
  assert.deepEqual(await check({}, { text: "nope" }), ['minor: Could not find "nope" in pay.ts (after)']);
  assert.deepEqual(await check({}, { text: "function charge" }), ["minor: nothing changed at pay.ts line 1 (after)"]);
});

test("notices when the code behind a checked tour moves on", async () => {
  put("a.ts", "function one() {\n  return 1;\n}\n\nfunction two() {\n  return 2;\n}\n");
  const focus = (symbol: string) => [{ file: "a.ts", symbol }];
  const source = tour([step({ focus: focus("one") }), step({ id: "s2", focus: focus("two") }), step({ id: "s3", focus: [{ file: "a.ts", text: "return 2" }] })]);
  const { tour: checked, stamps, errors } = await validateTour(root, source);
  assert.deepEqual(errors, []);
  const stamped = withStamps(source, checked!, stamps);
  const stale = async (text = stamped) => {
    const { missing, changed, problem } = await checkStaleness(root, parseTour(text).tour!);
    return { missing, changed, problem };
  };
  const fine = { missing: [], changed: [], problem: undefined };
  assert.deepEqual(await stale(), fine);

  // Moved and re-indented code says the same.
  put("a.ts", "// new\n  function one() {\n    return 1;\n  }\n\nfunction two() {\n  return 2;\n}\n");
  assert.deepEqual(await stale(), fine);

  put("a.ts", "function one() {\n  return 1;\n}\n\nfunction two() {\n  if (x) return 2;\n}\n");
  assert.deepEqual(await stale(), { ...fine, changed: ["s2", "s3"] });
  assert.match((await validateTour(root, stamped)).warnings.join(), /s2: the code it shows has changed/);
  // A tour that was never checked, or a step that now points elsewhere, has nothing to compare with.
  assert.deepEqual(await stale(source), fine);
  assert.deepEqual((await stale(stamped.replace('"symbol":"two"', '"symbol":"one"'))).changed, ["s3"]);

  put("a.ts", "function one() {\n  return 1;\n}\n");
  assert.deepEqual(await stale(), { ...fine, missing: ["s2", "s3"] });
  rmSync(join(root, "a.ts"));
  assert.deepEqual((await stale()).missing, ["s1", "s2", "s3"]);
});

test("checks the parts of a frame", async () => {
  const code = "function a() {\n  go();\n}\n\nfunction b(\n  x: number,\n) {\n  // why\n  go();\n  if (x) {\n    stop();\n  } else {\n    wait();\n  }\n}\n";
  put("f.ts", code);
  const frame = { file: "f.ts", symbol: "b" };
  const at = (...texts: string[]) => texts.map((text) => ({ file: "f.ts", text, note: "n" }));
  const framed = (focus: object[]) => tour([step({ frame, focus })]);
  const check = async (focus: object[]) => {
    const { errors, warnings } = await validateTour(root, framed(focus));
    return [errors, warnings];
  };
  // go() is in both functions, but only once in the frame.
  assert.deepEqual(await check(at("go();", "stop();", "wait();")), [[], ["s1: no part of the frame explains line 10. Add a part, or widen one"]]);
  assert.deepEqual(await check([...at("go();"), { ...at("if (x) {")[0], to: "wait();" }]), [[], []]);
  assert.match(String((await check(at("function a")))[0]), /Could not find "function a" in the frame in f\.ts/);
  assert.deepEqual(await check([]), [[], []]);
  assert.match((await validateTour(root, tour([step({ frame: { file: "f.ts", symbol: "c" } })]))).errors.join(), /s1: frame: Could not find declaration of c/);

  // A step that explains its frame part by part notices new code between the parts, but not outside.
  const source = framed(at("go();", "stop();"));
  const { tour: checked, stamps } = await validateTour(root, source);
  const stamped = parseTour(withStamps(source, checked!, stamps)).tour!;
  const changed = async () => (await checkStaleness(root, stamped)).changed;
  put("f.ts", code.replace("  go();\n}", "  go(1);\n}"));
  assert.deepEqual(await changed(), []);
  put("f.ts", code.replace("wait()", "pay()"));
  assert.deepEqual(await changed(), ["s1"]);
  rmSync(join(root, "f.ts"));
});

test("does not take a frame for an explanation of what its parts leave out", async () => {
  const minor = ["new.ts", "gone.ts", "retry.ts"].map((file) => ({ file, reason: "r" }));
  const frame = { file: "pay.ts", text: "function charge() {", to: "function log() {" };
  const check = async (focus: object[]) =>
    (await validateTour(root, tour([step({ frame, focus })], { versions: { before: base }, minor }))).errors.filter((e) => /pay\.ts line 2/.test(e)).length;
  assert.equal(await check([]), 0);
  assert.equal(await check([{ file: "pay.ts", text: "function log", note: "n" }]), 1);
  assert.equal(await check([{ file: "pay.ts", text: "return retry(post);", note: "n" }]), 0);
});

/** checkout calls pay, which calls send. */
const FLOW = {
  "checkout.ts": "function checkout() {\n  check();\n  const r = pay(1);\n  log(r);\n}\n",
  "flow.ts": "function pay(x) {\n  if (!x) return 0;\n  return send(x);\n}\n\nfunction send(x) {\n  if (!x) return 0;\n  post(x);\n}\n",
};
const inside = (file: string, symbol: string, text?: string) => ({ frame: { file, symbol }, focus: text ? [{ file, text }] : [] });
const call = step({ id: "call", ...inside("checkout.ts", "checkout", "const r = pay(1);") });
const enter = step({ id: "enter", via: "call", ...inside("flow.ts", "pay") });
const sendCall = step({ id: "sendCall", ...inside("flow.ts", "pay", "return send(x);") });
const sending = step({ id: "sending", via: "sendCall", ...inside("flow.ts", "send", "post(x);") });
const back = step({ id: "back", ...inside("checkout.ts", "checkout", "log(r);") });
const flowing = (steps: object[]) => JSON.stringify({ version: 1, title: "Tour", chapters: [{ title: "C", flow: true, steps }] });

test("knows the path to a step, however the reader got there", () => {
  const { tour: t } = parseTour(flowing([call, enter, sendCall, sending, back]));
  const path = (id: string) => pathOf(t!, t!.chapters[0]!.steps.find((s) => s.id === id)!).map((c) => [c.label, c.step].join(":"));
  assert.deepEqual(path("call"), ["checkout:"]);
  assert.deepEqual(path("sendCall"), ["checkout:call", "pay:"]);
  assert.deepEqual(path("sending"), ["checkout:call", "pay:sendCall", "send:"]);
  assert.deepEqual(path("back"), ["checkout:"]);
  const named = parseTour(flowing([{ ...call, frame: { ...call.frame, name: "POST /pay" } }])).tour!;
  assert.equal(pathOf(named, named.chapters[0]!.steps[0]!)[0]!.label, "POST /pay");
});

test("finds where a flow jumps", async () => {
  for (const [file, code] of Object.entries(FLOW)) put(file, code);
  const check = async (...steps: object[]) => {
    const { errors, warnings } = await validateTour(root, flowing(steps));
    return [...errors, ...warnings];
  };
  assert.deepEqual(await check(call, enter, sendCall, sending, back), []);
  // Returning may skip levels, and a page of text does not break the thread.
  assert.deepEqual(await check(call, enter, sendCall, sending, step({ id: "text" }), back), []);
  const { via: _, ...jump } = enter as typeof enter & { via: string };
  assert.match((await check(call, jump)).join(), /enter: jumps from checkout to pay\. Light the call/);
  assert.match((await check(call, enter, sendCall, back, sending)).join(), /sending: enters from sendCall, but the step before, back, is somewhere else/);
  assert.match((await check(call, step({ id: "x", focus: [{ file: "flow.ts", symbol: "pay" }] }))).join(), /x: in a flow, a step with code needs a frame/);
  // Hidden when the reader asks for the essentials.
  assert.match((await check(back, { ...call, optional: true }, enter)).join(), /via names call, which is optional/);
  assert.deepEqual(await check(call, enter, { ...sendCall, optional: true }, { ...sending, optional: true }, back), []);
  assert.match((await check({ ...call, focus: [{ file: "checkout.ts", text: "check();" }] }, enter)).join(), /does not mention pay/);
  // Only chapters that say so are flows.
  assert.deepEqual((await validateTour(root, tour([call, jump]))).errors, []);
});

test("rejects via and links that lead nowhere", () => {
  const errors = (...steps: object[]) => parseTour(tour(steps)).errors?.join("\n") ?? "";
  assert.equal(errors(call, enter), "");
  assert.match(errors(enter, call), /"call" is not an earlier step/);
  assert.match(errors({ ...enter, via: "enter" }), /not an earlier step/);
  assert.match(errors({ ...call, focus: [] }, enter), /must have a frame, and the call in its focus/);
  assert.match(errors(call, step({ via: "call" })), /needs a frame to lead into/);
  const linked = (link: object, extra: object = {}) => errors(call, step({ links: [{ label: "L", ...link }], ...extra }));
  assert.equal(linked({ step: "call" }), "");
  assert.match(linked({}), /either step or code/);
  assert.match(linked({ step: "s1" }), /no other step/);
  assert.match(linked({ step: "nope" }), /no other step/);
  assert.match(linked({ code: { file: "a", text: "x", side: "before" } }), /versions\.before/);
  assert.match(linked({ step: "call" }, { focus: [{ file: "a", text: "x" }] }), /need a frame/);
});

test("checks the code behind links, first inside the frame", async () => {
  for (const [file, code] of Object.entries(FLOW)) put(file, code);
  const source = (code: object, note?: string) => tour([{ ...sendCall, links: [{ label: "L", note, code }] }]);
  const check = async (code: object) => (await validateTour(root, source(code))).errors.join();
  // Twice in the file, once in the frame.
  assert.equal(await check({ file: "flow.ts", text: "if (!x) return 0;" }), "");
  assert.equal(await check({ file: "flow.ts", text: "post(x);" }), "");
  assert.match(await check({ file: "flow.ts", text: "nope" }), /sendCall: link 1: Could not find "nope"/);

  const explained = source({ file: "flow.ts", text: "post(x);" }, "Sends it");
  const { tour: checked, stamps } = await validateTour(root, explained);
  put("flow.ts", FLOW["flow.ts"].replace("post(x)", "x && post(x)"));
  assert.deepEqual((await checkStaleness(root, parseTour(withStamps(explained, checked!, stamps)).tour!)).changed, ["sendCall"]);
  for (const file of Object.keys(FLOW)) rmSync(join(root, file));
});

test("names files with changes newer than the tour", async () => {
  const minor = ["new.ts", "gone.ts", "retry.ts", "pay.ts"].map((file) => ({ file, reason: "r" }));
  const check = (versions: object) => checkStaleness(root, parseTour(tour([step()], { versions, minor })).tour!);
  assert.deepEqual((await check({ before: base })).unexplained, []);
  put("later.ts", "x\n");
  assert.deepEqual((await check({ before: base })).unexplained, ["later.ts"]);
  rmSync(join(root, "later.ts"));
  assert.match((await check({ before: "deadbeef" })).problem!, /no commit deadbeef/);
});

test("adds stamps without touching the rest of the file", () => {
  const source = '{\n  "version": 1, "title": "T",\n  "chapters": [{ "title": "C", "steps": [{ "id": "s1", "title": "T", "body": "}" }] }]\n}\n';
  const add = (text: string, stamps: Record<string, string>) => withStamps(text, parseTour(text, { strict: true }).tour!, stamps);
  const one = add(source, { s1: "a.b" });
  assert.ok(one.startsWith(source.slice(0, -3) + ',\n  "checked": {\n    "at": '));
  assert.equal(add(one, { s1: "a.b" }), one);
  const two = add(one, { s1: "a.c" });
  assert.deepEqual([two.match(/"checked"/g)!.length, JSON.parse(two).checked.steps], [1, { s1: "a.c" }]);
  assert.equal(add(one, {}), source);
  // Moved to the front by an author: still valid, though reformatted.
  const { checked, ...rest } = JSON.parse(one);
  assert.deepEqual(JSON.parse(add(JSON.stringify({ checked, ...rest }), { s1: "z.z" })).checked.steps, { s1: "z.z" });
});
