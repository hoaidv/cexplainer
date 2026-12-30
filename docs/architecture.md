# Architecture

```mermaid
flowchart LR
  agent["Coding agent"] -- writes --> tour[("Tour file")]
  agent -- runs --> validator
  subgraph core["packages/core"]
    validator["Validator"]
    anchor["Finding places"]
    git["Git access"]
    draw["Drawing"]
  end
  subgraph vscode["packages/vscode"]
    player["Player"] --> stage["Stage"] --> page["Pages and Book"]
  end
  validator -- reads --> tour
  validator --> anchor
  validator --> git
  tour --> player
  stage --> anchor
  stage --> git
  page --> draw
```

| Part | Job |
|---|---|
| `skills/explain-changes` | Teaches the agent the method (`SKILL.md`), the choices (`aspects.md`) and the format (`format.md`) |
| `core/src/format.ts` | The tour format. Types, the JSON Schema and the checks all come from here |
| `core/src/anchor.ts` | Finds the code a step points at |
| `core/src/frame.ts` | Decides what to dim and when to scroll while a light moves over a block |
| `core/src/flow.ts` | Works out the path of calls to a step, and finds where a flow jumps |
| `core/src/git.ts` | Reads old versions and lists what changed |
| `core/src/validate.ts` | Checks a tour against the real code |
| `core/src/stamp.ts` | Records what the code behind each step looked like, to notice later changes |
| `core/src/draw.ts` | Draws visuals as SVG |
| `vscode/src/player.ts` | Knows the tour and the current step |
| `vscode/src/library.ts` | Knows all tours, the reader's place in each, and which ones the code has left behind |
| `vscode/src/stage.ts` | Sets up the editor for one step |
| `vscode/src/documents.ts` | Opens old versions as read-only files |
| `vscode/src/html.ts` | The Book, full-page steps and visuals |

`core` knows nothing about any editor. A plugin for another one can reuse all of it, or follow the same format.

## Decisions

**The agent writes a file.** Recording needs no connection between agent and editor, works with any agent that can write files, and can be checked before anyone sees it. Live control can later send the same steps one at a time.

**Every step describes its whole scene.** It says what should be on screen, not "open a split". So Previous, Next and any jump in the Book give the same result, whatever came before.

**Code is named by quoting it, not by line number.** Agents get line numbers wrong, and code moves. A place that matches nothing, or more than one thing, is an error and never a guess.

**Symbols are found by their shape.** Declarations are recognized by patterns and their end by indentation, without a parser for each language. This way the validator and every plugin agree in any language. It can miss unusual declarations. The validator reports that, and the author quotes text instead.

**The validator covers every change.** Each changed part must be in some step or be listed in `minor` with a reason. An author can set aside part of a file, so that nobody pads the story just to pass the check.

**The validator stamps the tour.** When a tour passes, the validator writes `checked` at its end: a short fingerprint of the code behind each step. File dates would not do, since Git changes them, and neither would the plugin's memory, since it may be closed when the code changes. Fingerprints ignore position and indentation, so moved code does not count as changed. Tours between two commits need none.

**Places are remembered by the plugin.** A tour can be shared, so the reader's progress stays out of it.

**Visuals are data, not diagram source.** Structure can be checked, parts can link to code, and one visual can hold both versions of a system. The layout always includes hidden parts, so nothing jumps between the before and after views.

**Visuals are drawn without a browser.** The result is SVG text that any editor can show.

**In VS Code, explanations are comment threads.** They are the only supported element that sits in the code, scrolls with it and holds Markdown and buttons.

**In a frame, explanations go beside the code.** Each comment thread pushes the lines below it down, so a method explained in many threads falls apart, and the code jumps whenever one closes. A step with a `frame` shows the whole block untouched, moves only a light, and puts all text on a page beside it. It scrolls only when the lit lines would be out of sight. The rules for that are in `core`, so that other editors feel the same.

**A step names the step that called it.** `via` could have quoted the call, but the step that lights the call already does. The path to a step is worked out from the tour alone, never from what the reader did before, so any jump shows the right one. Steps that stay in a frame inherit it.

**Smoothness is checked, not hoped for.** A chapter marked `flow` promises that the reader never has to look for where a call went. The validator holds it to that, also for readers who hide the optional steps. Other chapters may jump, since a principle or a risk does not follow calls.

**The validator counts parts, not frames, as explained.** Otherwise a frame around a long method would hide a change that no part mentions. It also warns about lines of the frame that no part covers.

**In a diff, explanations go on the new side.** VS Code hides the old side when space is short, and anything on it.

**Tours are not trusted.** They may come from someone else's repository. Paths cannot leave the project, revisions cannot act as Git options, raw HTML is off, pages run only the plugin's own script, and the plugin stays off in untrusted folders.

## Develop

```bash
npm install
```

```bash
npm run typecheck
```

```bash
npm test
```

```bash
npm run package
```

The last command writes `packages/vscode/cexplainer.vsix`. The skill and the validator are bundled into it, with the licenses of the libraries they use.

To release a version:

1. Raise the version in both `package.json` files under `packages`.
2. Run `npm install`, `npm test` and `npm run package`.
3. Update the download links in `README.md` and `docs/guide.md`, and the version in `docs/product.md`. Commit and push.
4. Publish the file as a GitHub release: copy it to `cexplainer-<version>.vsix`, then run `gh release create v<version> cexplainer-<version>.vsix --target main`. Built files stay out of the repository.
5. Upload the same file at [marketplace.visualstudio.com/manage](https://marketplace.visualstudio.com/manage). The page people see there is `packages/vscode/README.md`.
