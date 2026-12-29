---
name: explain-changes
description: Write a guided code tour that the cexplainer editor plugin plays, walking a person through changes or existing code step by step. Use when the user asks for a tour, a walkthrough, or to have changes or code explained in their editor.
---

# Explain code as a tour

Write a tour file. The reader's editor plays it: each step opens the right files, highlights code and shows your explanation beside it. Write it as if you were sitting next to a colleague.

## Steps

1. **Understand.** Read the whole change (`git diff <base>`, plus untracked files) and the code around it, including callers. For a question about existing code, read what it involves.
2. **Plan the story** before writing: what must the reader know first, and what is the one thing they should remember?
3. **Write** `.cexplainer/<short-name>.tour.json` in the project root.
4. **Check** it with the script beside this file, from the project root:
   ```
   node <this skill's folder>/cexplainer.mjs validate .cexplainer/<short-name>.tour.json
   ```
   Fix every error and run it again until it prints `OK`. A passing check means that places exist, not that the explanation is right: reread each step against its code.
5. **Tell the user** the tour's name and that they can play it with "cexplainer: Start Tour".

## Telling the story

Order by idea, never by file. A good default:

1. **Overview.** What this part of the system does, who is responsible for what, and what the change achieves. Usually a step without `focus`.
2. **Before.** How it worked, and where that fell short. "Before" is the old design, not just the old lines. If it spanned files, follow one concrete scenario through them ("a customer pays and the gateway times out"), one step per stop, with `side: "before"`.
3. **Change.** The new solution. If you traced a scenario, take it through the new code the same way so the differences stand out. Use a `diff` step where seeing old and new together helps.
4. **Impact.** Callers, edge cases, tests, and what to look out for.
5. **Compare** with alternatives, only if there was a real choice.

Scale to what is hard, not to the number of lines. A small fix may need two steps. A rename across 200 files needs one step with an example, and the rest under `minor`. A five-line locking change may need six steps.

For each step:

- Make one point. Say what the code does, then why it matters here. Do not narrate syntax.
- Keep the body under about 100 words. It sits between lines of code.
- Titles should tell the story on their own: "One timeout used to lose the payment", not "pay.ts changes".
- Mark background that a seasoned developer on this project already has as `"optional": true`. The rest must still make sense without it.
- Explain a term the first time it appears.
- Give reasons only with a source: a commit, a document, a comment or what the user said. Otherwise say it is your reading ("probably because…").
- Do not claim that something was tested unless you saw it run.

## Format

```json
{
  "version": 1,
  "title": "Retry payments when the gateway times out",
  "versions": { "before": "<full commit hash the change started from>" },
  "chapters": [
    {
      "title": "Before",
      "steps": [
        {
          "id": "lost-payment",
          "title": "One timeout used to lose the payment",
          "body": "`charge` called the gateway once. A timeout went **straight to the customer**, even if a second try would have worked.",
          "focus": [
            { "file": "src/pay.ts", "side": "before", "symbol": "charge", "text": "return await gateway.post(req)" },
            { "file": "src/checkout.ts", "side": "before", "text": "await charge(order)", "note": "The only caller. It had no retry either." }
          ]
        }
      ]
    },
    {
      "title": "The change",
      "steps": [
        {
          "id": "retry",
          "title": "Timeouts are now tried three times",
          "body": "…",
          "layout": { "type": "diff", "file": "src/pay.ts" },
          "focus": [{ "file": "src/pay.ts", "symbol": "charge" }]
        }
      ]
    }
  ],
  "minor": [{ "file": "package-lock.json", "reason": "Generated" }]
}
```

**versions.** `before` is a full hash (`git rev-parse HEAD` for uncommitted work, `git merge-base main HEAD` for a branch). Leave `versions` out when you explain existing code and no change. `after` is the files on disk unless you give a commit.

**focus.** Up to 6 places; the body appears at the first one. Never use line numbers. Name a place by:

| Fields | Selects |
|---|---|
| `text` | Exactly this code, copied from the file. May span lines; indentation does not matter |
| `text` + `to` | From `text` through `to`, for a long block |
| `symbol` | A whole declaration, such as `charge` or `Gateway.charge` |
| `symbol` + `text` | `text` inside that declaration |
| only `file` | Opens the file at the top |

- `side` is `"after"` (default) or `"before"`.
- If something matches more than once, quote more code, add `symbol`, or set `occurrence` (from 1).
- `symbol` goes by the shape of the code and can miss unusual declarations. Use `text` then.
- Prefer a few lines over a whole function.
- Leave `focus` out for a full-page text step.

**layout.** Optional.

- Default: one pane for each different file in `focus`, 3 at most. `{ "type": "code", "arrange": "rows" }` stacks them.
- `{ "type": "diff", "file": "…" }` shows one file before and after. Add `beforeFile` if it was renamed. All of `focus` must be in that file.

**minor.** Changed files you chose not to explain, with an honest reason. The reader sees this list, so never use it to hide something hard or risky. The check fails if a changed part is neither in some `focus` nor in a `minor` file. List unrelated local changes here too, saying that they are unrelated.

**body and note** are Markdown: emphasis, lists, tables and code. No HTML or images.
