import * as vscode from "vscode";
import { carryLine, linkSide, locate, type Focus, type Step, type Tour } from "../../core/src/index.js";
import { diffUri, sideExists, sideUri } from "./documents.js";
import { CHANGED, pageHtml, type PageMessage } from "./html.js";

export interface Scene {
  root: vscode.Uri;
  tour: Tour;
  step: Step;
  /** For example "3/12". */
  position: string;
  first: boolean;
  last: boolean;
  /** The step's code is no longer what it was when the tour was checked. */
  changed: boolean;
}

interface Place {
  uri: vscode.Uri;
  range: vscode.Range;
  focus: Focus;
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
  private readonly visible = vscode.window.onDidChangeVisibleTextEditors(() => this.paint());
  private threads: vscode.CommentThread[] = [];
  private places: Place[] = [];
  private scene: Scene | undefined;
  private page: vscode.WebviewPanel | undefined;
  /** Every tab the tour has asked for. */
  private readonly toured = new Set<string>();
  /** Tabs that were open before the tour, which it must leave alone. */
  private readonly userTabs = new Set(allTabs().map(tabKey));

  /** Shows a step. isCurrent turns false when the reader has already moved on. */
  async show(scene: Scene, isCurrent: () => boolean): Promise<void> {
    const { root, tour, step } = scene;
    const problems: string[] = [];
    const places: Place[] = [];
    for (const focus of step.focus) {
      const place = await this.find(root, tour, focus);
      if (typeof place === "string") problems.push(place);
      else places.push(place);
    }
    if (!isCurrent()) return;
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
    this.scene = scene;
    const beside = notes.length > 0 && problems.length === 0;
    if (beside && scene.changed) notes[0]!.markdown = `**${CHANGED}** Read what follows with care.\n\n${notes[0]!.markdown}`;
    if (beside) notes.forEach((note, i) => this.explain(note, i === 0 ? `${scene.position} · ${step.title}` : "Note", i === 0));
    if (!beside || step.visual) this.openPage(scene, problems, !beside, opened.size);
    else this.closePage();
    this.paint();
    this.reveal(step.layout.type === "diff" ? notes.slice(0, 1) : []);
    await this.closeTabs((key) => !opened.has(key));
  }

  private async find(root: vscode.Uri, tour: Tour, focus: Focus): Promise<Place | string> {
    try {
      if (!(await sideExists(root, tour, focus.side, focus.file)))
        return `${focus.file} does not exist ${focus.side} the change.`;
      const uri = sideUri(root, tour, focus.side, focus.file);
      const document = await vscode.workspace.openTextDocument(uri);
      const found = locate(document.getText(), focus);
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
        if (typeof message === "object") void this.follow(message);
        else void vscode.commands.executeCommand(`cexplainer.${message}`);
      });
    } else {
      this.page.reveal(column, true);
    }
    const { visual, title } = scene.step;
    this.page.title = (!withBody && visual && scene.tour.visuals[visual.id]?.title) || title;
    this.page.webview.html = pageHtml({ ...scene, problems, withBody });
  }

  /** Opens the code behind a part of a visual, next to the visual. */
  private async follow({ open, change }: Exclude<PageMessage, string>): Promise<void> {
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
    }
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
    this.threads.forEach((t) => t.dispose());
    this.threads = [];
    this.places = [];
    this.paint();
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
    this.closePage();
    await this.closeTabs(() => true);
  }

  dispose(): void {
    this.clear();
    this.closePage();
    for (const d of [this.comments, this.highlight, this.emphasis, this.visible]) d.dispose();
  }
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
async function arrangeGroups(count: number, arrange: "columns" | "rows"): Promise<void> {
  if (vscode.window.tabGroups.all.length > count) return;
  await vscode.commands.executeCommand("vscode.setEditorLayout", {
    orientation: arrange === "rows" ? 1 : 0,
    groups: Array.from({ length: count }, () => ({})),
  });
}
