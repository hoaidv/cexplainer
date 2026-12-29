import * as vscode from "vscode";
import { compareStamp, readAt, stampOf, type Step, type Tour } from "../../core/src/index.js";
import type { BookState } from "./html.js";
import { readTour, shownSteps, type Bookmarks } from "./library.js";
import { Stage } from "./stage.js";

interface Playing {
  uri: vscode.Uri;
  root: vscode.Uri;
  tour: Tour;
  current: Step;
  essentials: boolean;
  stage: Stage;
}

/** Keeps track of the tour being played and the reader's place in it. */
export class Player implements vscode.Disposable {
  private playing: Playing | undefined;
  private turn = 0;
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChange = this.changed.event;
  private readonly status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left);

  constructor(private readonly bookmarks: Bookmarks) {
    this.status.command = "cexplainer.book";
    this.status.tooltip = "Open the tour's Book";
  }

  get uri(): vscode.Uri | undefined {
    return this.playing?.uri;
  }

  get state(): BookState | undefined {
    if (!this.playing) return undefined;
    const { tour, current, essentials } = this.playing;
    return { tour, current, essentials, steps: this.steps() };
  }

  /** Starts a tour where the reader left it, or from the top once they have finished it. */
  async start(uri: vscode.Uri): Promise<void> {
    if (this.isPlaying(uri)) return this.show();
    const tour = await load(uri);
    if (!tour) return;
    await this.stop();
    const root = vscode.Uri.joinPath(uri, "../..");
    const { step, finished, essentials = false } = this.bookmarks.get(uri) ?? {};
    const steps = tour.chapters.flatMap((c) => c.steps);
    const current = (!finished && steps.find((s) => s.id === step)) || steps[0]!;
    this.playing = { uri, root, tour, current, essentials, stage: new Stage() };
    await this.show();
  }

  isPlaying(uri: vscode.Uri): boolean {
    return this.playing?.uri.toString() === uri.toString();
  }

  /** Picks up a rewritten tour, keeping the reader's place where that step still exists. */
  async reload(uri: vscode.Uri): Promise<void> {
    const { playing } = this;
    if (!playing || !this.isPlaying(uri)) return;
    const tour = await load(uri);
    if (!tour || this.playing !== playing) return;
    const steps = tour.chapters.flatMap((c) => c.steps);
    playing.tour = tour;
    playing.current = steps.find((s) => s.id === playing.current.id) ?? steps[0]!;
    await this.show();
  }

  async move(by: 1 | -1): Promise<void> {
    if (!this.playing) return;
    const steps = this.steps();
    const next = steps[steps.indexOf(this.playing.current) + by];
    if (next) await this.goTo(next.id);
  }

  async goTo(id: string): Promise<void> {
    const step = this.steps().find((s) => s.id === id);
    if (!this.playing || !step) return;
    this.playing.current = step;
    await this.show();
  }

  async toggleEssentials(): Promise<void> {
    if (!this.playing) return;
    this.playing.essentials = !this.playing.essentials;
    await this.show();
  }

  async show(): Promise<void> {
    if (!this.playing) return;
    const { uri, root, tour, current, essentials, stage } = this.playing;
    const steps = this.steps();
    const at = steps.indexOf(current);
    const position = `${at + 1}/${steps.length}`;
    const last = at === steps.length - 1;
    const turn = ++this.turn;
    void this.bookmarks.set(uri, { step: current.id, finished: last, essentials });
    this.announce();
    const changed = await hasChanged(root, tour, current);
    if (turn !== this.turn) return;
    await stage.show({ root, tour, step: current, position, first: at === 0, last, changed }, () => turn === this.turn);
  }

  async stop(): Promise<void> {
    const { playing } = this;
    if (!playing) return;
    this.playing = undefined;
    this.turn++;
    this.announce();
    await playing.stage.end();
    playing.stage.dispose();
  }

  /** The step being read always stays listed, even when it is optional. */
  private steps(): Step[] {
    return this.playing ? shownSteps(this.playing.tour, this.playing.essentials, this.playing.current.id) : [];
  }

  private announce(): void {
    const { state } = this;
    const at = state ? state.steps.indexOf(state.current) : -1;
    const context = {
      playing: !!state,
      hasPrevious: at > 0,
      hasNext: !!state && at < state.steps.length - 1,
    };
    for (const [key, value] of Object.entries(context))
      void vscode.commands.executeCommand("setContext", `cexplainer.${key}`, value);
    if (state) {
      this.status.text = `$(book) Tour ${at + 1}/${state.steps.length}`;
      this.status.show();
    } else {
      this.status.hide();
    }
    this.changed.fire();
  }

  dispose(): void {
    this.playing?.stage.dispose();
    this.status.dispose();
    this.changed.dispose();
  }
}

/** Whether a step shows other code than when its tour was checked. */
async function hasChanged(root: vscode.Uri, tour: Tour, step: Step): Promise<boolean> {
  try {
    const stamp = await stampOf(tour, step, (file) => readAt(root.fsPath, "worktree", file));
    return !!stamp && compareStamp(tour, step.id, stamp) === "changed";
  } catch {
    return false; // The stage reports files that cannot be read.
  }
}

async function load(uri: vscode.Uri): Promise<Tour | undefined> {
  const { tour, errors } = await readTour(uri);
  if (tour) return tour;
  const more = errors.length > 1 ? ` (and ${errors.length - 1} more)` : "";
  void vscode.window.showErrorMessage(`This tour cannot be played. ${errors[0]}${more}`);
  return undefined;
}
