import { z } from "zod";

/** Folder, relative to the project root, that holds tours. */
export const TOUR_DIR = ".cexplainer";
export const TOUR_SUFFIX = ".tour.json";

const MAX_PLACES = 6;
/** In a frame, notes sit beside the code instead of between its lines, so there can be more. */
const MAX_PARTS = 20;

/**
 * The strict variant rejects unknown fields so that authors catch typos.
 * The loose one drops them, so an older player can still play newer tours.
 */
function makeTour(strict: boolean) {
  const object = (strict ? z.strictObject : z.object) as typeof z.object;
  const nonBlank = z.string().refine((s) => s.trim() !== "", "must not be blank");
  const file = z
    .string()
    .min(1)
    .refine(
      (p) => !p.startsWith("/") && !p.includes("\\") && !/^[a-z]:/i.test(p) && !p.split("/").includes(".."),
      "must be a path inside the project, relative to its root, with forward slashes",
    )
    .describe("Path relative to the project root, with forward slashes.");
  // Refs reach the git command line, so nothing that could be read as an option.
  const ref = z.string().regex(/^[\w][\w./~^@{}-]*$/, "is not a valid git revision");

  const place = {
    file,
    symbol: nonBlank
      .optional()
      .describe("Declaration to select, e.g. charge or Gateway.charge. With text, limits the search to it."),
    text: nonBlank.optional().describe("Code to select, quoted exactly from the file. May span lines."),
    to: nonBlank.optional().describe("Extends the selection from text up to and including this code."),
    occurrence: z.number().int().min(1).optional().describe("Which match to use when there are several, from 1."),
  };
  const focus = object({
    ...place,
    side: z.enum(["before", "after"]).default("after").describe("Which version of the file to show."),
    note: nonBlank.optional().describe("Short Markdown note shown at this place."),
  }).refine((f) => !f.to || f.text, "to needs text");

  const frame = object({
    ...place,
    side: z.enum(["before", "after"]).default("after"),
    name: nonBlank.optional().describe("What the path calls it, such as POST /pay. Defaults to symbol, or the first line of text."),
  })
    .refine((f) => f.symbol || f.text, "needs symbol or text")
    .refine((f) => !f.to || f.text, "to needs text")
    .optional()
    .describe("The whole block this step happens in, such as a method. It stays in view while its places light up.");

  const id = z.string().regex(/^[\w-]+$/, "may hold only letters, digits, - and _");
  const change = z
    .enum(["added", "removed", "changed"])
    .optional()
    .describe("What the change did to this. added is hidden in the before view, removed in the after view.");
  const code = object({ ...place, side: z.enum(["before", "after"]).optional() })
    .refine((f) => !f.to || f.text, "to needs text")
    .optional()
    .describe("Code to open on click. side defaults to before for removed parts and to after otherwise.");

  const link = object({
    label: nonBlank.describe("The case, in a few words, such as Declined."),
    note: nonBlank.optional().describe("What happens then. Short Markdown."),
    step: id.optional().describe("Step to go to."),
    code: object({ ...place, side: z.enum(["before", "after"]).default("after") })
      .refine((f) => f.symbol || f.text, "needs symbol or text")
      .refine((f) => !f.to || f.text, "to needs text")
      .optional()
      .describe("Code to light. Looked up in the frame first, then in the whole file."),
  }).refine((l) => !l.step !== !l.code, "needs either step or code");

  const node = object({
    id,
    label: nonBlank,
    detail: nonBlank.optional().describe("A few words on what it does."),
    shape: z
      .enum(["box", "store", "external", "person", "decision", "start", "end"])
      .default("box")
      .describe("store: database, queue or file. external: outside this system. decision: a question."),
    group: nonBlank.optional().describe("Name of the frame it sits in, such as Server."),
    fields: z
      .array(object({ name: nonBlank, type: nonBlank.optional(), change }))
      .default([])
      .describe("Rows, for data."),
    change,
    code,
  });
  const graph = <T extends string>(type: T) =>
    object({
      type: z.literal(type),
      title: nonBlank,
      direction: z.enum(["down", "right"]).default("down"),
      nodes: z.array(node).min(1).max(40),
      edges: z.array(object({ from: id, to: id, label: nonBlank.optional(), dashed: z.boolean().default(false), change })).default([]),
    });

  const message = <T extends string>(kind: T) =>
    object({ kind: z.literal(kind), id: id.optional(), from: id, to: id, label: nonBlank, change, code });
  const event = [
    message("call"),
    message("async"),
    message("return"),
    message("failed"),
    object({ kind: z.literal("note"), over: id, label: nonBlank, change }),
  ] as const;
  const sequence = object({
    type: z.literal("sequence"),
    title: nonBlank,
    participants: z.array(object({ id, label: nonBlank, change, code })).min(1).max(12),
    events: z
      .array(
        z.discriminatedUnion("kind", [
          ...event,
          object({
            kind: z.literal("group"),
            label: nonBlank.describe("For example: Up to 3 times, or: If it fails."),
            events: z.array(z.discriminatedUnion("kind", [...event])).min(1),
            change,
          }),
        ]),
      )
      .min(1),
  });
  const visual = z.discriminatedUnion("type", [graph("map"), graph("flow"), graph("states"), graph("data"), sequence]);

  const step = object({
    id,
    title: nonBlank,
    body: nonBlank.describe("The explanation, in Markdown."),
    optional: z.boolean().default(false).describe("Hidden when the reader asks for the essentials only."),
    layout: z
      .discriminatedUnion("type", [
        object({
          type: z.literal("code"),
          arrange: z.enum(["columns", "rows"]).default("columns"),
        }),
        object({
          type: z.literal("diff"),
          file,
          beforeFile: file.optional().describe("Old path, when the file was renamed."),
        }),
      ])
      .default({ type: "code", arrange: "columns" })
      .describe("code opens one pane per file in focus. diff shows one file before and after."),
    frame,
    via: id
      .optional()
      .describe("Id of the earlier step that lights the call which leads into this frame. Steps that stay in a frame need no via."),
    focus: z
      .array(focus)
      .max(MAX_PARTS)
      .default([])
      .describe(
        "Places to highlight, up to 6. The body is shown at the first. None makes a full-page text step. In a frame, up to 20: with notes, the reader walks through them one by one.",
      ),
    links: z
      .array(link)
      .max(6)
      .default([])
      .describe("Places the story can go from here, such as one for each answer of a call. Needs a frame, or a step without focus."),
    visual: object({
      id: id.describe("A key of visuals."),
      view: z.enum(["before", "after", "both"]).default("both").describe("both marks what was added, removed and changed."),
      highlight: z.array(id).default([]).describe("Ids inside the visual that this step is about."),
    })
      .optional()
      .describe("Shown beside the code, or under the text when there is no focus."),
  });

  return object({
    $schema: z.string().optional(),
    version: z.literal(1),
    title: nonBlank,
    level: z.enum(["light", "medium", "heavy"]).default("light"),
    levelReason: z.string().optional(),
    versions: object({
      before: ref.optional().describe("Commit the change started from. Leave out when no change is explained."),
      after: ref.default("worktree").describe("worktree (files on disk) or a commit."),
    }).default({ after: "worktree" }),
    visuals: z.record(id, visual).default({}).describe("Diagrams by id. Several steps can show the same one."),
    chapters: z
      .array(
        object({
          title: nonBlank,
          flow: z
            .boolean()
            .default(false)
            .describe("The steps follow calls through the code. The validator then checks that no step jumps without showing how it got there."),
          steps: z.array(step).min(1),
        }),
      )
      .min(1),
    minor: z
      .array(
        object({ ...place, side: z.enum(["before", "after"]).default("after"), reason: nonBlank }).refine(
          (m) => !m.to || m.text,
          "to needs text",
        ),
      )
      .default([])
      .describe("Changes the tour deliberately does not explain, and why. A whole file, or one place in it."),
    checked: object({
      at: z.iso.datetime(),
      steps: z.record(id, z.string()),
    })
      .optional()
      .describe("Written by the validator, to notice later that the code behind a step has changed. Do not edit."),
  }).superRefine((tour, ctx) => {
    for (const [name, v] of Object.entries(tour.visuals))
      for (const { path, message } of visualProblems(v)) ctx.addIssue({ code: "custom", path: ["visuals", name, ...path], message });
    const seen = new Set<string>();
    const all = tour.chapters.flatMap((c) => c.steps);
    tour.chapters.forEach((chapter, c) =>
      chapter.steps.forEach((s, i) => {
        const path = ["chapters", c, "steps", i];
        if (seen.has(s.id)) ctx.addIssue({ code: "custom", path: [...path, "id"], message: `"${s.id}" is used twice` });
        seen.add(s.id);
        const needsBefore =
          s.layout.type === "diff" || [s.frame, ...s.focus, ...s.links.map((l) => l.code)].some((f) => f?.side === "before");
        if (s.via) {
          const call = all.find((x) => x.id === s.via);
          const message = !s.frame
            ? "needs a frame to lead into"
            : !call || !seen.has(call.id) || call.id === s.id
              ? `"${s.via}" is not an earlier step`
              : (!call.frame || !call.focus.length) && `${s.via} must have a frame, and the call in its focus`;
          if (message) ctx.addIssue({ code: "custom", path: [...path, "via"], message });
        }
        if (s.links.length && !s.frame && (s.focus.length || s.layout.type === "diff"))
          ctx.addIssue({ code: "custom", path: [...path, "links"], message: "need a frame, or a step without focus" });
        s.links.forEach((l, n) => {
          if (l.step && (l.step === s.id || !all.some((x) => x.id === l.step)))
            ctx.addIssue({ code: "custom", path: [...path, "links", n, "step"], message: `there is no other step "${l.step}"` });
        });
        if (needsBefore && !tour.versions.before)
          ctx.addIssue({ code: "custom", path, message: "shows the code before the change, so versions.before is needed" });
        const { frame } = s;
        if (!frame && s.focus.length > MAX_PLACES)
          ctx.addIssue({ code: "custom", path: [...path, "focus"], message: `has more than ${MAX_PLACES} places. Add a frame to walk through more` });
        if (frame) {
          if (s.layout.type === "diff")
            ctx.addIssue({ code: "custom", path: [...path, "frame"], message: "cannot be shown in a diff" });
          s.focus.forEach((f, n) => {
            if (f.file !== frame.file || f.side !== frame.side)
              ctx.addIssue({ code: "custom", path: [...path, "focus", n], message: `is not in the frame, which shows ${frame.file} ${frame.side} the change` });
            if (!f.symbol && !f.text) ctx.addIssue({ code: "custom", path: [...path, "focus", n], message: "needs symbol or text in a frame" });
          });
          if (s.focus.some((f) => f.note) && !s.focus.every((f) => f.note))
            ctx.addIssue({ code: "custom", path: [...path, "focus"], message: "in a frame, give every place a note, or none" });
        }
        if (s.layout.type === "diff") {
          const { file: after, beforeFile } = s.layout;
          s.focus.forEach((f, n) => {
            const shown = f.side === "before" ? (beforeFile ?? after) : after;
            if (f.file !== shown)
              ctx.addIssue({
                code: "custom",
                path: [...path, "focus", n, "file"],
                message: `is not in the diff, which shows ${shown} on the ${f.side} side`,
              });
          });
        } else if (new Set(s.focus.map((f) => `${f.side}:${f.file}`)).size > (s.visual ? 2 : 3)) {
          const message = s.visual ? "opens more than 2 panes next to a visual" : "opens more than 3 panes at once";
          ctx.addIssue({ code: "custom", path: [...path, "focus"], message });
        }
        if (s.visual) {
          const shown = tour.visuals[s.visual.id];
          if (!shown) {
            ctx.addIssue({ code: "custom", path: [...path, "visual", "id"], message: `there is no visual "${s.visual.id}"` });
            return;
          }
          const ids = visibleIds(shown, s.visual.view);
          for (const h of s.visual.highlight)
            if (!ids.has(h))
              ctx.addIssue({
                code: "custom",
                path: [...path, "visual", "highlight"],
                message: `"${h}" is not in the ${s.visual.view} view of ${s.visual.id}`,
              });
        }
      }),
    );
  });
}

function visualProblems(v: Visual): { path: (string | number)[]; message: string }[] {
  const problems: { path: (string | number)[]; message: string }[] = [];
  const seen = new Set<string>();
  const define = (id: string | undefined, path: (string | number)[]) => {
    if (id === undefined) return;
    if (seen.has(id)) problems.push({ path, message: `"${id}" is used twice` });
    seen.add(id);
  };
  const parts = v.type === "sequence" ? v.participants : v.nodes;
  parts.forEach((p, i) => define(p.id, [v.type === "sequence" ? "participants" : "nodes", i, "id"]));
  const known = new Set(parts.map((p) => p.id));
  const refer = (id: string, path: (string | number)[]) => {
    if (!known.has(id)) problems.push({ path, message: `there is no "${id}"` });
  };
  if (v.type !== "sequence") {
    v.edges.forEach((e, i) => {
      refer(e.from, ["edges", i, "from"]);
      refer(e.to, ["edges", i, "to"]);
    });
    return problems;
  }
  const check = (e: SequenceEvent, path: (string | number)[]): void => {
    if (e.kind === "group") return e.events.forEach((inner, i) => check(inner, [...path, "events", i]));
    if (e.kind === "note") return refer(e.over, [...path, "over"]);
    define(e.id, [...path, "id"]);
    refer(e.from, [...path, "from"]);
    refer(e.to, [...path, "to"]);
  };
  v.events.forEach((e, i) => check(e, ["events", i]));
  return problems;
}

export const isVisible = (part: { change?: Change }, view: View) =>
  !(view === "before" && part.change === "added") && !(view === "after" && part.change === "removed");

/** Everything in a visual that has an id and shows in the view, with its link to code. */
export function visualParts(v: Visual): { id?: string; change?: Change; code?: CodeLink }[] {
  if (v.type !== "sequence") return v.nodes;
  const messages = v.events.flatMap((e) => (e.kind === "group" ? e.events : [e])).filter((e) => e.kind !== "note");
  return [...v.participants, ...messages];
}

function visibleIds(v: Visual, view: View): Set<string | undefined> {
  return new Set(visualParts(v).filter((p) => isVisible(p, view)).map((p) => p.id));
}

/** The side a link opens unless the view asks for another. */
export const linkSide = (part: { change?: Change; code?: CodeLink }): Side =>
  part.code?.side ?? (part.change === "removed" ? "before" : "after");

const loose = makeTour(false);
const strict = makeTour(true);

export type Tour = z.output<typeof loose>;
export type Chapter = Tour["chapters"][number];
export type Step = Chapter["steps"][number];
export type Focus = Step["focus"][number];
export type Side = Focus["side"];
export type Visual = Tour["visuals"][string];
export type Sequence = Extract<Visual, { type: "sequence" }>;
export type Graph = Exclude<Visual, Sequence>;
export type SequenceEvent = Sequence["events"][number];
export type View = NonNullable<Step["visual"]>["view"];
export type Change = Graph["nodes"][number]["change"];
export type CodeLink = NonNullable<Graph["nodes"][number]["code"]>;

export type ParseResult = { tour: Tour; errors?: undefined } | { tour?: undefined; errors: string[] };

export function parseTour(source: string, options: { strict?: boolean } = {}): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(source);
  } catch (e) {
    return { errors: [`Not valid JSON: ${(e as Error).message}`] };
  }
  const result = (options.strict ? strict : loose).safeParse(data);
  if (result.success) return { tour: result.data };
  return { errors: result.error.issues.map((i) => `${i.path.join(".") || "tour"}: ${i.message}`) };
}

export function tourJsonSchema(): object {
  return z.toJSONSchema(strict, { io: "input" });
}
