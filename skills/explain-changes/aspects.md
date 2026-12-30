# Aspects and structures

**Aspects** are what to explain. There are two kinds: **views** help the reader understand how it works, and **concerns** help them judge what could go wrong. **Structures** are how to order it.

These lists remind you where to look. They are not a menu to paste to the reader. Take only what this code gives you something to say about, add what you found that no list has, and turn each into a question about *this* code.

## Views: how does it work?

From wide to deep:

| View | The reader wonders | Show |
|---|---|---|
| **High-level architecture** | Which parts exist, who owns what, did a boundary move? | What runs or is owned separately, and who depends on whom |
| **Integration** | What crosses the boundary to another system or team? | Each crossing: who starts it, what is sent, in which format, who trusts whom, what happens when the other side fails |
| **Business flow** | What happens to a customer, an order, money? Which rule changed? | One real case from its trigger to its outcome, in business words, then where each part lives in code |
| **Overview flow** | Where does it start, and what does it go through? | The entry point, then the classes, branches and calls of one path, through every layer and back |
| **Principle flow** | What idea makes it work, and where does each essential step live? | The few steps the idea cannot do without, whatever the calls between them |
| **Low-level architecture** | How is this one part built inside? | Its classes and interfaces, who creates and holds whom, the pattern, where one would extend it |
| **Go deep** | What does this one method do, part by part? | The whole method, standing still, with every part explained beside it |
| **Data and states** | What is stored, who changes it, what may follow what? | Records and how they relate, a lifecycle and its allowed moves |

**Overview flow or principle flow?** The overview flow follows the calls: "Sync sends the changes, then merges the answer." The principle flow follows the idea: "Every change has its own id and time, so any order of merging gives the same list." Someone can know every call and still miss the idea. Look for a principle flow wherever the code does something clever or careful: cryptography, login and tokens, caching, synchronization, consistency, scheduling, a protocol, an algorithm. Plain create, read, update and delete code has none.

## Concerns: what could go wrong?

| Concern | The reader wonders | Look at |
|---|---|---|
| **Failure** | What broke, or could break, and what happens then? | Timeouts, retries, partial success, what the user sees, how it recovers |
| **Side effects** | Can this happen twice, or halfway? | Payments, emails, writes, messages. Repeating, order, transactions |
| **Old data** | What about records and users from before? | Migrations, defaults, caches, lost or replaced keys |
| **Contract** | Who depends on this, and will they notice? | Public functions, APIs, events, config, error types. Search for callers |
| **Concurrency** | What if two run at once? | Shared state, locks, races, order of events |
| **Security and privacy** | Who can reach this, with what input? | Checks, trust boundaries, secrets, personal data in logs |
| **Performance and cost** | What happens at 100 times the load? | Loops over calls, queries, memory, paid services |
| **Operation** | How will we see it fail, and undo it? | Logs, metrics, flags, order of deployment, rollback |
| **Proof** | How do we know it works? | What tests really check, and what none does |
| **Choice** | Why this way? What was given up? | Alternatives, trade-offs, what would make us change our mind |
| **Agent's work** | What did the agent assume, and go beyond? | Assumptions, changes nobody asked for, shortcuts, invented rules |

When an agent wrote the change, always look at the last one. The reader asked for something and got something: show where the two differ.

## By purpose

A good first guess at what to recommend:

| Purpose | Views | Concerns |
|---|---|---|
| **Approving** | The one view without which the risks make no sense | Most of the weight: side effects, failure, contract, proof, agent's work. What would make them say no? |
| **Taking over** | High-level architecture, overview flow, principle flow, then low-level or go deep where they will work | Operation, and where they will get stuck |
| **Learning** | Business flow, high-level architecture, then one overview flow | Only what surprises |
| **Explaining to others** | Business flow, principle flow | Choice |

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

**Overview flow.** For seeing the path before its details. Also called a technical slice.
1. The entry point, and what triggers it. 2. Each stop in turn: what it receives, decides and passes on. 3. The branches, and which one this case takes. 4. The bottom: storage or an outside service. 5. The way back, errors included. Write it as a *Go flow* chapter, below. A `sequence` with a moving `highlight` fits well before it, as the overview.
*Weak when* one path is not typical. Say what others do differently.

**Go flow.** How to walk through code without losing the reader, for an overview flow, or for the code part of a business flow. Use a chapter with `"flow": true`. The reader must never have to look around for where a call went or came from. So take one step per move:

| Move | The step shows | Its title sounds like |
|---|---|---|
| Arrive | The whole entry point, or the check it starts with | "This is the entry point" |
| Look | The next block that matters in the same frame | "First, may this user pay?" |
| Call | The call, still in the caller, and what is passed | "Then it enters the payment flow" |
| Enter | The whole callee, with `via`, and its two or three stages | "The payment flow begins here" |
| Branch | The call or condition, with a link for each outcome | "The gateway can answer in three ways" |
| Return | The caller again, where the result is used | "Back at the entry point, the result becomes the answer" |

Read only the titles, one after another: they must tell the whole trip. Each starts where the last one ended. Never put *call* and *enter* in one step, and never end inside: return to where it started, or say that nothing comes back.

The reader chooses how much they see. **High-level** enters only frames that decide or change something, about 5 to 9 steps, and says in the body what a call it does not enter does. **Detailed** enters every frame of our own code on the path, and has a *look* for each block that decides something. Both keep every handover. Neither spells out each line: when one method deserves that, end its visit with a *Go deep* step in the same frame. Skip logging, conversions and getters.
*Weak when* events, queues or callbacks connect the parts. Light the place that sends, then enter the one that receives, and say in the body what connects them. When most of it is like that, a `sequence` tells it better.

**Principle flow.** For the idea behind the code.
1. The problem in one sentence, and why the obvious solution fails: "Sending the whole list would erase what the other phone changed." 2. The idea in two or three sentences, without names from the code. 3. The essential steps, in the order in which they matter. For each: what happens and why the idea needs it, who holds what afterwards, where it lives, how it is built, and what would break without it. "How it is built" names the real thing: the algorithm, library, format or data structure, the setting that matters, and what that choice gives. "A heap ordered by due time, so the next job is always on top" says it. "It keeps the jobs in order" does not. 4. The whole once more, in one picture. 5. What the idea does not protect against.
Skip the calls, checks and conversions between the steps, however much code they take. So it is not a *Go flow* chapter. A `sequence` of who holds and sends what fits well: name what travels ("the changes since Monday"), not the method. The reader must already know the places, so begin with one short overview step if they do not. *Weak when* you cannot say the idea without naming a class. Then it is an overview flow.

**Go deep.** For one method or block that the reader must know well, because they will change it, approve it line by line, or do not trust it.
One step with a `frame` around the method and a part for each piece of `focus`.
1. The body: what the method promises, and the one thing to watch for. 2. The parts, in the order of the code. Split where the *meaning* changes, not at every line: one part may be a single dense line or ten plain ones. Three to nine parts are usual. Together they cover the whole method. 3. Each note says what the part achieves and what would break without it, not what the syntax says: "Made once, so all tries share it", not "Declares a constant". One or two sentences.
Slow down for what is easy to misread: order that matters, early exits, what is caught and what is not, a missing case. Pass quickly over the plain parts, but name them.
If the method calls another one that matters as much, give that one its own step. *Weak when* the method is long only because it repeats itself, or when the reader first needs to know why it exists. Then put a step before it.

**Zoom (the C4 model).** For the architecture views: high-level, integration and low-level.
1. *Context*: the system as one box, its users and the systems around it. 2. *Containers*: what runs separately, such as an app, a service or a database. 3. *Components*: the parts inside the one that matters. 4. *Code*: how that part is built.
Levels 1 and 2 are the high-level architecture, and the lines between them are the integration. Levels 3 and 4 are the low-level architecture.
One `map` for each level you need, each opening one box of the one above. Never mix levels in one map. Skip levels the reader knows, and go down only one branch. *Weak when* the change sits in one place: start there.

**Decision.** When the real question is "why this way?"
1. The problem and its limits. 2. The options, in a table, judged by the same few measures. 3. The choice, and what decided it. 4. What was given up. 5. What would make it wrong later.
*Weak when* the reasons are not recorded. Ask, or mark them as your reading.

**Review by risk.** For someone who must approve.
1. What was asked, and what was done. 2. The riskiest part first, then the next: what could go wrong, what prevents it, and what does not. 3. What was changed beyond the request. 4. What is tested, and what is not. 5. What is left for the reader to decide.
*Weak for* learning a system: it shows edges, not the middle.

**Several views in one tour** go from wide to deep: architecture, business flow, overview flow, principle flow, low-level architecture, go deep. Keep the same case and the same names all the way, so that each view adds to the one before. Concerns come after the view that makes them clear.

Structures combine by nesting, not by listing. Before → After can hold an overview flow as its scenario. One must lead.
