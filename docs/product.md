# Product

## The problem

Coding agents now write much of the code that people must approve, own and maintain. Reading a diff shows which lines changed. It does not show what the system did before, why that was not enough, what the change makes possible, or what could go wrong. A chat summary tells more, but far away from the code.

A colleague would sit down next to you, open the right files, point, explain, and notice when you are lost. cexplainer brings that experience into the editor.

## What it is

cexplainer is an editor plugin and a skill for coding agents.

- The **agent** studies the code or the change, asks what you care about, and writes a **tour**.
- The **plugin** plays the tour: it opens files, arranges panes, highlights code, and shows each explanation and visual beside the code it is about.

The intelligence comes from the agent you already use, such as Claude Code or Codex. cexplainer provides what an agent lacks: a way to show things in your editor, a format to say it in, and a method for explaining well.

## Who it is for

- **Reviewers** who must decide whether to approve a change, often one written by an agent.
- **Developers taking over** code that someone else, or something else, wrote.
- **Newcomers** learning a system, and **seasoned developers** who only need what is new.

## The goal: close the reader's gap

The **gap** is the distance between what a reader believes about the code now and what they need to believe to do their job. A step that closes part of it belongs in a tour. A true step that closes nothing is noise.

The test of a good tour: *could the reader now predict what the code does in a case the tour did not show?*

An agent knows the code but not the reader, and it cannot see the reader frown. That shapes everything below.

## Principles

1. **Ask before explaining.** The agent studies first. Then it suggests views to understand this code and concerns to judge it, and asks what matters. Readers often cannot name what they are missing, so it shows them what there is to ask.
2. **Start from before.** A change makes sense only against what was there. "Before" can be a whole design across many files, not just the old lines.
3. **Tell a story, not a file list.** Steps follow ideas, in the order questions come up.
4. **Explain beside the code.** Every claim points at the code it is about, so the reader can check it.
5. **As visual as needed, and no more.** Most steps are code and a few words. A small rename needs no diagram. A five-line locking change may need one.
6. **Be a witness, not a salesperson.** Show risks and weak spots plainly. Tell what is known from what is guessed. Say what was not tested.
7. **Never point at the wrong place.** If the code has changed since a tour was written, the step says so.
8. **Leave nothing out silently.** Changes that a tour does not explain are listed with the reason.
9. **Own the format, not the editor.** Tours describe what to show, and each editor's plugin does it as well as it can.

## What it does today

Version 0.6.0, for VS Code.

| Area | Included |
|---|---|
| **Playing** | Previous, Next, and the Book, where you pick any step. "Just the essentials" hides background steps |
| **Several tours** | A list with your progress. Each tour continues where you stopped |
| **Showing code** | Files, up to 3 panes in columns or rows, diffs, old versions from Git, highlighted lines, blocks, symbols or text |
| **Going deep** | A whole method stands still while each part lights up, with its explanation beside it |
| **Following a flow** | Each call is shown before it is entered. A path leads back to every caller, and links lead to each outcome |
| **Visuals** | Maps, sequences, flows, states and data. One visual can show the system before and after. Parts link to their code |
| **Explaining** | A skill that suggests 8 views and 11 concerns, has 10 structures, and asks before writing |
| **Checking** | A validator that finds places that do not exist, changes that are not mentioned, and flows that jump. Tours are marked when the code has moved on |
| **Agents** | Claude Code and Codex |

See the [user guide](guide.md) for how to use it and the [architecture](architecture.md) for how it is built.

## What it is not

- **Not a code reviewer.** The agent may find problems while it explains, but a tour is not a promise that there are no others.
- **Not a documentation generator.** A tour is for a reader with a purpose at a moment in time.
- **Not a chat with your agent.** The plugin does not send your reactions or questions to the agent. To go deeper or change a tour, tell the agent in its own session.
- **Not an LLM client.** The plugin does not call an LLM and does not send your code anywhere.

## Where it could go next

These are ideas in rough order, not promises.

1. **Live tours.** The agent drives the editor directly, using the same steps as a recorded tour. A good live tour can be saved.
2. **More editors.** JetBrains first, since it allows richer pop-overs. The format, the validator and the drawing do not depend on VS Code.
3. **Richer explanations.** More visuals, once real tours show where the current ones fall short.

## Open questions

- How do we measure whether a tour closed the gap, beyond the reader's impression?
- Should tours be kept with the code, as a record of why it changed, or thrown away after reading?
