import * as vscode from "vscode";
import { readAt, type Side, type Tour } from "../../core/src/index.js";

const SCHEME = "cexplainer";

/** Serves read-only files from Git, so old and deleted code opens like any other file. */
export class RevisionDocuments implements vscode.TextDocumentContentProvider {
  static register(): vscode.Disposable {
    return vscode.workspace.registerTextDocumentContentProvider(SCHEME, new RevisionDocuments());
  }

  async provideTextDocumentContent(uri: vscode.Uri): Promise<string> {
    const { root, ref, file } = JSON.parse(uri.query) as { root: string; ref: string; file: string };
    return (await readAt(root, ref, file)) ?? "";
  }
}

function revisionUri(root: vscode.Uri, ref: string, file: string, label: string): vscode.Uri {
  const at = file.lastIndexOf("/") + 1;
  // The label goes in the name because that is what the tab shows. The extension stays, for syntax colors.
  return vscode.Uri.from({
    scheme: SCHEME,
    path: `/${file.slice(0, at)}${label} · ${file.slice(at)}`,
    query: JSON.stringify({ root: root.fsPath, ref, file }),
  });
}

export function sideUri(root: vscode.Uri, tour: Tour, side: Side, file: string): vscode.Uri {
  if (side === "before") return revisionUri(root, tour.versions.before!, file, "BEFORE");
  const { after } = tour.versions;
  return after === "worktree" ? vscode.Uri.joinPath(root, file) : revisionUri(root, after, file, "AFTER");
}

/** Like sideUri, but a missing file gives an empty document: one half of a diff may not exist. */
export async function diffUri(root: vscode.Uri, tour: Tour, side: Side, file: string): Promise<vscode.Uri> {
  const uri = sideUri(root, tour, side, file);
  if (uri.scheme === SCHEME || (await exists(uri))) return uri;
  return revisionUri(root, "worktree", file, "DELETED");
}

export async function sideExists(root: vscode.Uri, tour: Tour, side: Side, file: string): Promise<boolean> {
  const ref = side === "before" ? tour.versions.before! : tour.versions.after;
  return (await readAt(root.fsPath, ref, file)) !== undefined;
}

async function exists(uri: vscode.Uri): Promise<boolean> {
  return vscode.workspace.fs.stat(uri).then(
    () => true,
    () => false,
  );
}
