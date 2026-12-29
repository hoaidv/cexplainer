import * as vscode from "vscode";

const AGENTS = [
  { label: "Claude Code", folder: ".claude/skills/explain-changes" },
  { label: "Codex", folder: ".agents/skills/explain-changes" },
];
const FILES = ["SKILL.md", "aspects.md", "format.md", "cexplainer.mjs"];

/** Copies the skill and the validator it runs into the project. */
export async function installInstructions(extension: vscode.Uri): Promise<void> {
  const folders = vscode.workspace.workspaceFolders ?? [];
  if (!folders.length) {
    void vscode.window.showInformationMessage("Open a project first.");
    return;
  }
  const project = folders.length === 1 ? folders[0] : await vscode.window.showWorkspaceFolderPick();
  if (!project) return;
  const agents = await vscode.window.showQuickPick(AGENTS.map((a) => ({ ...a, description: a.folder })), {
    canPickMany: true,
    placeHolder: "Which agents should learn to write tours?",
  });
  if (!agents?.length) return;

  for (const { folder, label } of agents) {
    const target = vscode.Uri.joinPath(project.uri, folder);
    const exists = await vscode.workspace.fs.stat(vscode.Uri.joinPath(target, "SKILL.md")).then(() => true, () => false);
    if (exists) {
      const replace = "Replace";
      const answer = await vscode.window.showWarningMessage(
        `${label} already has these instructions here. Replace them? Your edits to them would be lost.`,
        { modal: true },
        replace,
      );
      if (answer !== replace) continue;
    }
    for (const file of FILES)
      await vscode.workspace.fs.copy(
        vscode.Uri.joinPath(extension, "dist/skill", file),
        vscode.Uri.joinPath(target, file),
        { overwrite: true },
      );
    void vscode.window.showInformationMessage(`${label} is ready. Ask it to "explain these changes as a tour".`);
  }
}
