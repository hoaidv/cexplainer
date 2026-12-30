# User guide

![A tour step: code, its explanation, and a sequence diagram beside it](images/tour-step.png)

## Install

![How to install the plugin, teach your agent and ask for a tour](images/how-to-install.gif)

You need VS Code 1.90 or later, Git, Node.js 20 or later, and Claude Code or Codex.

1. Download [cexplainer-0.6.0.vsix](https://github.com/hoaidv/cexplainer/releases/download/v0.6.0/cexplainer-0.6.0.vsix).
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

Say what you want in your own words, or type `/explain-changes` in Claude Code. Not sure what to ask? Say *"Explain these changes as a tour."*

The agent studies the code, then tells you what it sees, suggests what is worth explaining and asks up to three questions. Pick what matters to you, or say **go** to accept its suggestions. A good answer is short: *"2 and 4. I have to approve it. I know the code roughly. Start with the business flow."*

### How to ask

A good request says **what** to explain, **why** you want to know, and **how well you know it**:

> *"Explain the refund code as a tour. I'm taking it over next week. I know the backend, but not payments."*

- **Name the method, or where a flow starts and ends.** Otherwise the agent has to guess.
- **Pick one main view and one or two concerns.** A tour of everything is long and answers little.
- **Ask again while you read:** *"Step 4 is unclear. Go deeper there."* The tour updates in place.

### Go flow and Go deep

These two walk through the code itself. A flow follows the calls from method to method. Going deep stays in one method and explains all of it.

| You want to | Ask |
|---|---|
| Follow the calls, main stops only | *"Go through the payment flow, **high-level**, from the entry point to the answer."* |
| Follow the calls, with every decision on the way | *"Go through the payment flow, **detailed**, including what happens when the gateway fails."* |
| Understand one method fully | *"**Go deep** into `PaymentFlow.pay`, part by part."* |
| Do both | *"Go through the payment flow, high-level, then go deep into the method that charges the card."* |

New to the code? Start with a high-level flow. Go deep where you will change something, or where you do not trust it.

### Views: how does it work?

| View | What you see | Ask |
|---|---|---|
| **High-level architecture** | The parts, who owns what, and who depends on whom | *"Explain the architecture of this service with C4."* |
| **Integration** | What crosses the boundary to another system, and who trusts whom | *"What do we exchange with the payment gateway?"* |
| **Business flow** | What happens to a customer or an order, in business words | *"Show me the business flow of a refund."* |
| **Overview flow** | The path through the code, as a Go flow | *"Walk one request through all the layers."* |
| **Principle flow** | The idea that makes it work: each essential step, where it lives, how it is built, and what would break without it | *"Show me the principle flow of the offline sync."* |
| **Low-level architecture** | How one part is built inside | *"How is the retry queue built, and where would I extend it?"* |
| **Go deep** | One whole method, with every part explained beside it | *"Go deep into `charge`."* |
| **Data and states** | What is stored, and which status may follow which | *"Which states can an order be in, and who changes them?"* |

If you choose several, the tour goes from wide to deep.

### Concerns: what could go wrong?

| Concern | Ask |
|---|---|
| **Failure** | *"What happens when the gateway times out?"* |
| **Side effects** | *"Can this charge a customer twice?"* |
| **Old data** | *"What happens to users who signed up before this?"* |
| **Contract** | *"Who else calls this, and will they notice?"* |
| **Concurrency** | *"What if two people save at the same time?"* |
| **Security and privacy** | *"Who can reach this, and with what input?"* |
| **Performance and cost** | *"What happens with 100 times the orders?"* |
| **Operation** | *"How will we see it fail, and how do we undo it?"* |
| **Proof** | *"What do the tests really check, and what is not tested?"* |
| **Choice** | *"Why this way? What was given up?"* |
| **Agent's work** | *"What did the agent do that I did not ask for?"* |

To approve a change, ask *"I need to approve this branch. What should worry me?"* The agent then puts the concerns first. For a bug, ask *"Why did this fail, and what fixes it?"*

The agent offers only what fits your code, each as a question about it, and names the other views it could show.

### Tell it what you always care about

Write your standing concerns in `.cexplainer/reader.md`. The agent reads it before it asks. For example:

```markdown
- I review code that agents wrote. Show me first what goes beyond my request.
- Start with the business flow, then why it failed and what we fix, then the risks.
- I know the backend well. Skip the basics there.
```

## Play a tour

When a tour is written, VS Code offers to start it. You can also pick one in the **Book**, in the side bar, or run **cexplainer: Start Tour…** at any time.

| To | Do this |
|---|---|
| Go to the next step | `Ctrl+Alt+.`, or the arrow on the explanation, or **Next** in the Book |
| Go back | `Ctrl+Alt+,`, or the arrow, or **Previous** |
| Jump to any step | Select it in the **Book**, in the side bar |
| Skip the background | **Just the essentials** in the Book |
| Come back after looking around | **cexplainer: Show Current Step Again** |
| Finish | **cexplainer: End Tour**. This closes the tabs the tour opened and leaves yours |

**Some steps go deep into one method.** The method stays where it is, the rest is dimmed, and the explanation opens beside it, in numbered parts. Next and Previous move from part to part. You can also select a part, or put the cursor in the code to find the part that explains it. Drag the border between the two if you need more room.

**A flow follows the calls.** Above the text, a path such as `POST /pay › PaymentFlow.pay` shows how the story got here. Select a name in it to go back to that call. Where the story can go several ways, such as after an answer from another system, select a case to light its code or to go to its step. **← Back to …** then brings you to where you were. You can ask for a high-level or a detailed flow.

**Old code** opens read-only, with **BEFORE** in its tab name.

**Visuals** open beside the code. Marks show what is **new**, **removed** or **changed**. Select a part that links to code to open it. In a visual of the old system, that opens the old code. Use **−**, **Fit** and **+** to change the size.

![A business flow beside the code that implements it](images/tour-flow.png)

**Changed, not explained**, at the end of the Book, lists what the tour leaves out and why.

If something is still unclear, ask your agent about that step. It can improve the tour, and the tour updates while you read.

### Several tours

One tour plays at a time. The Book lists every tour in the project, newest first, with how far you got. Select one to **continue where you stopped**. A tour you finished starts from the top.

![The Book lists three tours, each marked with how the code has moved on](images/tour-list.png)

While a tour plays, **All tours** opens the list and shows how many new ones have arrived. Switching is safe, because your place is kept. Places are remembered on your computer, per project, and are not part of the tour.

### Tours the code has left behind

Tours grow old when the code moves on. The Book compares them with your code and marks what it finds:

| Mark | Meaning |
|---|---|
| **Steps point at code that is gone** | The place no longer exists. The step tells you so instead of guessing |
| **Steps explain code that has changed** | The place is still there but holds other code, so the text may be wrong. The step carries a warning |
| **Newer changes are not in this tour** | The change it explains has grown since |

Ask your agent to update the tour, and it will look at the marked steps. A tour between two commits shows those commits, so it does not grow old.

A tour without a mark is not proven right. The plugin only looks at the code a step points at, not at code elsewhere that may affect it. Tours written before version 0.4.0 can show the first and last marks only, until the validator runs on them again.

## Keep or share tours

Tours are files in `.cexplainer/`. Commit them to share them, or add the folder to `.gitignore`. A tour of a change needs the commit it started from, so it plays only where that commit exists.

## When something is wrong

| You see | Do this |
|---|---|
| "This step no longer matches the code", or "This code has changed …" | The code changed after the tour was written. Ask the agent to update the tour |
| "This tour cannot be played" | The file is not valid. Ask the agent to run the validator and fix it |
| The agent does not know the skill | Start a new session in the folder that contains `.claude` or `.agents`. For a cloud session, commit and push that folder first |
| "Git has no commit …" | Fetch the branch that the tour is about |
| No plugin commands | Trust the folder, and check that the plugin is enabled |

## Limits

- Explanations open between lines, or beside the code when a step goes deep, because VS Code does not let plugins float a box over code.
- "Go to Definition" does not work in **BEFORE** files.
- In a diff, explanations of old code appear beside the matching new code.
- To keep the Comments panel from opening at each step, the plugin changes the default of `comments.openView` to `never`. Set it yourself if another extension needs it.
- Tours cannot open separate windows.

## Privacy

The plugin runs on your computer and sends nothing anywhere. Your coding agent reads your code and talks to its LLM as it always does.
