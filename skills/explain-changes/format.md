# Tour format

```json
{
  "version": 1,
  "title": "Retry payments when the gateway times out",
  "level": "light",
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

**focus.** Up to 6 places, or 20 in a `frame`; the body appears at the first one. Never use line numbers. Name a place by:

| Fields | Selects |
|---|---|
| `text` | Exactly this code, copied from the file. May span lines; indentation does not matter |
| `text` + `to` | From `text` through `to`, for a long block |
| `symbol` | A whole declaration, such as `charge` or `Gateway.charge` |
| `symbol` + `text` | `text` inside that declaration |
| only `file` | Opens the file at the top |

- `to` ends at its first match after `text`. A lone `}` often comes too early, so quote the last line that says something.
- `side` is `"after"` (default) or `"before"`.
- If something matches more than once, quote more code, add `symbol`, or set `occurrence` (from 1).
- `symbol` goes by the shape of the code and can miss unusual declarations. Use `text` then.
- Prefer a few lines over a whole function. To show where they sit, add a `frame`.
- Leave `focus` out for a full-page text step.

**frame.** Optional. The whole block a step happens in, usually a method. The code stands still, the rest is dimmed, and the text opens beside it instead of between its lines. Name it like a place in `focus`, by `symbol` or `text` and `to`:

```json
{
  "id": "charge-deep",
  "title": "charge tries three times, with one key",
  "body": "Every try sends the same key, so the gateway can tell a repeat from a new payment.",
  "frame": { "file": "src/pay.ts", "symbol": "charge" },
  "focus": [
    { "file": "src/pay.ts", "text": "const key = order.id", "note": "Made once, **outside** the loop. Inside, each try would be a new payment." },
    { "file": "src/pay.ts", "text": "for (let i = 0; i < 3; i++) {", "to": "await wait(i)", "note": "Only a timeout leads to another try. A declined card leaves at once." }
  ]
}
```

- Every place in `focus` must be inside the frame, and is looked up only there, so quotes need to be unique only within it.
- **With notes**, the places are numbered parts, up to 20. The step opens on the whole frame with the body, then Next lights one part after another. Give every place a note, or none.
- **Without notes**, all places are lit at once, up to 20. Without `focus`, the whole frame is lit.
- When steps in a row stay in one method, give them the same frame. Then only the light moves.
- Not with a diff. A `visual` goes under the text.
- `"name": "POST /pay"` is what the path calls the frame. Without it, that is `symbol`, or the first line of `text`.

**flow, via and links.** For following calls through the code. Set `"flow": true` on the chapter, and give every step with code a `frame`:

```json
{
  "title": "Paying for an order",
  "flow": true,
  "steps": [
    { "id": "call-pay", "title": "Then it enters the payment flow", "body": "…",
      "frame": { "file": "src/checkout.ts", "symbol": "checkout", "name": "POST /pay" },
      "focus": [{ "file": "src/checkout.ts", "text": "await payments.pay(order, user)" }] },
    { "id": "pay", "title": "The payment flow begins here", "body": "…",
      "frame": { "file": "src/payments.ts", "symbol": "PaymentFlow.pay" }, "via": "call-pay" },
    { "id": "ask-gateway", "title": "It asks the gateway for the money", "body": "The answer decides what happens next.",
      "frame": { "file": "src/payments.ts", "symbol": "PaymentFlow.pay" },
      "focus": [{ "file": "src/payments.ts", "text": "await this.gateway.charge(order.total, key)" }],
      "links": [
        { "label": "Declined", "note": "The reason goes back to the customer.", "code": { "file": "src/payments.ts", "text": "if (res.declined) {", "to": "reason: res.code };" } },
        { "label": "No answer", "note": "The order is queued and tried again.", "step": "retry-queue" }
      ] }
  ]
}
```

- `via` is the `id` of the earlier step that lights the call into this frame. Give it only when the story *enters* a frame. The reader sees the path, `POST /pay › PaymentFlow.pay`, and can go back to each call.
- Steps that stay in a frame, or go back to one the path came through, need no `via`.
- `links`, up to 6, are the places the story can go from here, such as one for each answer of a call. Each has a `label`, a short `note`, and either `code`, which lights up beside the text, or `step`. Code is looked up in the frame first, then in the whole file. A link with a note counts as explaining its code.
- Links also work in a step without `focus`, for example as a table of contents.
- The check fails when a step of a flow jumps to a frame without `via`, enters from a call that is not on the path of the step before, or enters from a step that is `optional` when it is not.

**layout.** Optional.

- Default: one pane for each different file in `focus`, 3 at most. `{ "type": "code", "arrange": "rows" }` stacks them.
- `{ "type": "diff", "file": "…" }` shows one file before and after. Add `beforeFile` if it was renamed. All of `focus` must be in that file.

**visuals and visual.** Define diagrams once, by id, at the top of the file. Steps show them:

```json
"visuals": {
  "payments": {
    "type": "map",
    "title": "How a payment travels",
    "nodes": [
      { "id": "checkout", "label": "checkout", "detail": "Turns an order into a receipt", "group": "Server", "code": { "file": "src/checkout.ts", "symbol": "checkout" } },
      { "id": "queue", "label": "Retry queue", "shape": "store", "group": "Server", "change": "added" },
      { "id": "gateway", "label": "Payment gateway", "shape": "external" }
    ],
    "edges": [
      { "from": "checkout", "to": "gateway", "label": "calls and waits", "change": "removed" },
      { "from": "checkout", "to": "queue", "label": "enqueues", "change": "added" },
      { "from": "queue", "to": "gateway", "label": "retries", "change": "added" }
    ]
  },
  "timeout": {
    "type": "sequence",
    "title": "When the gateway times out",
    "participants": [{ "id": "charge", "label": "charge" }, { "id": "gateway", "label": "Payment gateway" }],
    "events": [
      { "kind": "group", "label": "Up to 3 times", "change": "added", "events": [
        { "kind": "failed", "id": "attempt", "from": "charge", "to": "gateway", "label": "post(req) times out" }
      ] },
      { "kind": "note", "over": "charge", "label": "Only the last error is passed on" }
    ]
  }
}
```

In a step: `"visual": { "id": "payments", "view": "before", "highlight": ["checkout"] }`

- With `focus`, the visual opens beside the code, which then has room for 2 panes at most. Without `focus`, it sits under the text.
- `view`: `before` hides what was added, `after` hides what was removed, `both` (default) shows and marks everything. For existing code, leave out `view` and every `change`.
- `change`: `added`, `removed` or `changed`, on nodes, edges, fields, participants and events. Mark a part and its edges alike, or the before view shows loose parts.
- `map`, `flow`, `states` and `data` share `nodes` and `edges`. Optional: `direction` (`down`, the default, suits the space beside code; `right`), `detail`, `group`, and `shape`: `box`, `store`, `external`, `person`, `decision`, `start`, `end`. An edge can be `dashed`.
- `data` nodes list `fields`: `{ "name": "attempts", "type": "int", "change": "added" }`.
- `sequence` events: `call`, `return`, `async` (does not wait), `failed` (never arrives or errors), `note`, and `group` for a loop or condition. Groups cannot hold groups. Give a message an `id` to highlight it.
- `code` names a place like `focus` does. `side` is `before` for removed parts and `after` for others unless you set it. Links do not count as explaining a change.
- Labels are plain text, not Markdown. Keep them to a few words.

**minor.** Changes you chose not to explain, with an honest reason. The reader sees this list. An entry covers a whole file, or one place in it when you add `symbol` or `text` (and `to`, `side`, `occurrence`), as in `focus`:

```json
"minor": [
  { "file": "package-lock.json", "reason": "Generated" },
  { "file": "src/pay.ts", "text": "import { retry }", "reason": "Import for the retry" }
]
```

The check fails if a changed part is neither in some `focus` nor in `minor`. List unrelated local changes here too, saying that they are unrelated.

**checked.** Written by the validator. Leave it alone.

**body and note** are Markdown: emphasis, lists, tables and code. No HTML or images.
