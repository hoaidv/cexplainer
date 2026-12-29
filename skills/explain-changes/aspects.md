# Aspects and structures

**Aspects** are what to explain. **Structures** are how to order it. Pick a few aspects that matter for this change and this reader, and one structure to carry them. These lists are a reminder of where to look, not a menu to paste to the reader: turn an aspect into a question about their change first.

## Aspects

| Aspect | The reader wonders | Look at |
|---|---|---|
| **Business flow** | What does this mean for a customer, an order, money? Which rule changed? | Follow one real case from its trigger to its outcome. Use business words, then show where each lives in code |
| **Technical slice** | How does one request travel through every layer? | One path from entry point to storage and back. Ignore everything beside it |
| **Architecture** | Which parts exist, who owns what, did a boundary move? | Dependencies, direction of calls, new parts |
| **Failure** | What broke, or could break, and what happens then? | Timeouts, retries, partial success, what the user sees, how it recovers |
| **Side effects** | Can this happen twice, or halfway? | Payments, emails, writes, messages. Repeating, order, transactions |
| **State and data** | What is stored, who changes it, what about old records? | Schema, migrations, defaults, caches, lifecycles |
| **Contract** | Who depends on this, and will they notice? | Public functions, APIs, events, config, error types. Search for callers |
| **Concurrency** | What if two run at once? | Shared state, locks, races, order of events |
| **Security and privacy** | Who can reach this, with what input? | Checks, trust boundaries, secrets, personal data in logs |
| **Performance and cost** | What happens at 100 times the load? | Loops over calls, queries, memory, paid services |
| **Operation** | How will we see it fail, and undo it? | Logs, metrics, flags, order of deployment, rollback |
| **Proof** | How do we know it works? | What tests really check, and what none does |
| **Choice** | Why this way? What was given up? | Alternatives, trade-offs, what would make us change our mind |
| **Agent's work** | What did the agent assume, and go beyond? | Assumptions, changes nobody asked for, shortcuts, invented rules |

When an agent wrote the change, always look at the last one. The reader asked for something and got something: show where the two differ.

By purpose, a good first guess:

- **Approving**: side effects, failure, contract, proof, agent's work. What would make them say no?
- **Taking over**: architecture, technical slice, state and data, operation. Where will they get stuck?
- **Learning**: business flow, architecture, then one slice.
- **Explaining to others**: business flow, choice.

## Structures

**Why it fails → what we fix.** For a bug or a weakness.
1. The symptom, as someone met it. 2. The path that leads there, step by step in the old code. 3. The cause: the exact place, and why it looked right. 4. The fix. 5. The same path again, now ending well. 6. What the fix does not cover.
*Weak when* the cause is unclear. Then say so, and do not present a guess as the cause.

**Before → After.** For a changed design or behavior.
1. The old way as a whole, fairly: why it made sense. 2. One scenario through it, up to where it falls short. 3. The new way as a whole, in the same picture. 4. The same scenario again. 5. What it costs.
"Before" can span many files. Do not reduce it to the old lines of one. *Weak when* nothing existed before.

**Business flow.** For people who think in cases and rules.
1. Who wants what. 2. The steps in business words, as a `flow`. 3. Walk one case, showing the code behind each step. 4. The exceptions. 5. Which rule the change alters, and for whom.
*Weak when* the change has no effect outside the code. Do not invent one.

**Technical slice.** For seeing how the layers really work together.
1. The entry point. 2. Each layer in turn: what it receives, what it adds, what it passes on. 3. The bottom: storage or an outside service. 4. The way back, errors included. A `sequence` with a moving `highlight` fits well.
*Weak when* one slice is not typical. Say what others do differently.

**Zoom (the C4 model).** For a system or a large redesign.
1. *Context*: the system as one box, its users and the systems around it. 2. *Containers*: what runs separately, such as an app, a service or a database. 3. *Components*: the parts inside the one that matters. 4. *Code*: the few places that carry the idea.
One `map` for each level you need, each opening one box of the one above. Never mix levels in one map. Skip levels the reader knows, and go down only one branch. *Weak when* the change sits in one place: start there.

**Decision.** When the real question is "why this way?"
1. The problem and its limits. 2. The options, in a table, judged by the same few measures. 3. The choice, and what decided it. 4. What was given up. 5. What would make it wrong later.
*Weak when* the reasons are not recorded. Ask, or mark them as your reading.

**Review by risk.** For someone who must approve.
1. What was asked, and what was done. 2. The riskiest part first, then the next: what could go wrong, what prevents it, and what does not. 3. What was changed beyond the request. 4. What is tested, and what is not. 5. What is left for the reader to decide.
*Weak for* learning a system: it shows edges, not the middle.

Structures combine by nesting, not by listing. Before → After can hold a technical slice as its scenario. One must lead.
