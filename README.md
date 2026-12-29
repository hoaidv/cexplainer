# cexplainer

Guided tours of code and changes, inside your editor. Your coding agent writes the tour. The plugin plays it: it opens files, arranges panes, highlights code and shows each explanation beside the code it is about, like a colleague walking you through.

This is the first, visual-light version, for VS Code. Tours are recorded files that you play with **Previous**, **Next** and the **Book**, a list of every step where you can pick any of them.

## Try it

You need Node.js 20 or later, Git and VS Code 1.90 or later.

```bash
npm install
```

```bash
npm run package
```

```bash
code --install-extension packages/vscode/cexplainer.vsix
```

Then open your project and:

1. Run **cexplainer: Install Agent Instructions in This Project…** from the Command Palette and choose Claude Code, Codex or both.
2. Ask your agent: *"Explain these changes as a tour."*
3. When the tour is ready, choose **Start Tour** in the notification.

| Action | Shortcut |
|---|---|
| Next step | `Ctrl+Alt+.` |
| Previous step | `Ctrl+Alt+,` |

The old version of a file opens read-only from Git, with **BEFORE** in its tab name. Ending a tour closes the tabs it opened and leaves yours alone.

## How it works

| Folder | Holds |
|---|---|
| `packages/core` | The tour format, the code that finds places in files, Git access and the validator. No editor code |
| `packages/vscode` | The VS Code plugin |
| `skills/explain-changes` | The agent's instructions, including [the format](skills/explain-changes/SKILL.md#format) |

Tours live in `.cexplainer/*.tour.json` and can be committed or ignored, as you prefer. They name code by quoting it, not by line number, and the validator checks that every place exists and that no change is left out unmentioned. If code changes after a tour was written, the affected step says so instead of pointing at the wrong place.

The plugin never sends code anywhere. Only your agent talks to an LLM.

## Limits

- VS Code does not let plugins float a box over code, so explanations open between lines and scroll with them.
- Explanations use VS Code's comment feature. To keep the Comments panel from popping up at each step, the plugin changes the default of `comments.openView` to `never`. Set it yourself if another extension needs it.
- In a diff, explanations of old code appear beside the matching new code, because VS Code hides the old side when space is short.
- "Go to Definition" does not work in **BEFORE** files.
- Tours cannot open separate windows, and there are no diagrams yet.

## Development

```bash
npm run typecheck
```

```bash
npm test
```
