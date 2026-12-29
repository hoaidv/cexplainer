import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { carryLine, changedFiles, locate, parseDiff, parseTour, readAt, validateTour } from "../src/index.js";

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

const step = (extra: object = {}) => ({ id: "s1", title: "T", body: "B", ...extra });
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
  const source = tour([step({ visual: {} })]);
  assert.ok(parseTour(source).tour);
  assert.match(parseTour(source, { strict: true }).errors!.join(), /visual/);
});

test("does not mistake changed content for diff syntax", () => {
  const files = parseDiff(
    "diff --git a/x y.sql b/x y.sql\n--- a/x y.sql\t\n+++ b/x y.sql\t\n@@ -1,2 +1 @@\n--- old\n-diff --git a/q b/q\n+@@ -9 +9 @@\n",
  );
  assert.deepEqual(files, [
    { file: "x y.sql", beforeFile: "x y.sql", hunks: [{ oldStart: 1, oldCount: 2, newStart: 1, newCount: 1 }] },
  ]);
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
