import * as vscode from "vscode";
import { carryLine, dimmed, linkSide, locate, locateNear, partAt, partsOf, scrollFor, type Focus, type Range, type Span, type Step, type Tour } from "../../core/src/index.js";
import { diffUri, sideExists, sideUri } from "./documents.js";
import { CHANGED, pageHtml, placeOf, type PageMessage } from "./html.js";

export interface Scene {
  root: vscode.Uri;
  tour: Tour;
  step: Step;
  /** The part of the step's frame that is lit, from 1. 0 lights the whole frame. */
  part: number;
  /** For example "3/12". */
  position: string;
  first: boolean;
  last: boolean;
  /** The step's code is no longer what it was when the tour was checked. */
  changed: boolean;
  /** Title of the step the reader came from when they followed a link or the path. */
  back?: string;
}

/** What the reader does on stage, for the player to act on. */
export interface Reader {
  /** Picks a part, either in the code or on the page beside it. */
  onPart(part: number, inCode: boolean): void;
  /** Follows a link or the path to another step. */
  onStep(id: string): void;
  onBack(): void;
  /** Asks for the current step to be set up again. */
  onShow(): void;
}

interface Place {
  uri: vscode.Uri;
  range: vscode.Range;
  focus: Focus;
}

/** The block that stands still while its parts light up, and where those parts are. */
interface Frame {
  uri: vscode.Uri;
  range: vscode.Range;
  parts: vscode.Range[];
  /** What is lit when no part or link is. */
  places: Place[];
}

/** Where an explanation opens, and what it says. The first of a step is the main one. */
interface Note {
  uri: vscode.Uri;
  line: number;
  markdown: string;
}

/** Beyond this, an explanation below the block could be off screen, so it goes below the first line. */
const TALL_BLOCK = 16;

/**
 * Sets up the editor for one step. Every step describes its whole scene, so
 * any step can follow any other, and what an earlier step opened is cleared.
 */
export class Stage implements vscode.Disposable {
  private readonly comments = vscode.comments.createCommentController("cexplainer", "cexplainer");
  private readonly highlight = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    backgroundColor: new vscode.ThemeColor("cexplainer.focusBackground"),
    borderColor: new vscode.ThemeColor("cexplainer.focusBorder"),
    borderStyle: "solid",
    borderWidth: "0 0 0 3px",
    overviewRulerColor: new vscode.ThemeColor("cexplainer.focusBorder"),
  });
  private readonly emphasis = vscode.window.createTextEditorDecorationType({
    backgroundColor: new vscode.ThemeColor("editor.findMatchHighlightBackground"),
    borderRadius: "2px",
  });
  private readonly framed = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    borderColor: new vscode.ThemeColor("cexplainer.frameBorder"),
    borderStyle: "solid",
    borderWidth: "0 0 0 3px",
  });
  private readonly dimmedOutside = vscode.window.createTextEditorDecorationType({ opacity: "0.4" });
  private readonly dimmedInside = vscode.window.createTextEditorDecorationType({ opacity: "0.65" });
  /** Part numbers for the gutter, made when first needed. */
  private readonly numbers: vscode.TextEditorDecorationType[] = [];
  private readonly listeners = [
    vscode.window.onDidChangeVisibleTextEditors(() => this.paint()),
    vscode.window.onDidChangeActiveColorTheme(() => this.paint()),
    vscode.window.onDidChangeTextEditorSelection((e) => this.pointed(e)),
  ];
  private threads: vscode.CommentThread[] = [];
  private places: Place[] = [];
  private frame: Frame | undefined;
  private scene: Scene | undefined;
  private page: vscode.WebviewPanel | undefined;
  /** Every tab the tour has asked for. */
  private readonly toured = new Set<string>();
  /** Tabs that were open before the tour, which it must leave alone. */
  private readonly userTabs = new Set(allTabs().map(tabKey));

  /** The step on stage whose code could not be found, so that it has no parts to walk through. */
  private broken: Step | undefined;
  /** The link whose code is lit, from 1. 0 for none. */
  private link = 0;

  constructor(private readonly reader: Reader) {}

  isBroken(step: Step): boolean {
    return this.broken === step;
  }

  /** Shows a step. isCurrent turns false when the reader has already moved on. */
  async show(scene: Scene, isCurrent: () => boolean): Promise<void> {
    const { root, tour, step } = scene;
    const problems: string[] = [];
    const places: Place[] = [];
    const around = step.frame && (await this.find(root, tour, step.frame));
    if (typeof around === "string") problems.push(around);
    else
      for (const focus of step.focus) {
        const place = await this.find(root, tour, focus, around?.range);
        if (typeof place === "string") problems.push(place);
        else places.push(place);
      }
    if (!isCurrent()) return;
    const frame: Frame | undefined =
      typeof around === "object" && !problems.length
        ? { uri: around.uri, range: around.range, ...(partsOf(step).length ? { parts: places.map((p) => p.range), places: [] } : { parts: [], places }) }
        : undefined;
    // Sizes the reader gave the panes last from one frame to the next.
    const arranged = !!this.frame && !!frame && vscode.window.tabGroups.all.length > 1;
    this.clear();

    let notes = notesBesideCode(step, places);
    const opened = new Set<string>();
    const open = (key: string) => {
      opened.add(key);
      this.toured.add(key);
    };
    if (step.layout.type === "diff") {
      if (step.visual) await arrangeGroups(2, "columns");
      const { file, beforeFile = file } = step.layout;
      const before = await diffUri(root, tour, "before", beforeFile);
      const after = await diffUri(root, tour, "after", file);
      if (!isCurrent()) return;
      notes = await notesInDiff(step, places, before, after);
      if (!isCurrent()) return;
      const line = notes[0]!.line;
      const title = `${file.split("/").at(-1)} (before ↔ after)`;
      await vscode.commands.executeCommand("vscode.diff", before, after, title, {
        viewColumn: vscode.ViewColumn.One,
        preview: false,
        // Without this, VS Code scrolls to the first change once it has compared the files.
        selection: new vscode.Range(line, 0, line, 0),
      });
      open(`${before}|${after}@1`);
    } else if (frame) {
      if (!arranged) await arrangeGroups(2, "columns", [0.58, 0.42]);
      if (!isCurrent()) return;
      // Known before the file opens, so that it is dimmed from the first moment.
      this.places = frame.places;
      this.frame = frame;
      await vscode.window.showTextDocument(frame.uri, {
        viewColumn: vscode.ViewColumn.One,
        preview: false,
        // Without this, the top of the file would flash by first.
        ...(this.frameEditor() ? {} : { selection: this.openingAt(frame, scene.part) }),
      });
      open(`${frame.uri}@1`);
    } else {
      const uris = [...new Map(places.map((p) => [p.uri.toString(), p.uri])).values()];
      const panes = uris.length + (step.visual && uris.length ? 1 : 0);
      if (panes > 1) await arrangeGroups(panes, step.layout.arrange);
      // Last to first, which leaves the main place active.
      for (const [i, uri] of [...uris.entries()].reverse()) {
        if (!isCurrent()) return;
        await vscode.window.showTextDocument(uri, { viewColumn: i + 1, preview: false });
        open(`${uri}@${i + 1}`);
      }
    }
    if (!isCurrent()) return;

    this.places = places;
    this.frame = frame;
    this.broken = problems.length ? step : undefined;
    this.scene = scene;
    if (frame) {
      // Nothing opens between the lines, so the code does not move.
      this.openPage(scene, problems, true, 1);
      this.light(scene);
      await this.closeTabs((key) => !opened.has(key));
      return;
    }
    const beside = notes.length > 0 && problems.length === 0;
    if (beside && scene.changed) notes[0]!.markdown = `**${CHANGED}** Read what follows with care.\n\n${notes[0]!.markdown}`;
    if (beside) notes.forEach((note, i) => this.explain(note, i === 0 ? `${scene.position} · ${step.title}` : "Note", i === 0));
    if (!beside || step.visual) this.openPage(scene, problems, !beside, opened.size);
    else this.closePage();
    this.paint();
    this.reveal(step.layout.type === "diff" ? notes.slice(0, 1) : []);
    await this.closeTabs((key) => !opened.has(key));
  }

  /**
   * Moves the light to a part of the step that is already on stage, and leaves
   * everything else as it is. Returns false when the scene must be set up first.
   */
  move(scene: Scene, byPointing: boolean): boolean {
    if (!this.frame || !this.page || this.scene?.step !== scene.step || !this.frameEditor()) return false;
    this.scene = scene;
    this.light(scene, byPointing);
    this.tellPage();
    return true;
  }

  /** Where to open a file so that its frame needs no further scrolling: editors put this line in the middle. */
  private openingAt({ range, parts, places }: Frame, part: number): vscode.Range {
    const height = Math.max(0, ...vscode.window.visibleTextEditors.map((e) => linesIn(shownLines(e))));
    const { startLine, endLine } = span(range);
    const lit = parts[part - 1] ?? places[0]?.range ?? range;
    const line = endLine - startLine + 5 < height ? Math.floor((startLine + endLine) / 2) : lit.start.line;
    return new vscode.Range(line, 0, line, 0);
  }

  private frameEditor(): vscode.TextEditor | undefined {
    return vscode.window.visibleTextEditors.find((e) => e.document.uri.toString() === this.frame?.uri.toString());
  }

  /** Lights a part of the frame, or all of it. Code the reader pointed at is already in view, so it stays put. */
  private light({ part, step }: Scene, byPointing = false): void {
    const { frame } = this;
    if (!frame) return;
    this.link = 0;
    const range = frame.parts[part - 1];
    this.places = range ? [{ uri: frame.uri, range, focus: partsOf(step)[part - 1]! }] : frame.places;
    this.paint();
    if (!byPointing) this.scrollTo(this.places[0]?.range ?? frame.range, frame.range);
  }

  /** Brings lit lines of the frame's file into view, if they are not. */
  private scrollTo(lit: vscode.Range, around: vscode.Range): void {
    const editor = this.frameEditor();
    if (!editor) return;
    const start = new vscode.Position(lit.start.line, 0);
    editor.selection = new vscode.Selection(start, start);
    const line = scrollFor(shownLines(editor), span(around), span(lit));
    if (line !== undefined) editor.revealRange(new vscode.Range(line, 0, line, 0), vscode.TextEditorRevealType.AtTop);
  }

  /** Follows a link: to its step, or to its code, which stays beside the text. Selecting it again returns. */
  private async followLink(n: number): Promise<void> {
    const { scene, frame } = this;
    const link = scene?.step.links[n - 1];
    if (!scene || !link) return;
    if (link.step) return this.reader.onStep(link.step);
    if (n === this.link) {
      if (!this.move(scene, false)) this.reader.onShow();
      return;
    }
    const { root, tour, step } = scene;
    const code = link.code!;
    const isNear = step.frame?.file === code.file && step.frame.side === code.side;
    const place = await this.find(root, tour, code, isNear ? frame?.range : undefined, locateNear);
    if (this.scene !== scene) return;
    if (typeof place === "string") {
      void vscode.window.showWarningMessage(place);
      return;
    }
    this.link = n;
    if (frame && this.frameEditor() && place.uri.toString() === frame.uri.toString()) {
      this.places = [place];
      this.paint();
      this.scrollTo(place.range, frame.range.contains(place.range) ? frame.range : place.range);
    } else {
      await this.openBeside(place);
    }
    this.tellPage();
  }

  /** The reader put the cursor somewhere. Moves of our own have no such kind. */
  private pointed({ textEditor, kind, selections }: vscode.TextEditorSelectionChangeEvent): void {
    const { Mouse, Keyboard } = vscode.TextEditorSelectionChangeKind;
    const { frame, scene } = this;
    if (!frame || !scene || (kind !== Mouse && kind !== Keyboard)) return;
    if (textEditor.document.uri.toString() !== frame.uri.toString()) return;
    const part = partAt(frame.parts.map(span), selections[0]!.active.line);
    if (part && (part !== scene.part || this.link)) this.reader.onPart(part, true);
  }

  /** Corrects what the page says about the reader's place, once the stage knows that a step is broken. */
  relocate(scene: Scene): void {
    if (this.scene?.step !== scene.step) return;
    this.scene = scene;
    this.tellPage();
  }

  /** Tells the page where the reader is, without loading it again. */
  private tellPage(): void {
    if (this.scene) void this.page?.webview.postMessage({ ...placeOf(this.scene), link: this.link });
  }

  private async find(root: vscode.Uri, tour: Tour, focus: Focus, within?: vscode.Range, look = locate): Promise<Place | string> {
    try {
      if (!(await sideExists(root, tour, focus.side, focus.file)))
        return `${focus.file} does not exist ${focus.side} the change.`;
      const uri = sideUri(root, tour, focus.side, focus.file);
      const document = await vscode.workspace.openTextDocument(uri);
      const found = look(document.getText(), focus, within && toCore(within));
      if (found.error !== undefined) return `${found.error} in ${focus.file}.`;
      const { startLine, startChar, endLine, endChar } = found.range;
      return { uri, focus, range: new vscode.Range(startLine, startChar, endLine, endChar) };
    } catch (e) {
      return `Could not open ${focus.file}: ${(e as Error).message}`;
    }
  }

  private explain({ uri, line, markdown }: Note, label: string, main: boolean): void {
    const thread = this.comments.createCommentThread(uri, new vscode.Range(line, 0, line, 0), [
      { body: new vscode.MarkdownString(markdown), mode: vscode.CommentMode.Preview, author: { name: "cexplainer" } },
    ]);
    thread.label = label;
    thread.canReply = false;
    thread.contextValue = main ? "step" : "note";
    thread.collapsibleState = vscode.CommentThreadCollapsibleState.Expanded;
    this.threads.push(thread);
  }

  /** Holds visuals, and the text of steps that have no code or whose code is gone. */
  private openPage(scene: Scene, problems: string[], withBody: boolean, panes: number): void {
    const column = panes + 1;
    if (!this.page) {
      this.page = vscode.window.createWebviewPanel("cexplainer.page", "", { viewColumn: column, preserveFocus: true }, {
        enableScripts: true,
        localResourceRoots: [],
      });
      this.page.onDidDispose(() => (this.page = undefined));
      this.page.webview.onDidReceiveMessage((message: PageMessage) => {
        if (message === "ready") this.tellPage();
        else if (message === "back") this.reader.onBack();
        else if (typeof message !== "object") void vscode.commands.executeCommand(`cexplainer.${message}`);
        else if ("part" in message) this.reader.onPart(message.part, false);
        else if ("link" in message) void this.followLink(message.link);
        else if ("step" in message) this.reader.onStep(message.step);
        else void this.follow(message);
      });
    } else {
      this.page.reveal(column, true);
    }
    const { visual, title } = scene.step;
    this.page.title = (!withBody && visual && scene.tour.visuals[visual.id]?.title) || title;
    this.page.webview.html = pageHtml({ ...scene, part: this.broken ? 0 : scene.part, problems, withBody });
  }

  /** Opens the code behind a part of a visual, next to the visual. */
  private async follow({ open, change }: Extract<PageMessage, { open: unknown }>): Promise<void> {
    const { scene } = this;
    if (!scene) return;
    const { root, tour, step } = scene;
    const declared = linkSide({ code: open, change });
    // In the picture of the old system, a part means its old code, if it had any.
    const sides = step.visual?.view === "before" && tour.versions.before ? (["before", declared] as const) : [declared];
    let place: Place | string = "";
    for (const side of new Set(sides)) {
      place = await this.find(root, tour, { ...open, side });
      if (typeof place !== "string") break;
    }
    if (this.scene !== scene) return;
    if (typeof place === "string") {
      void vscode.window.showWarningMessage(place);
      return;
    }
    this.link = 0;
    await this.openBeside(place);
    this.tellPage();
  }

  /** Opens code next to the page that asked for it. */
  private async openBeside(place: Place): Promise<void> {
    // On a full page the visual sits in the first column, so make room beside it.
    const column = this.page?.viewColumn === vscode.ViewColumn.One ? vscode.ViewColumn.Two : vscode.ViewColumn.One;
    this.toured.add(`${place.uri}@${column}`);
    const { uri } = place;
    this.places = [...this.places.filter((p) => p.uri.toString() !== uri.toString()), place];
    const line = new vscode.Position(place.range.start.line, 0);
    const editor = await vscode.window.showTextDocument(uri, { viewColumn: column, preview: false });
    editor.selection = new vscode.Selection(line, line);
    editor.revealRange(new vscode.Range(line, line), vscode.TextEditorRevealType.InCenter);
    this.paint();
  }

  private closePage(): void {
    this.page?.dispose();
    this.page = undefined;
  }

  private paint(): void {
    for (const editor of vscode.window.visibleTextEditors) {
      const here = this.places.filter((p) => !p.range.isEmpty && p.uri.toString() === editor.document.uri.toString());
      editor.setDecorations(this.highlight, here.map((p) => p.range));
      const excerpts = here.filter((p) => {
        const line = p.range.isSingleLine ? editor.document.lineAt(p.range.start.line).text.trim() : "";
        return line.length > p.range.end.character - p.range.start.character;
      });
      editor.setDecorations(this.emphasis, excerpts.map((p) => p.range));
      this.paintFrame(editor, here.map((p) => span(p.range)));
    }
  }

  private paintFrame(editor: vscode.TextEditor, lit: Span[]): void {
    const frame = editor.document.uri.toString() === this.frame?.uri.toString() ? this.frame : undefined;
    const lines = ({ startLine, endLine }: Span) => new vscode.Range(startLine, 0, endLine, editor.document.lineAt(endLine).text.length);
    const { outside, inside } = frame
      ? dimmed(editor.document.lineCount, span(frame.range), lit.length ? lit : [span(frame.range)])
      : { outside: [], inside: [] };
    // High contrast themes are for readers who need every bit of it.
    const { HighContrast, HighContrastLight } = vscode.ColorThemeKind;
    const dims = ![HighContrast, HighContrastLight].includes(vscode.window.activeColorTheme.kind);
    editor.setDecorations(this.dimmedOutside, dims ? outside.map(lines) : []);
    editor.setDecorations(this.dimmedInside, dims ? inside.map(lines) : []);
    editor.setDecorations(this.framed, frame && !lit.length ? [frame.range] : inside.map(lines));
    const parts = frame?.parts ?? [];
    while (this.numbers.length < parts.length) this.numbers.push(numberMark(this.numbers.length + 1));
    this.numbers.forEach((mark, i) => {
      const line = parts[i]?.start.line;
      editor.setDecorations(mark, line === undefined ? [] : [new vscode.Range(line, 0, line, 0)]);
    });
  }

  /** Scrolls each pane to its first highlight, or to the given notes instead. */
  private reveal(notes: Note[]): void {
    const targets = notes.length
      ? notes.map(({ uri, line }) => ({ uri, line, tall: false }))
      : this.places.map(({ uri, range }) => ({ uri, line: range.start.line, tall: isTall(range) }));
    const done = new Set<string>();
    for (const { uri, line, tall } of targets) {
      if (done.has(uri.toString())) continue;
      done.add(uri.toString());
      const editor = vscode.window.visibleTextEditors.find((e) => e.document.uri.toString() === uri.toString());
      if (!editor) continue;
      // Column 0 keeps narrow panes from scrolling sideways.
      const start = new vscode.Range(line, 0, line, 0);
      editor.selection = new vscode.Selection(start.start, start.start);
      editor.revealRange(start, tall ? vscode.TextEditorRevealType.AtTop : vscode.TextEditorRevealType.InCenter);
    }
  }

  private clear(): void {
    this.scene = undefined;
    this.frame = undefined;
    this.link = 0;
    this.threads.forEach((t) => t.dispose());
    this.threads = [];
    this.places = [];
  }

  /** Closes tabs the tour opened. Tabs of the reader, and unsaved ones, stay. */
  private async closeTabs(unneeded: (key: string) => boolean): Promise<void> {
    const stale = allTabs().filter((tab) => {
      const key = tabKey(tab);
      return this.toured.has(key) && !this.userTabs.has(key) && !tab.isDirty && unneeded(key);
    });
    if (stale.length) await vscode.window.tabGroups.close(stale, true);
  }

  async end(): Promise<void> {
    this.clear();
    this.paint();
    this.closePage();
    await this.closeTabs(() => true);
  }

  dispose(): void {
    this.clear();
    this.closePage();
    const marks = [this.highlight, this.emphasis, this.framed, this.dimmedOutside, this.dimmedInside, ...this.numbers];
    for (const d of [this.comments, ...marks, ...this.listeners]) d.dispose();
  }
}

const span = (range: vscode.Range): Span => ({ startLine: range.start.line, endLine: range.end.line });
const toCore = ({ start, end }: vscode.Range): Range => ({
  startLine: start.line,
  startChar: start.character,
  endLine: end.line,
  endChar: end.character,
});

function shownLines({ visibleRanges }: vscode.TextEditor): Span | undefined {
  const [first, last] = [visibleRanges[0], visibleRanges.at(-1)];
  return first && last && { startLine: first.start.line, endLine: last.end.line };
}

const linesIn = (shown: Span | undefined) => (shown ? shown.endLine - shown.startLine + 1 : 0);

/** A numbered dot. Gutter icons are images, so they cannot take their colors from the theme. */
function numberMark(n: number): vscode.TextEditorDecorationType {
  const icon = (fill: string, text: string) =>
    vscode.Uri.parse(
      `data:image/svg+xml;base64,${Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="${fill}"/><text x="8" y="11.3" font-family="sans-serif" font-size="${n > 9 ? 8 : 9.5}" font-weight="600" text-anchor="middle" fill="${text}">${n}</text></svg>`,
      ).toString("base64")}`,
    );
  return vscode.window.createTextEditorDecorationType({
    gutterIconSize: "contain",
    light: { gutterIconPath: icon("#0a66c2", "#ffffff") },
    dark: { gutterIconPath: icon("#4da3ff", "#10243a") },
  });
}

const isTall = (range: vscode.Range) => range.end.line - range.start.line >= TALL_BLOCK;
const lineFor = (range: vscode.Range) => (isTall(range) ? range.start.line : range.end.line);

function notesBesideCode(step: Step, places: Place[]): Note[] {
  return places.flatMap(({ uri, range, focus }, i) => {
    const markdown = [i === 0 && step.body, focus.note].filter(Boolean).join("\n\n");
    return markdown ? [{ uri, line: lineFor(range), markdown }] : [];
  });
}

/**
 * VS Code hides the old side of a diff when space is short, along with any
 * explanation on it. So everything goes on the new side, which always shows.
 */
async function notesInDiff(step: Step, places: Place[], before: vscode.Uri, after: vscode.Uri): Promise<Note[]> {
  const [old, now] = await Promise.all([before, after].map((uri) => vscode.workspace.openTextDocument(uri)));
  const main: Note = { uri: after, line: 0, markdown: step.body };
  const notes = [main];
  places.forEach(({ range, focus }, i) => {
    const isOld = focus.side === "before";
    const line = isOld ? carryLine(old!.getText(), now!.getText(), range.end.line) : lineFor(range);
    if (i === 0) main.line = line;
    if (!focus.note) return;
    if (isOld) main.markdown += `\n\n**Before:** ${focus.note}`;
    else if (i === 0) main.markdown += `\n\n${focus.note}`;
    else notes.push({ uri: after, line, markdown: focus.note });
  });
  return notes;
}

const allTabs = () => vscode.window.tabGroups.all.flatMap((g) => g.tabs);

function tabKey(tab: vscode.Tab): string {
  const { input } = tab;
  const column = tab.group.viewColumn;
  if (input instanceof vscode.TabInputText) return `${input.uri}@${column}`;
  if (input instanceof vscode.TabInputTextDiff) return `${input.original}|${input.modified}@${column}`;
  return `other@${column}`;
}

/** Makes room for several panes, unless the reader already has a richer layout of their own. */
async function arrangeGroups(count: number, arrange: "columns" | "rows", sizes: number[] = []): Promise<void> {
  if (vscode.window.tabGroups.all.length > count) return;
  await vscode.commands.executeCommand("vscode.setEditorLayout", {
    orientation: arrange === "rows" ? 1 : 0,
    groups: Array.from({ length: count }, (_, i) => ({ size: sizes[i] })),
  });
}
