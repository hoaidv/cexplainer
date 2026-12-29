import * as vscode from "vscode";
import { TOUR_DIR, TOUR_SUFFIX } from "../../core/src/index.js";
import { RevisionDocuments } from "./documents.js";
import { bookHtml, type BookMessage } from "./html.js";
import { installInstructions } from "./instructions.js";
import { Player, readTour } from "./player.js";

const PATTERN = `${TOUR_DIR}/*${TOUR_SUFFIX}`;

async function findTours(): Promise<vscode.Uri[]> {
  const folders = vscode.workspace.workspaceFolders ?? [];
  // The null exclude pattern finds tours even where the reader hides the folder.
  const found = await Promise.all(
    folders.map((f) => vscode.workspace.findFiles(new vscode.RelativePattern(f, PATTERN), null)),
  );
  return found.flat();
}

async function pickTour(): Promise<vscode.Uri | undefined> {
  const tours = await Promise.all(
    (await findTours()).map(async (uri) => {
      const { mtime } = await vscode.workspace.fs.stat(uri);
      const { tour } = await readTour(uri);
      const description = vscode.workspace.asRelativePath(uri);
      return { uri, mtime, label: tour?.title ?? "Unreadable tour", description };
    }),
  );
  if (!tours.length) {
    void vscode.window.showInformationMessage(`No tours found in ${TOUR_DIR}. Ask your coding agent to explain its changes.`);
    return undefined;
  }
  if (tours.length === 1) return tours[0]!.uri;
  tours.sort((a, b) => b.mtime - a.mtime);
  return (await vscode.window.showQuickPick(tours, { placeHolder: "Choose a tour, newest first" }))?.uri;
}

class Book implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined;

  constructor(private readonly player: Player) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [] };
    view.onDidDispose(() => (this.view = undefined));
    view.webview.onDidReceiveMessage((message: BookMessage) => {
      if (typeof message === "object") return this.player.goTo(message.step);
      if (message === "essentials") return this.player.toggleEssentials();
      const command = message === "install" ? "installInstructions" : message;
      return vscode.commands.executeCommand(`cexplainer.${command}`);
    });
    void this.refresh();
  }

  async refresh(): Promise<void> {
    const count = this.player.state ? 0 : (await findTours()).length;
    if (this.view) this.view.webview.html = bookHtml(this.player.state, count);
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const player = new Player();
  const book = new Book(player);

  const start = async (uri?: vscode.Uri) => {
    const tour = uri ?? (await pickTour());
    if (!tour) return;
    await player.start(tour);
    if (player.state) await vscode.commands.executeCommand("cexplainer.book.focus", { preserveFocus: true });
  };

  const commands: Record<string, (...args: never[]) => unknown> = {
    start,
    next: () => player.move(1),
    previous: () => player.move(-1),
    show: () => player.show(),
    stop: () => player.stop(),
    book: () => vscode.commands.executeCommand("cexplainer.book.focus"),
    installInstructions: () => installInstructions(context.extensionUri),
  };
  for (const [name, run] of Object.entries(commands))
    context.subscriptions.push(vscode.commands.registerCommand(`cexplainer.${name}`, run));

  // Agents often save a file several times in a row, so wait until one settles.
  const timers = new Map<string, NodeJS.Timeout>();
  const offered = new Set<string>();
  const written = (uri: vscode.Uri) => {
    const key = uri.toString();
    clearTimeout(timers.get(key));
    timers.set(key, setTimeout(() => void settled(uri), 700));
  };
  const settled = async (uri: vscode.Uri) => {
    timers.delete(uri.toString());
    void book.refresh();
    await player.reload(uri);
    if (player.state || offered.has(uri.toString())) return;
    const { tour } = await readTour(uri);
    if (!tour) return;
    offered.add(uri.toString());
    const answer = await vscode.window.showInformationMessage(`New tour: ${tour.title}`, "Start Tour");
    if (answer) await start(uri);
  };
  const watcher = vscode.workspace.createFileSystemWatcher(`**/${PATTERN}`);

  context.subscriptions.push(
    player,
    RevisionDocuments.register(),
    player.onDidChange(() => void book.refresh()),
    vscode.window.registerWebviewViewProvider("cexplainer.book", book),
    watcher,
    watcher.onDidCreate(written),
    watcher.onDidChange(written),
    watcher.onDidDelete(() => void book.refresh()),
    { dispose: () => timers.forEach(clearTimeout) },
  );
}
