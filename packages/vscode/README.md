# cexplainer

**Your coding agent finds out what you are missing in the code, then shows you, step by step, in your editor.**

![How it works: ask for a tour, choose what matters to you, then play the tour in the editor](https://raw.githubusercontent.com/hoaidv/cexplainer/main/docs/images/how-it-works.gif)

Coding agents write more and more of the code that you must approve, own and maintain. A diff shows which lines changed. It does not show what happened before, why that was not enough, or what could now go wrong.

## It asks before it explains

You often cannot name what you are missing. So the agent studies the code first, tells you what it sees, and suggests **views** to understand how it works and **concerns** to judge what could go wrong. You pick.

![The agent explains what it sees, warns about a bug, and suggests views and concerns. The reader picks three](https://raw.githubusercontent.com/hoaidv/cexplainer/main/docs/images/ask.png)

## It shows, beside the code

Then it writes a **tour**. Each step opens the right files, highlights the lines, and puts the explanation and any diagram next to them.

![A tour step: the request that is sent twice, its explanation, and a sequence diagram of the double payment](https://raw.githubusercontent.com/hoaidv/cexplainer/main/docs/images/tour-step.png)

- **Starts from before.** Old code opens beside a picture of what happened then.
- **As visual as needed.** Maps, sequences, flows, states and data, only where words are not enough.
- **Stays honest.** Changes that a tour leaves out are listed with the reason. When the code changes later, the tour marks the steps that may be wrong.
- **Stays private.** The plugin sends nothing anywhere. Only your own agent talks to an LLM.

## Start

You need Git, Node.js 20 or later, and Claude Code or Codex.

1. Open your project, run **cexplainer: Install Agent Instructions in This Project…** and tick the agents you use.
2. Start a new agent session in that project and say *"Explain these changes as a tour."*
3. Answer its questions. When the tour is written, choose **Start Tour**.

Move with `Ctrl+Alt+.` and `Ctrl+Alt+,`, or pick any step in the **Book** in the side bar.

## What to ask for

- *"I need to approve this branch. What should worry me?"*
- *"Go through the payment flow, high-level, from the entry point to the answer."*
- *"Go deep into `charge`, part by part."*
- *"Show me the business flow of a refund."*
- *"Why did this fail, and what fixes it?"*
- *"Explain the architecture of this service with C4."*

[How to ask](https://github.com/hoaidv/cexplainer/blob/main/docs/guide.md#how-to-ask) has more examples, for every view and concern.

## Good to know

To keep the Comments panel from opening at each step, the plugin changes the default of `comments.openView` to `never`. Set it yourself if another extension needs it.

[User guide](https://github.com/hoaidv/cexplainer/blob/main/docs/guide.md) · [Source code](https://github.com/hoaidv/cexplainer) · [Report a problem](https://github.com/hoaidv/cexplainer/issues)
