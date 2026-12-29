import { z } from "zod";

/** Folder, relative to the project root, that holds tours. */
export const TOUR_DIR = ".cexplainer";
export const TOUR_SUFFIX = ".tour.json";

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

  const focus = object({
    file,
    side: z.enum(["before", "after"]).default("after").describe("Which version of the file to show."),
    symbol: nonBlank
      .optional()
      .describe("Declaration to select, e.g. charge or Gateway.charge. With text, limits the search to it."),
    text: nonBlank.optional().describe("Code to select, quoted exactly from the file. May span lines."),
    to: nonBlank.optional().describe("Extends the selection from text up to and including this code."),
    occurrence: z.number().int().min(1).optional().describe("Which match to use when there are several, from 1."),
    note: nonBlank.optional().describe("Short Markdown note shown at this place."),
  }).refine((f) => !f.to || f.text, "to needs text");

  const step = object({
    id: z.string().regex(/^[\w-]+$/, "may hold only letters, digits, - and _"),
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
    focus: z
      .array(focus)
      .max(6)
      .default([])
      .describe("Places to highlight. The body is shown at the first. None makes a full-page text step."),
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
    chapters: z.array(object({ title: nonBlank, steps: z.array(step).min(1) })).min(1),
    minor: z
      .array(object({ file, reason: nonBlank }))
      .default([])
      .describe("Changed files the tour deliberately does not explain, and why."),
  }).superRefine((tour, ctx) => {
    const seen = new Set<string>();
    tour.chapters.forEach((chapter, c) =>
      chapter.steps.forEach((s, i) => {
        const path = ["chapters", c, "steps", i];
        if (seen.has(s.id)) ctx.addIssue({ code: "custom", path: [...path, "id"], message: `"${s.id}" is used twice` });
        seen.add(s.id);
        const needsBefore = s.layout.type === "diff" || s.focus.some((f) => f.side === "before");
        if (needsBefore && !tour.versions.before)
          ctx.addIssue({ code: "custom", path, message: "shows the code before the change, so versions.before is needed" });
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
        } else if (new Set(s.focus.map((f) => `${f.side}:${f.file}`)).size > 3) {
          ctx.addIssue({ code: "custom", path: [...path, "focus"], message: "opens more than 3 panes at once" });
        }
      }),
    );
  });
}

const loose = makeTour(false);
const strict = makeTour(true);

export type Tour = z.output<typeof loose>;
export type Chapter = Tour["chapters"][number];
export type Step = Chapter["steps"][number];
export type Focus = Step["focus"][number];
export type Side = Focus["side"];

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
