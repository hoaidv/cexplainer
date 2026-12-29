# User guide

![A tour step: code, its explanation, and a sequence diagram beside it](images/tour-step.png)

## Install

You need VS Code 1.90 or later, Git, Node.js 20 or later, and Claude Code or Codex.

1. Download [cexplainer-0.3.0.vsix](https://github.com/hoaidv/cexplainer/raw/main/releases/cexplainer-0.3.0.vsix).
2. In VS Code, open the Command Palette, run **Extensions: Install from VSIX…** and choose the file.

## Set up a project

The agent learns to write tours from a skill inside your project.

1. Open the project in VS Code and trust it. The plugin runs Git, so it stays off in untrusted folders.
2. Run **cexplainer: Install Agent Instructions in This Project…**, tick your agents and confirm.
3. Start a new agent session in that project.

| Agent | The skill goes to |
|---|---|
| Claude Code | `.claude/skills/explain-changes/` |
| Codex | `.agents/skills/explain-changes/` |

Commit that folder if teammates or cloud sessions should have it too. After you update the plugin, run the command again and choose **Replace**.

## Ask for a tour

Say what you want in your own words, or type `/explain-changes` in Claude Code.

- *"Explain these changes as a tour."*
- *"I need to approve this branch. What should worry me?"*
- *"Show me the business flow of a refund."*
- *"Walk one request through all the layers."*
- *"Why did this fail, and what fixes it?"*
- *"Explain the architecture of this service with C4."*

The agent studies the code, then tells you what it sees, suggests what is worth explaining and asks up to three questions. Pick what matters to you, or say **go** to accept its suggestions. A good answer is short: *"2 and 4. I have to approve it. I know the code roughly. Start with the business flow."*

### Tell it what you always care about

Write your standing concerns in `.cexplainer/reader.md`. The agent reads it before it asks. For example:

```markdown
- I review code that agents wrote. Show me first what goes beyond my request.
- Start with the business flow, then why it failed and what we fix, then the risks.
- I know the backend well. Skip the basics there.
```

## Play a tour

When a tour is written, VS Code offers to start it. You can also run **cexplainer: Start Tour…** at any time.

| To | Do this |
|---|---|
| Go to the next step | `Ctrl+Alt+.`, or the arrow on the explanation, or **Next** in the Book |
| Go back | `Ctrl+Alt+,`, or the arrow, or **Previous** |
| Jump to any step | Select it in the **Book**, in the side bar |
| Skip the background | **Just the essentials** in the Book |
| Come back after looking around | **cexplainer: Show Current Step Again** |
| Finish | **cexplainer: End Tour**. This closes the tabs the tour opened and leaves yours |

**Old code** opens read-only, with **BEFORE** in its tab name.

**Visuals** open beside the code. Marks show what is **new**, **removed** or **changed**. Select a part that links to code to open it. In a visual of the old system, that opens the old code. Use **−**, **Fit** and **+** to change the size.

![A business flow beside the code that implements it](images/tour-flow.png)

**Changed, not explained**, at the end of the Book, lists what the tour leaves out and why.

If something is still unclear, ask your agent about that step. It can improve the tour, and the tour updates while you read.

## Keep or share tours

Tours are files in `.cexplainer/`. Commit them to share them, or add the folder to `.gitignore`. A tour of a change needs the commit it started from, so it plays only where that commit exists.

## When something is wrong

| You see | Do this |
|---|---|
| "This step no longer matches the code" | The code changed after the tour was written. Ask the agent to update the tour |
| "This tour cannot be played" | The file is not valid. Ask the agent to run the validator and fix it |
| The agent does not know the skill | Start a new session in the folder that contains `.claude` or `.agents`. For a cloud session, commit and push that folder first |
| "Git has no commit …" | Fetch the branch that the tour is about |
| No plugin commands | Trust the folder, and check that the plugin is enabled |

## Limits

- Explanations open between lines, because VS Code does not let plugins float a box over code.
- "Go to Definition" does not work in **BEFORE** files.
- In a diff, explanations of old code appear beside the matching new code.
- To keep the Comments panel from opening at each step, the plugin changes the default of `comments.openView` to `never`. Set it yourself if another extension needs it.
- Tours cannot open separate windows.

## Privacy

The plugin runs on your computer and sends nothing anywhere. Your coding agent reads your code and talks to its LLM as it always does.
