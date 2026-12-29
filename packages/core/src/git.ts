import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { TOUR_DIR, type Side, type Tour } from "./format.js";

const run = promisify(execFile);

/** One changed stretch. Lines count from 1. A count of 0 means "between start and start + 1". */
export interface Hunk {
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
}
export interface ChangedFile {
  file: string;
  /** Differs from file after a rename. */
  beforeFile: string;
  /** Empty for binary files, plain renames and mode changes. */
  hunks: Hunk[];
}

async function git(root: string, args: string[]): Promise<string> {
  const { stdout } = await run("git", args, { cwd: root, maxBuffer: 256 * 1024 * 1024, windowsHide: true });
  return stdout;
}

export async function requireCommit(root: string, ref: string): Promise<void> {
  await git(root, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]).catch(() => {
    throw new Error(`Git has no commit ${ref} here`);
  });
}

/** The file's text at a revision, or undefined if it did not exist there. */
export async function readAt(root: string, ref: string, file: string): Promise<string | undefined> {
  if (ref === "worktree") {
    try {
      return await readFile(join(root, file), "utf8");
    } catch (e) {
      const { code } = e as NodeJS.ErrnoException;
      if (code === "ENOENT" || code === "ENOTDIR") return undefined;
      throw e;
    }
  }
  // "./" makes git read the path from root even when the repository starts higher up.
  const object = `${ref}:./${file}`;
  try {
    await git(root, ["cat-file", "-e", object]);
  } catch {
    await requireCommit(root, ref);
    return undefined;
  }
  return git(root, ["cat-file", "blob", object]);
}

export function readSide(root: string, tour: Tour, side: Side, file: string): Promise<string | undefined> {
  return readAt(root, side === "before" ? tour.versions.before! : tour.versions.after, file);
}

/** Our own files, which no tour should have to explain. */
const OWN_FILES = [TOUR_DIR, ".claude/skills/explain-changes", ".agents/skills/explain-changes"];

export async function changedFiles(root: string, before: string, after: string): Promise<ChangedFile[]> {
  const paths = ["--", ".", ...OWN_FILES.map((p) => `:(exclude)${p}`)];
  const diff = await git(root, [
    "-c", "core.quotePath=false",
    "diff", "--no-ext-diff", "--no-textconv", "--no-color", "--src-prefix=a/", "--dst-prefix=b/",
    "-U0", "-M", "--relative", before, ...(after === "worktree" ? [] : [after]), ...paths,
  ]);
  const files = parseDiff(diff);
  if (after === "worktree") {
    const untracked = await git(root, ["ls-files", "--others", "--exclude-standard", "-z", ...paths]);
    for (const file of untracked.split("\0").filter(Boolean))
      files.push({ file, beforeFile: file, hunks: [{ oldStart: 0, oldCount: 0, newStart: 1, newCount: Infinity }] });
  }
  return files;
}

export function parseDiff(diff: string): ChangedFile[] {
  const files: ChangedFile[] = [];
  let current: ChangedFile | undefined;
  const lines = diff.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    let m: RegExpExecArray | null;
    if (line.startsWith("diff --git ")) {
      // Only trusted when both names are equal; the lines below correct it otherwise.
      const names = line.slice("diff --git ".length);
      const name = names.slice(2, (names.length - 1) / 2);
      files.push((current = { file: name, beforeFile: name, hunks: [] }));
    } else if (!current) {
      continue;
    } else if ((m = /^rename from (.*)$/.exec(line))) {
      current.beforeFile = m[1]!;
    } else if ((m = /^rename to (.*)$/.exec(line))) {
      current.file = m[1]!;
    } else if ((m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line))) {
      const hunk = { oldStart: +m[1]!, oldCount: +(m[2] ?? 1), newStart: +m[3]!, newCount: +(m[4] ?? 1) };
      current.hunks.push(hunk);
      // Skip the content, which could itself look like diff syntax.
      let left = hunk.oldCount + hunk.newCount;
      while (left > 0) if (!lines[++i]!.startsWith("\\")) left--;
    }
  }
  return files;
}
