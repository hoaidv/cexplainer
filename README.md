<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo/logo-dark.png">
    <img src="docs/logo/logo-light.png" alt="cexplainer" width="354">
  </picture>
</h1>

**Your coding agent finds out what you are missing in the code, then shows you, step by step, in your editor.**

![How it works: ask for a tour, choose what matters to you, then play the tour in the editor](docs/images/how-it-works.gif)

<sub>A real run with Claude Code on a small demo project. The conversation is shortened and the waiting is cut.</sub>

## Why

Coding agents write more and more of the code that you must approve, own and maintain. A diff shows which lines changed. It does not show what happened before, why that was not enough, or what could now go wrong. A summary in the chat tells you more, but far away from the code.

What you need is not everything about the code, but what *you* are missing: the gap between what you believe about it and what you must know to do your job. That is what cexplainer closes, like a colleague sitting next to you.

Your agent asks what matters to you, then writes a **tour**. It opens the right files, points at the lines, and shows its words and diagrams beside the code they are about. So you can check each claim on the spot.

## It asks before it explains

You often cannot name what you are missing. So the agent studies the code first, tells you what it sees, and suggests two kinds of things: **views** to understand how it works, and **concerns** to judge what could go wrong. You pick.

![The agent explains what it sees in a license feature, warns about a bug, and suggests two views and three concerns. The reader picks three](docs/images/ask.png)

Views go from wide to deep: architecture, integration, business flow, the **overview flow** through the code, and the **principle flow**, which shows the idea that makes it work and where each essential step lives.

## It shows, beside the code

In the payment example from above, a new retry makes payments more reliable. It also makes it possible to pay twice, which the diff alone does not tell you.

![A tour step: the request that is sent twice, its explanation, and a sequence diagram of the double payment](docs/images/tour-step.png)

| | |
|---|---|
| **Starts from before.** Old code opens beside a picture of what happened then.<br><br>![Old code with a sequence diagram of the system before the change](docs/images/step-before.png) | **Then the change.** Diffs, single lines, whole functions, or several files at once.<br><br>![A diff with the explanation under the changed lines](docs/images/step-diff.png) |
| **Maps of the parts.** Select a part to open its code.<br><br>![A map of the checkout parts beside the code](docs/images/step-map.png) | **Flows for decisions.** Also sequences, states and data, only where words are not enough.<br><br>![A flow that helps the reader decide whether to approve](docs/images/step-flow.png) |

**It stays honest.** Every place a tour points at is checked against your code, and changes it leaves out are listed with the reason. When the code changes later, the tour marks the steps that may be wrong:

![A step marked "Code changed" and another marked "Code gone"](docs/images/step-stale.png)

**It stays private.** The plugin sends nothing anywhere. Only your own agent talks to an LLM.

## Install

![How to install: download the plugin, install it in VS Code, teach your agent, and ask for a tour](docs/images/how-to-install.gif)

You need VS Code 1.90 or later, Git, Node.js 20 or later, and Claude Code or Codex.

1. **Download** [cexplainer-0.6.0.vsix](https://github.com/hoaidv/cexplainer/releases/download/v0.6.0/cexplainer-0.6.0.vsix).
2. **Install the plugin.** In VS Code, open the Command Palette, run **Extensions: Install from VSIX…** and choose the file.
3. **Teach your agent.** Open your project, run **cexplainer: Install Agent Instructions in This Project…** and tick the agents you use.
4. **Ask.** Start a new agent session in that project and say *"Explain these changes as a tour."*

When the tour is written, choose **Start Tour** in VS Code. Move with `Ctrl+Alt+.` and `Ctrl+Alt+,`.

## What to ask for

| You want to | Ask |
|---|---|
| Approve a change | *"I need to approve this branch. What should worry me?"* |
| Follow the calls through the code | *"Go through the payment flow, high-level, from the entry point to the answer."* |
| Understand one method fully | *"Go deep into `charge`, part by part."* |
| Understand the idea behind it | *"Show me the principle flow of the license: how does the device get the key?"* |
| See what happens to a customer | *"Show me the business flow of a refund."* |
| See the parts | *"Explain the architecture of this service with C4."* |
| Understand a bug | *"Why did this fail, and what fixes it?"* |

Say also why you want to know, and how well you know the code. [How to ask](docs/guide.md#how-to-ask) has more, with a question for each concern.

Something missing or unclear? Tell your agent. It changes the tour, and the tour updates while you read.

## Learn more

- [User guide](docs/guide.md): setup, asking for tours, playing them, and fixing problems
- [Product](docs/product.md): the problem, the goal, the principles and what may come next
- [Architecture](docs/architecture.md): the parts, the decisions behind them, and how to develop
- [Market](docs/market.md): how it compares with other products
- [Aspects and structures](skills/explain-changes/aspects.md) and [the tour format](skills/explain-changes/format.md), as agents read them

## License

[MIT](LICENSE)
