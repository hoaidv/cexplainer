import * as vscode from "vscode";
import { checkStaleness, parseTour, TOUR_DIR, TOUR_SUFFIX, type Staleness, type Step, type Tour } from "../../core/src/index.js";

export const PATTERN = `${TOUR_DIR}/*${TOUR_SUFFIX}`;

export async function readTour(uri: vscode.Uri) {
  return parseTour(new TextDecoder().decode(await vscode.workspace.fs.readFile(uri)));
}

/** Where the reader stopped in a tour. */
export interface Bookmark {
  step: string;
  finished: boolean;
  essentials: boolean;
}

/** Remembers the reader's places in this project. Not part of the tour, which others may share. */
export class Bookmarks {
  constructor(private readonly memory: vscode.Memento) {}
  private key = (uri: vscode.Uri) => `bookmark:${uri}`;
  get = (uri: vscode.Uri) => this.memory.get<Bookmark>(this.key(uri));
  set = (uri: vscode.Uri, bookmark: Bookmark) => this.memory.update(this.key(uri), bookmark);
}

export interface Entry {
  uri: vscode.Uri;
  key: string;
  title: string;
  path: string;
  progress: string;
  /** When the tour was last checked, or else written. */
  time: number;
  /** Arrived in this session, and the reader has not opened it. */
  isNew: boolean;
  /** Undefined until it has been compared with the code. */
  staleness?: Staleness;
}

/** The step being read always stays listed, even when it is optional. */
export function shownSteps(tour: Tour, essentials: boolean, current?: string): Step[] {
  return tour.chapters.flatMap((c) => c.steps).filter((s) => !essentials || !s.optional || s.id === current);
}

/** The tours of the open project. */
export class Library {
  private readonly staleness = new Map<string, Staleness>();
  private readonly arrived = new Set<string>();

  constructor(private readonly bookmarks: Bookmarks) {}

  /** Notes that a tour was written. True the first time in this session. */
  arrive(uri: vscode.Uri): boolean {
    const known = this.arrived.has(uri.toString());
    this.arrived.add(uri.toString());
    return !known;
  }

  async find(): Promise<vscode.Uri[]> {
    const folders = vscode.workspace.workspaceFolders ?? [];
    // The null exclude pattern finds tours even where the reader hides the folder.
    const found = await Promise.all(
      folders.map((f) => vscode.workspace.findFiles(new vscode.RelativePattern(f, PATTERN), null)),
    );
    return found.flat();
  }

  /** Newest first. */
  async list(): Promise<Entry[]> {
    const entries = await Promise.all((await this.find()).map((uri) => this.describe(uri).catch(() => undefined)));
    return entries.filter((e) => e !== undefined).sort((a, b) => b.time - a.time);
  }

  private async describe(uri: vscode.Uri): Promise<Entry> {
    const key = uri.toString();
    const { mtime } = await vscode.workspace.fs.stat(uri);
    const { tour } = await readTour(uri);
    const bookmark = this.bookmarks.get(uri);
    return {
      uri,
      key,
      title: tour?.title ?? "Unreadable tour",
      path: vscode.workspace.asRelativePath(uri),
      progress: tour ? describeProgress(tour, bookmark) : "Ask your agent to run the validator",
      time: tour?.checked ? Date.parse(tour.checked.at) : mtime,
      isNew: !bookmark && this.arrived.has(key),
      staleness: tour && this.staleness.get(key),
    };
  }

  known = (uri: vscode.Uri) => this.staleness.get(uri.toString());

  /** Compares tours with the code as it is now. */
  async compare(uris: vscode.Uri[]): Promise<void> {
    // One at a time: each may run Git over the whole project.
    for (const uri of uris) {
      try {
        const { tour } = await readTour(uri);
        if (tour) this.staleness.set(uri.toString(), await checkStaleness(vscode.Uri.joinPath(uri, "../..").fsPath, tour));
      } catch {
        this.staleness.delete(uri.toString()); // The file was deleted meanwhile.
      }
    }
  }
}

function describeProgress(tour: Tour, bookmark: Bookmark | undefined): string {
  const steps = shownSteps(tour, bookmark?.essentials ?? false, bookmark?.step);
  const at = steps.findIndex((s) => s.id === bookmark?.step);
  if (!bookmark || at === -1) return `Not started · ${steps.length} ${steps.length === 1 ? "step" : "steps"}`;
  return bookmark.finished ? "Finished" : `Step ${at + 1} of ${steps.length}`;
}
