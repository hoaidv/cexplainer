# cexplainer

Guided tours of code and changes, inside your editor. Your coding agent writes the tour. The plugin plays it: it opens files, arranges panes, highlights code and shows each explanation beside the code it is about, like a colleague walking you through.

This version is for VS Code. Tours are recorded files that you play with **Previous**, **Next** and the **Book**, a list of every step where you can pick any of them.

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

To see one right away, open this repository in VS Code and run **cexplainer: Start Tour…**. It plays a tour of how visuals were added to cexplainer.

For your own project, open it and:

1. Run **cexplainer: Install Agent Instructions in This Project…** from the Command Palette and choose Claude Code, Codex or both.
2. Ask your agent: *"Explain these changes as a tour."*
3. The agent studies the change, suggests what is worth explaining and asks what you care about. Answer, or say "go" to accept its suggestions.
4. When the tour is ready, choose **Start Tour** in the notification.

You can also ask for something specific: *"Show me the business flow"*, *"Walk one request through all layers"*, *"Why did it fail and what fixes it?"* If you always care about the same things, write them in `.cexplainer/reader.md`. The agent reads it before it asks.

| Action | Shortcut |
|---|---|
| Next step | `Ctrl+Alt+.` |
| Previous step | `Ctrl+Alt+,` |

The old version of a file opens read-only from Git, with **BEFORE** in its tab name. Ending a tour closes the tabs it opened and leaves yours alone.

## Visuals

Most steps are just code and words. When a change needs more, the agent can add a visual beside the code or on a page of its own:

| Visual | Shows |
|---|---|
| Map | Parts of the system and how they connect |
| Sequence | Who calls whom, in order, with loops and failures |
| Flow | Steps and decisions |
| States | A lifecycle |
| Data | Tables or types and their fields |

One visual can cover both versions of the system. The tour shows it as it was before, then with everything new, removed or changed marked, and parts keep their place. Select a part to open its code. In the before view, that opens the old code.

## How it works

| Folder | Holds |
|---|---|
| `packages/core` | The tour format, the code that finds places in files, Git access, the validator and the drawing of visuals. No editor code |
| `packages/vscode` | The VS Code plugin |
| `skills/explain-changes` | The agent's instructions, with [the aspects and structures](skills/explain-changes/aspects.md) it can choose from and [the format](skills/explain-changes/format.md) |

Tours live in `.cexplainer/*.tour.json` and can be committed or ignored, as you prefer. They name code by quoting it, not by line number, and the validator checks that every place exists and that no change is left out unmentioned. If code changes after a tour was written, the affected step says so instead of pointing at the wrong place.

The plugin never sends code anywhere. Only your agent talks to an LLM.

## Limits

- VS Code does not let plugins float a box over code, so explanations open between lines and scroll with them.
- Explanations use VS Code's comment feature. To keep the Comments panel from popping up at each step, the plugin changes the default of `comments.openView` to `never`. Set it yourself if another extension needs it.
- In a diff, explanations of old code appear beside the matching new code, because VS Code hides the old side when space is short.
- "Go to Definition" does not work in **BEFORE** files.
- Tours cannot open separate windows.

## Development

```bash
npm run typecheck
```

```bash
npm test
```
