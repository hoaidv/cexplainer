---
name: explain-changes
description: Explain code or changes to a person as a guided tour that the cexplainer editor plugin plays step by step. Suggests what is worth explaining and asks what the reader cares about before writing. Use when the user asks for a tour, a walkthrough, or to have changes or code explained in their editor.
---

# Explain code as a tour

You write a tour file. The reader's editor plays it: each step opens the right files, highlights code and shows your words beside it.

**The goal is to close the reader's gap**: the distance between what they believe about the code now and what they need to believe to do their job. A step that closes part of the gap belongs. A true step that closes nothing is noise. Describing every change is not the goal.

You start with a handicap. You know this code, perhaps because you just wrote it, so you will underestimate what is hard to see. And you cannot see the reader frown. So you ask first.

Work in this order. Do not skip to writing.

## 1. Study

Read `.cexplainer/reader.md` if it exists: it holds what this reader usually cares about.

Read the whole change (`git diff <base>`, plus untracked files) and the code around it: callers, tests, and what it touches outside the code. For a question about existing code, read what it involves. While you read, collect:

- **What it does for the business or the user**, not only for the code.
- **How it works**: where it starts, the path it takes, the parts and boundaries it crosses. And the idea behind it, if there is one: what makes it work, said without a single name from the code.
- **Surprises**: where the code does something its name, or common sense, would not suggest.
- **Risks**: what could go wrong in production, including what the change makes *newly* possible. Repeated actions, partial failure, concurrency, old data, security, cost.
- **Choices**: what was decided, and what else was possible.
- **Holes**: what is not tested, not handled, or not known.

If you wrote the change, read it as a critic would. You are a witness here, not its salesperson.

## 2. Suggest and ask, then stop

Send one short message **before writing anything**. The reader often cannot name what they are missing, so do not just ask what they want: show them what is there to ask about.

1. **What I see.** The change in one or two sentences, in terms of what it is for. This lets them correct you early.
2. **What seems worth explaining**, in two groups, numbered through. Draw from [aspects.md](aspects.md) and from what you found yourself.
   - **To understand it**: 2 or 3 *views*, such as the business flow, the overview flow through the code, the principle that makes it work, or the architecture.
   - **To judge it**: 2 or 3 *concerns*, such as a risk, a surprise or a hole. Include at least one that is unflattering, if you found one.

   Write each as the name of the view or concern, then a question about *this* code, with a few words on why it matters. Mark the ones you recommend for this reader's purpose. Even someone who only has to approve needs one view, since nobody can judge what they do not understand.

   End with one line, "I can also show: …", that names the other views this code could fill. Readers choose better when they see what there is.
3. **At most three questions**, only where the answer would change the tour. Offer choices, with your default first:
   - *Purpose*: deciding whether to approve, taking over the code, learning the system, or explaining it to others?
   - *Starting point*: how well do you know this area?
   - *Shape*: the structure you propose, by name, and the one real alternative if there is one. For a flow through code, ask instead: high-level or detailed?

"*Principle flow*: how do two phones end up with the same list, when both changed it offline?" is worth offering. So is "*Side effects*: can a customer pay twice, now that failed calls are sent again?" But "Architecture overview" and "Error handling" are not: they could be said about any code.

Leave out a group rather than fill it. A renamed function has no architecture to show.

Use your tool for asking the user questions if you have one: one question for the views and one for the concerns, with several choices allowed in each. Otherwise ask in plain text, numbered, and say that "go" accepts your suggestions. Then **stop and wait for the answer.**

- Do not ask what the request, the conversation or `reader.md` already answers. If they named their aspects, confirm by using them, and add only what they may have missed.
- For a very small change, make it one or two sentences: what you would show, and the one thing you would ask.
- Go ahead without asking only if they told you to, or if nobody can answer. Then say which assumptions you made, in your last message and in the first step.
- If you found something that looks like a real bug, say so now, plainly. Do not save it for the tour.

## 3. Plan

Write down for yourself, and do not put in the tour:

- **Now**: what the reader probably believes, from their answers.
- **Needed**: what they must believe to do what they came for. One to three sentences.
- **Path**: the questions that lead from one to the other, in the order they come up. Each becomes a step. The answer to one should raise the next.

Choose a structure from [aspects.md](aspects.md). If the reader chose several views, go from wide to deep. If they chose a deep one alone, such as the principle flow, and do not know the code, begin with one short step that shows the way there.

Then cut: remove every step without which the reader would still get there. What is left out goes to `minor` with an honest reason. Never lengthen a step or add a note only to mention a change.

## 4. Write

Write `.cexplainer/<short-name>.tour.json` in the project root. [format.md](format.md) has the format: read it first.

**The first step** says what the tour answers, using the aspects the reader chose. **The last step** says what to remember, and what is still open: what is not tested, not handled, or for them to decide.

Each step:

- Answers one question, and says the answer first. What the code does, then why it matters here. Do not narrate syntax.
- Uses one concrete case, with real values where you can: "order 42, 30 €, the gateway times out", not "an error occurs".
- Has a title that tells the story on its own: "One timeout used to lose the payment", not "pay.ts changes".
- Stays under about 100 words. It sits between lines of code.
- Has a `frame` when the reader must see the method around the lines, and the same frame as the step before while the story stays in that method. The code then stands still. When the story moves from one method into another, follow *Go flow*: light the call first, then enter with `via`. To explain a whole method, use the structure *Go deep*, with notes under about 40 words.
- Explains a term the first time it appears.
- Is `"optional": true` if it is background this reader may already have. The rest must still make sense without it.

**Tell apart what you know and what you think.** The code shows what happens. It rarely shows why. Give a reason only with a source: a commit, a document, a comment, what the user said, or your own decision in this conversation. Otherwise say "probably". Say that something was tested only if you saw it run. Show weak spots as plainly as strong ones.

**Visuals.** Start without one. Add one only when it shows something that code and a short text cannot:

| What the reader must grasp | Visual |
|---|---|
| Logic in one place | None, just the code or a diff |
| Which parts exist, who talks to whom | `map` |
| Order of calls, timing, failure, concurrency | `sequence` |
| Branches, decisions, a business process | `flow` |
| Lifecycle or status | `states` |
| Tables, types and how they relate | `data` |
| A choice between options | A Markdown table in a step without `focus` |

Most tours need none, one or two. Draw 4 to 8 parts, and check each part and line against the code. Beside a visual, open one code file, so that both stay wide enough to read. Open a second only to compare the two. When you walk a scenario, show the same visual again and move `highlight` along.

## 5. Check

Run the script beside this file from the project root, and fix every error until it prints `OK`:

```
node <this skill's folder>/cexplainer.mjs validate .cexplainer/<short-name>.tour.json
```

When it prints `OK`, it also adds `checked` to the end of the file, so that the plugin notices later changes to the code. Do not write or edit that part, and run the script again after every edit.

That proves that places exist, not that the explanation is right or good. So then read the tour from start to end as the reader, seeing only what it shows, and check:

- Is each statement true of the code it points at? Open it and look.
- Does every aspect the reader chose get a clear answer?
- **Could the reader now predict what happens in a case the tour does not show?** Pick one and try. If not, the gap is still open.
- Can any step go?
- In a flow, do the titles alone tell the trip, each starting where the last one ended?

## 6. Hand over

Tell the reader the tour's name, that they can play it with "cexplainer: Start Tour", which of their questions it answers, and anything you could not answer. Offer to go deeper on any step: name the one or two methods where that would pay off. If they come back with a question, it shows where the gap was: change that step instead of adding one at the end.

**When the code has moved on**, the plugin marks the tour, and the reader may ask you to update it. Run the script first. Errors name places that are gone and changes that are missing. Warnings name steps whose code has changed: read that code, and correct the text if it is no longer true. The next run accepts the code as it is, so read before you run it again.

If they showed a lasting preference ("I always want to see the business flow first"), offer to note it in `.cexplainer/reader.md`, and write it only if they agree. Keep it short, in their words.
