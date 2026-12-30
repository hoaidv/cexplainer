import * as vscode from "vscode";
import { compareStamp, partsOf, readAt, stampOf, type Step, type Tour } from "../../core/src/index.js";
import type { BookState } from "./html.js";
import { readTour, shownSteps, type Bookmarks } from "./library.js";
import { Stage, type Scene } from "./stage.js";

interface Playing {
  uri: vscode.Uri;
  root: vscode.Uri;
  tour: Tour;
  current: Step;
  /** How far the reader is inside the step's frame, from 1. 0 is before its first part. */
  part: number;
  essentials: boolean;
  /** Where the reader was each time they left the order of the steps, latest last. */
  trail: { step: string; part: number }[];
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
    return { tour, current, essentials, steps: this.steps(), back: this.backTitle(), ...this.ends() };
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
    const stage = new Stage({
      onPart: (part, inCode) => void this.light(part, inCode),
      onStep: (id) => void this.leaveFor(id),
      onBack: () => void this.back(),
      onShow: () => void this.show(),
    });
    this.playing = { uri, root, tour, current, part: 0, essentials, trail: [], stage };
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
    const same = steps.find((s) => s.id === playing.current.id);
    playing.current = same ?? steps[0]!;
    playing.part = same ? Math.min(playing.part, partsOf(same).length) : 0;
    playing.trail = playing.trail.filter((t) => steps.some((s) => s.id === t.step));
    await this.show();
  }

  async move(by: 1 | -1): Promise<void> {
    if (!this.playing) return;
    const { current, part } = this.playing;
    if (part + by >= 0 && part + by <= this.parts()) return this.light(part + by);
    const steps = this.steps();
    const next = steps[steps.indexOf(current) + by];
    // Going back undoes going forward, so it arrives at the last part.
    if (next) await this.goTo(next.id, by < 0 ? partsOf(next).length : 0);
  }

  async goTo(id: string, part = 0): Promise<void> {
    const { playing } = this;
    // A link may lead to a step that "Just the essentials" hides.
    const step = playing?.tour.chapters.flatMap((c) => c.steps).find((s) => s.id === id);
    if (!playing || !step) return;
    playing.current = step;
    playing.part = part;
    // Once there again, by whatever way, there is nothing to go back to.
    const at = playing.trail.findIndex((t) => t.step === id);
    if (at !== -1) playing.trail.length = at;
    await this.show();
  }

  /** Picks a step from the Book, which starts afresh from there. */
  async pick(id: string): Promise<void> {
    if (this.playing) this.playing.trail = [];
    await this.goTo(id);
  }

  /** Follows a link or the path, and remembers the way back. */
  private async leaveFor(id: string): Promise<void> {
    const { playing } = this;
    if (!playing || playing.current.id === id) return;
    playing.trail.push({ step: playing.current.id, part: playing.part });
    await this.goTo(id);
  }

  /** Returns to where the reader last followed a link or the path. */
  async back(): Promise<void> {
    const from = this.playing?.trail.at(-1);
    if (from) await this.goTo(from.step, from.part);
  }

  private backTitle(): string | undefined {
    const id = this.playing?.trail.at(-1)?.step;
    return this.playing?.tour.chapters.flatMap((c) => c.steps).find((s) => s.id === id)?.title;
  }

  /** Lights another part of the current step. */
  private async light(part: number, byPointing = false): Promise<void> {
    if (!this.playing || part < 0 || part > this.parts()) return;
    this.playing.part = part;
    if (this.playing.stage.move(this.scene(this.playing, false), byPointing)) this.announce();
    else await this.show();
  }

  private scene({ root, tour, current, part }: Playing, changed: boolean): Scene {
    const steps = this.steps();
    const { hasPrevious, hasNext } = this.ends();
    const position = `${steps.indexOf(current) + 1}/${steps.length}`;
    return { root, tour, step: current, part, position, first: !hasPrevious, last: !hasNext, changed, back: this.backTitle() };
  }

  /** How many parts the current step has to walk through. */
  private parts(): number {
    if (!this.playing) return 0;
    const { stage, current } = this.playing;
    return stage.isBroken(current) ? 0 : partsOf(current).length;
  }

  private ends(): { hasPrevious: boolean; hasNext: boolean } {
    if (!this.playing) return { hasPrevious: false, hasNext: false };
    const { current, part } = this.playing;
    const steps = this.steps();
    const at = steps.indexOf(current);
    return { hasPrevious: at > 0 || part > 0, hasNext: at < steps.length - 1 || part < this.parts() };
  }

  async toggleEssentials(): Promise<void> {
    if (!this.playing) return;
    this.playing.essentials = !this.playing.essentials;
    await this.show();
  }

  async show(): Promise<void> {
    if (!this.playing) return;
    const { playing } = this;
    const { uri, root, tour, current, essentials, stage } = playing;
    const turn = ++this.turn;
    void this.bookmarks.set(uri, { step: current.id, finished: this.steps().at(-1) === current, essentials });
    this.announce();
    const changed = await hasChanged(root, tour, current);
    if (turn !== this.turn) return;
    // Built last, since the reader may have picked another part while the code was compared.
    await stage.show(this.scene(playing, changed), () => turn === this.turn);
    if (turn !== this.turn || !stage.isBroken(current)) return;
    playing.part = 0;
    stage.relocate(this.scene(playing, changed));
    this.announce();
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
    const context = { playing: !!state, ...this.ends() };
    for (const [key, value] of Object.entries(context))
      void vscode.commands.executeCommand("setContext", `cexplainer.${key}`, value);
    if (state) {
      this.status.text = `$(book) Tour ${state.steps.indexOf(state.current) + 1}/${state.steps.length}`;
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
