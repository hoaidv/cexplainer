# cexplainer

Your coding agent explains code and changes inside your editor, step by step, like a colleague sitting next to you.

![A tour step: code, its explanation, and a sequence diagram beside it](docs/images/tour-step.png)

The agent studies a change, asks what you care about, and writes a **tour**. The plugin plays it: it opens the right files, highlights code, and shows each explanation and visual beside the code it is about.

- **Asks first.** It suggests concerns specific to your change, and you choose.
- **Starts from before.** Old and new code, side by side or in one visual.
- **As visual as needed.** Maps, sequences, flows, states and data, only where words are not enough.
- **Checked against your code.** Every place a tour points at exists, and changes it leaves out are listed.
- **Private.** The plugin sends nothing anywhere. Only your agent talks to an LLM.

Works with VS Code, and with Claude Code or Codex.

## Quick start

1. Download [cexplainer-0.4.0.vsix](https://github.com/hoaidv/cexplainer/raw/main/releases/cexplainer-0.4.0.vsix). In VS Code, run **Extensions: Install from VSIX…** and choose it.
2. Open your project and run **cexplainer: Install Agent Instructions in This Project…**
3. In a new agent session, ask: *"Explain these changes as a tour."* Answer its questions, or say "go".
4. Choose **Start Tour** when VS Code offers it. Move with `Ctrl+Alt+.` and `Ctrl+Alt+,`.

To see a tour right away, clone this repository, open it in VS Code and run **cexplainer: Start Tour…**. It explains how visuals were added to cexplainer.

## Documentation

- [User guide](docs/guide.md): setup, asking for tours, playing them, and fixing problems
- [Product](docs/product.md): the problem, the goal, the principles and what may come next
- [Architecture](docs/architecture.md): the parts, the decisions behind them, and how to develop
- [Aspects and structures](skills/explain-changes/aspects.md) and [the tour format](skills/explain-changes/format.md), as agents read them
