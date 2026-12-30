import { randomBytes } from "node:crypto";
import MarkdownIt from "markdown-it";
import { drawVisual, inFlow, partsOf, pathOf, VISUAL_CSS, type Change, type CodeLink, type Staleness, type Step, type Tour } from "../../core/src/index.js";
import type { Entry } from "./library.js";

// Tours may come from someone else's repository: raw HTML stays off and only our script may run.
const markdown = new MarkdownIt({ html: false, linkify: false }).disable("image");
const escape = markdown.utils.escapeHtml;

function documentHtml(style: string, body: string, script = ""): string {
  const nonce = randomBytes(16).toString("hex");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'">
<style nonce="${nonce}">${style}</style>
</head>
<body>
${body}
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
document.addEventListener("click", (e) => {
  const target = e.target.closest("[data-message]");
  if (target) vscode.postMessage(JSON.parse(target.dataset.message));
});
document.addEventListener("keydown", (e) => {
  // Drawn shapes are not real buttons, so Enter and Space need help.
  if ((e.key !== "Enter" && e.key !== " ") || !e.target.matches("g[data-message]")) return;
  e.preventDefault();
  vscode.postMessage(JSON.parse(e.target.dataset.message));
});
document.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
${script}
</script>
</body>
</html>`;
}

const message = (value: unknown) => `data-message="${escape(JSON.stringify(value))}"`;

const BUTTONS = `
button { font: inherit; cursor: pointer; border: 1px solid var(--vscode-button-border, transparent); border-radius: 3px; padding: 4px 12px; color: var(--vscode-button-secondaryForeground); background: var(--vscode-button-secondaryBackground); }
button:hover { background: var(--vscode-button-secondaryHoverBackground); }
button.primary { color: var(--vscode-button-foreground); background: var(--vscode-button-background); }
button.primary:hover { background: var(--vscode-button-hoverBackground); }
button:disabled { opacity: .45; cursor: default; }
button:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 1px; }`;

const VISUAL_STYLE = `${VISUAL_CSS}
:root {
  --cx-font: var(--vscode-font-family);
  --cx-text: var(--vscode-editor-foreground);
  --cx-muted: var(--vscode-descriptionForeground);
  --cx-background: var(--vscode-editor-background);
  --cx-surface: var(--vscode-editorWidget-background);
  --cx-line: color-mix(in srgb, var(--vscode-editor-foreground) 55%, var(--vscode-editor-background));
  --cx-added: var(--vscode-charts-green, #2ea043);
  --cx-removed: var(--vscode-charts-red, #e5534b);
  --cx-changed: var(--vscode-charts-orange, #d18616);
  --cx-focus: var(--vscode-cexplainer-focusBorder, #4da3ff);
  --cx-focus-surface: color-mix(in srgb, var(--cx-focus) 16%, var(--vscode-editor-background));
}
figure { margin: 24px 0 0; }
figcaption { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin-bottom: 10px; }
figcaption strong { font-size: 1.05em; }
.view-name { font-size: .85em; padding: 1px 7px; border: 1px solid var(--cx-line); border-radius: 3px; }
.zoom { margin-left: auto; display: flex; gap: 4px; }
.zoom button { padding: 2px 9px; }
.canvas { overflow: auto; }
.canvas svg { margin: 0 auto; }
.hint { color: var(--vscode-descriptionForeground); font-size: .9em; margin: 8px 0 0; }`;

// Starts as large as fits, but never larger than drawn and never too small to read.
const ZOOM = `
const canvas = document.querySelector(".canvas");
if (canvas) {
  const svg = canvas.querySelector("svg");
  const [, , width, height] = svg.getAttribute("viewBox").split(" ").map(Number);
  let scale;
  const set = (value) => {
    scale = Math.min(3, Math.max(0.3, value));
    svg.setAttribute("width", width * scale);
    svg.setAttribute("height", height * scale);
  };
  const fit = () => set(Math.min(1, Math.max(0.6, canvas.clientWidth / width)));
  let fitted = true;
  // Under a text, scrolling to the highlight would hide the words that introduce it.
  const showFocus = () => !document.querySelector(".text") && svg.querySelector(".focus")?.scrollIntoView({ block: "nearest", inline: "center" });
  fit();
  showFocus();
  new ResizeObserver(() => { if (fitted) { fit(); showFocus(); } }).observe(canvas);
  document.querySelector(".zoom").addEventListener("click", (e) => {
    const by = e.target.dataset.zoom;
    if (!by) return;
    fitted = by === "fit";
    if (fitted) fit(); else set(scale * Number(by));
  });
}`;

/** For a step in a frame: its parts, as narrow as the room beside the code. */
const FRAME_STYLE = `
body { padding: 16px 16px 0; }
h1 { font-size: 1.4em; margin-bottom: 12px; }
nav.text { position: sticky; bottom: 0; margin-top: 16px; padding: 10px 0; background: var(--vscode-editor-background); }`;

/** Where the reader is, and what they can pick. */
const PARTS_STYLE = `
.path { display: flex; flex-wrap: wrap; list-style: none; margin: 10px 0 0; padding: 0; font-family: var(--vscode-editor-font-family); font-size: .92em; }
.path li:not(:last-child)::after { content: "›"; margin: 0 7px; color: var(--vscode-descriptionForeground); }
.path [aria-current] { font-weight: 600; }
.crumb { border: 0; padding: 0; color: var(--vscode-textLink-foreground); background: none; }
.crumb:hover { background: none; text-decoration: underline; }
.links p { margin: 2px 0 0; }
.parts { list-style: none; margin: 16px -8px 0; padding: 0; }
.parts > li { display: flex; gap: 10px; padding: 8px; border-left: 3px solid transparent; cursor: pointer; scroll-margin: 16px 0 64px; }
.parts > li:hover { background: var(--vscode-list-hoverBackground); }
.parts > li[aria-current] { border-left-color: var(--vscode-cexplainer-focusBorder); background: var(--vscode-cexplainer-focusBackground); }
.parts > li > div { min-width: 0; flex: 1; }
.parts > li > div > :first-child { margin-top: 0; }
.parts > li > div > :last-child { margin-bottom: 0; }
.part { flex: none; width: 22px; height: 22px; padding: 0; border-radius: 50%; font-size: .85em; font-variant-numeric: tabular-nums; }`;

export interface Page {
  tour: Tour;
  step: Step;
  part: number;
  position: string;
  first: boolean;
  last: boolean;
  problems: string[];
  /** False when the explanation is shown beside code, and this page only holds the visual. */
  withBody: boolean;
  changed: boolean;
  back?: string;
}

export type PageMessage = "next" | "previous" | "ready" | "back" | { part: number } | { link: number } | { step: string } | { open: CodeLink; change?: Change };

const VIEW_NAMES = { before: "Before the change", after: "After the change", both: "" };

function visualHtml({ tour, step }: Page): string {
  const visual = step.visual && tour.visuals[step.visual.id];
  if (!visual) return "";
  const { view, highlight } = step.visual!;
  const drawing = drawVisual(visual, { view, highlight, link: (open, change) => message({ open, change }) });
  const name = VIEW_NAMES[view];
  return `<figure>
<figcaption><strong>${escape(visual.title)}</strong>${name ? `<span class="view-name">${name}</span>` : ""}
<span class="zoom"><button data-zoom="0.8" aria-label="Zoom out">−</button><button data-zoom="fit">Fit</button><button data-zoom="1.25" aria-label="Zoom in">+</button></span></figcaption>
<div class="canvas">${drawing}</div>
${drawing.includes("data-message") ? `<p class="hint">Select a part to open its code.</p>` : ""}
</figure>`;
}

type Place = Pick<Page, "tour" | "step" | "part" | "position" | "first" | "last">;

/** Where the reader is, for a page that is already open. */
export function placeOf({ tour, step, part, position, first, last }: Place) {
  const parts = partsOf(step).length;
  const at = [tour.title, position, part && parts > 1 ? `part ${part} of ${parts}` : ""].filter(Boolean).join(" · ");
  return { part, at, first, last };
}

/** Moves the light from part to part without loading the page again. */
const FOLLOW = `
window.addEventListener("message", ({ data }) => {
  for (const item of document.querySelectorAll("[data-part], [data-link]")) {
    // Only one light at a time: a link takes it from the part.
    const isLit = item.dataset.link ? Number(item.dataset.link) === data.link : !data.link && Number(item.dataset.part) === data.part;
    if (!isLit) { item.removeAttribute("aria-current"); continue; }
    item.setAttribute("aria-current", "true");
    item.scrollIntoView({ block: "nearest" });
  }
  if (!data.part && !data.link) scrollTo(0, 0);
  document.querySelector(".position").textContent = data.at;
  document.querySelector("[data-go=previous]").disabled = data.first;
  document.querySelector("[data-go=next]").disabled = data.last;
});
vscode.postMessage("ready");`;

function partsHtml({ step, part }: Page): string {
  const items = partsOf(step).map(
    (p, i) => `<li data-part="${i + 1}" ${i + 1 === part ? 'aria-current="true"' : ""} ${message({ part: i + 1 })}>
<button class="part" aria-label="Show part ${i + 1} in the code">${i + 1}</button><div>${markdown.render(p.note!)}</div></li>`,
  );
  return items.length ? `<ol class="parts">${items.join("")}</ol>` : "";
}

function linksHtml({ step }: Page): string {
  const items = step.links.map(
    ({ label, note, step: to }, i) => `<li data-link="${i + 1}" ${message({ link: i + 1 })}>
<button class="part" aria-label="${escape(`${label}: ${to ? "go to its step" : "show its code"}`)}">${to ? "→" : "›"}</button><div><strong>${escape(label)}</strong>${note ? markdown.render(note) : ""}</div></li>`,
  );
  return items.length ? `<ul class="parts links">${items.join("")}</ul>` : "";
}

/** The calls that lead here. Each is a way back to where it was made. */
function pathHtml({ tour, step }: Page): string {
  const path = pathOf(tour, step);
  if (path.length < 2 && !inFlow(tour, step)) return "";
  const crumbs = path.map(({ label, step: to }) =>
    to ? `<li><button class="crumb" title="Go back to this call" ${message({ step: to })}>${escape(label)}</button></li>` : `<li aria-current="location">${escape(label)}</li>`,
  );
  return crumbs.length ? `<nav aria-label="Calls that lead here"><ol class="path">${crumbs.join("")}</ol></nav>` : "";
}

/** What a step shows outside the code: its text, its visual, or both. */
export function pageHtml(page: Page): string {
  const { step, first, last, problems, withBody, changed } = page;
  const notice = problems.length
    ? `<div class="notice" role="status"><strong>This step no longer matches the code.</strong>${problems.map((p) => `<div>${escape(p)}</div>`).join("")}</div>`
    : changed
      ? `<div class="notice" role="status"><strong>${CHANGED}</strong> Read what follows with care.</div>`
      : "";
  const framed = !!step.frame;
  const follows = framed || step.links.length > 0;
  const text = `<div class="position">${escape(placeOf(page).at)}</div>
${pathHtml(page)}
<h1>${escape(step.title)}</h1>
${notice}
${markdown.render(step.body)}
${partsHtml(page)}
${linksHtml(page)}`;
  return documentHtml(
    `${BUTTONS}
body { padding: ${withBody ? "32px 24px 48px" : "0 16px 24px"}; font-size: 14px; line-height: 1.6; }
.text { max-width: 46em; margin: 0 auto; }
h1 { font-size: 1.7em; line-height: 1.25; margin: 4px 0 20px; }
.position { color: var(--vscode-descriptionForeground); }
.notice { border-left: 3px solid var(--vscode-editorWarning-foreground); padding: 8px 14px; margin: 0 0 20px; background: var(--vscode-textBlockQuote-background); }
code, pre { font-family: var(--vscode-editor-font-family); font-size: .92em; }
pre { padding: 12px; overflow-x: auto; background: var(--vscode-textCodeBlock-background); }
table { border-collapse: collapse; display: block; overflow-x: auto; }
th, td { text-align: left; vertical-align: top; padding: 6px 12px; border-bottom: 1px solid var(--vscode-widget-border, var(--vscode-editorWidget-border)); }
nav.text { display: flex; gap: 8px; margin-top: 32px; }
.back { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
${follows ? PARTS_STYLE : ""}
${framed ? FRAME_STYLE : ""}
${VISUAL_STYLE}`,
    `<main>
${withBody ? `<div class="text">${text}</div>` : ""}
${visualHtml(page)}
${withBody ? `<nav class="text"><button data-go="previous" ${message("previous")} ${first ? "disabled" : ""}>Previous</button><button data-go="next" class="primary" ${message("next")} ${last ? "disabled" : ""}>Next</button>${page.back ? `<button class="back" ${message("back")}>← Back to ${escape(page.back)}</button>` : ""}</nav>` : ""}
</main>`,
    withBody ? `${ZOOM}${FOLLOW}` : ZOOM,
  );
}

export interface BookState {
  tour: Tour;
  current: Step;
  steps: Step[];
  essentials: boolean;
  hasPrevious: boolean;
  hasNext: boolean;
  back?: string;
}

export type BookMessage = "start" | "next" | "previous" | "essentials" | "install" | "tours" | "back" | "return" | { step: string } | { tour: string };

export const CHANGED = "This code has changed since the explanation was written.";

const BOOK_STYLE = `${BUTTONS}
body { padding: 0 12px 20px; }
h2 { font-size: 1.15em; line-height: 1.35; margin: 8px 0 4px; }
h3 { font-size: .85em; font-weight: 600; margin: 18px 0 4px; color: var(--vscode-descriptionForeground); }
p { margin: 8px 0; line-height: 1.45; }
.muted { color: var(--vscode-descriptionForeground); }
.controls { display: flex; gap: 6px; margin: 10px 0; }
.controls button { flex: 1; }
ol, ul { list-style: none; margin: 0; padding: 0; }
.row { display: flex; gap: 8px; width: 100%; text-align: left; border: 0; padding: 5px 8px; color: var(--vscode-foreground); background: none; line-height: 1.4; }
.row:hover { background: var(--vscode-list-hoverBackground); }
.row[aria-current] { color: var(--vscode-list-activeSelectionForeground); background: var(--vscode-list-activeSelectionBackground); }
.number { min-width: 1.4em; text-align: right; opacity: .7; font-variant-numeric: tabular-nums; }
.wide { width: 100%; margin-top: 8px; }
.link { border: 0; padding: 2px 0; text-align: left; margin-top: 6px; color: var(--vscode-textLink-foreground); background: none; }
.link:hover { background: none; text-decoration: underline; }
.badge { font-size: .85em; padding: 1px 6px; border-radius: 8px; color: var(--vscode-badge-foreground); background: var(--vscode-badge-background); }
.tour { display: block; padding: 8px; margin-top: 2px; }
.tour strong { font-weight: 600; }
.tour small { display: block; font-size: .92em; opacity: .8; }
.stale { border-left: 3px solid var(--vscode-editorWarning-foreground); padding-left: 7px; }
.tour .stale { display: block; font-size: .92em; margin-top: 3px; }
details.stale { margin: 10px 0; line-height: 1.45; }
details.stale summary { cursor: pointer; }
.mark { font-size: .85em; white-space: nowrap; padding: 0 5px; border: 1px solid var(--vscode-editorWarning-foreground); border-radius: 3px; }
li.minor { margin: 6px 0; line-height: 1.4; overflow-wrap: anywhere; }`;

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** How a tour differs from the code now, most serious first. Empty when it is up to date. */
export function describeStaleness({ problem, missing, changed, unexplained }: Staleness): string[] {
  return [
    problem ? `Cannot be compared with your code: ${problem}` : "",
    missing.length ? `${plural(missing.length, "step points", "steps point")} at code that is gone` : "",
    changed.length ? `${plural(changed.length, "step explains", "steps explain")} code that has changed` : "",
    unexplained.length ? `Newer changes in ${plural(unexplained.length, "file", "files")} are not in this tour` : "",
  ].filter(Boolean);
}

function age(time: number, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - time) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return plural(Math.floor(minutes / 60), "hour ago", "hours ago");
  const days = Math.floor(minutes / (24 * 60));
  return days < 30 ? plural(days, "day ago", "days ago") : new Date(time).toLocaleDateString();
}

/** Every tour of the project, with the reader's place in it. */
export function toursHtml(entries: Entry[], playing: { key: string; title: string } | undefined): string {
  const items = entries.map((e) => {
    const current = e.key === playing?.key;
    const place = current ? `Playing · ${e.progress}` : e.progress;
    const stale = e.staleness ? describeStaleness(e.staleness) : [];
    return `<li><button class="row tour" title="${escape(e.path)}" ${current ? 'aria-current="true"' : ""} ${message({ tour: e.key })}>
<strong>${escape(e.title)}</strong>${e.isNew && !current ? ` <span class="badge">New</span>` : ""}
<small>${escape(place)} · ${age(e.time)}</small>
${stale.length ? `<span class="stale">${stale.map(escape).join("<br>")}</span>` : ""}</button></li>`;
  });
  const back = playing ? `<button class="link" ${message("back")}>← Back to ${escape(playing.title)}</button>` : "";
  const empty = `<p>No tours here yet. Install the instructions, then ask your coding agent to explain its changes.</p><button class="primary wide" ${message("install")}>Install agent instructions</button>`;
  return documentHtml(BOOK_STYLE, `${back}<h2>Tours</h2>${items.length ? `<ul>${items.join("")}</ul>` : empty}`);
}

export function bookHtml(state: BookState, staleness: Staleness | undefined, tours: { count: number; fresh: number }): string {
  const { tour, steps, current, essentials } = state;
  const at = steps.indexOf(current);
  const mark = (id: string) => {
    const text = staleness?.missing.includes(id) ? "Code gone" : staleness?.changed.includes(id) ? "Code changed" : "";
    return text && ` <span class="mark">${text}</span>`;
  };
  const chapters = tour.chapters
    .map((chapter) => {
      const shown = chapter.steps.filter((s) => steps.includes(s));
      if (!shown.length) return "";
      const items = shown.map(
        (s) =>
          `<li><button class="row" ${s === current ? 'aria-current="step"' : ""} ${message({ step: s.id })}><span class="number">${steps.indexOf(s) + 1}</span><span>${escape(s.title)}${mark(s.id)}</span></button></li>`,
      );
      return `<h3>${escape(chapter.title)}</h3><ol>${items.join("")}</ol>`;
    })
    .join("");
  const hasOptional = tour.chapters.some((c) => c.steps.some((s) => s.optional));
  const minor = tour.minor.map((m) => `<li class="minor"><code>${escape(m.file)}</code>${m.symbol || m.text ? ` at <code>${escape((m.symbol ?? m.text)!.trim().split("\n")[0]!)}</code>` : ""}<br><span class="muted">${escape(m.reason)}</span></li>`);
  const stale = staleness ? describeStaleness(staleness) : [];
  const files = staleness?.unexplained.slice(0, 20).map((f) => `<li class="minor"><code>${escape(f)}</code></li>`) ?? [];
  const more = (staleness?.unexplained.length ?? 0) - files.length;
  const allTours = `<button class="link" ${message("tours")}>All tours</button>${tours.fresh ? ` <span class="badge">${tours.fresh} new</span>` : ""}`;
  return documentHtml(
    BOOK_STYLE,
    `${tours.count > 1 ? allTours : ""}
<h2>${escape(tour.title)}</h2>
<div class="muted">Step ${at + 1} of ${steps.length}</div>
<div class="controls">
<button ${message("previous")} ${state.hasPrevious ? "" : "disabled"}>Previous</button>
<button class="primary" ${message("next")} ${state.hasNext ? "" : "disabled"}>Next</button>
</div>
${state.back ? `<button class="wide" ${message("return")}>← Back to ${escape(state.back)}</button>` : ""}
${hasOptional ? `<button class="wide" ${message("essentials")}>${essentials ? "Show every step" : "Just the essentials"}</button>` : ""}
${stale.length ? `<details class="stale"><summary>The code has moved on</summary>${stale.map((s) => `<div>${escape(s)}.</div>`).join("")}${files.length ? `<ul>${files.join("")}${more > 0 ? `<li class="muted">and ${more} more</li>` : ""}</ul>` : ""}<p>Ask your agent to update this tour.</p></details>` : ""}
${chapters}
${minor.length ? `<h3>Changed, not explained</h3><ul>${minor.join("")}</ul>` : ""}`,
  );
}
