import * as vscode from "vscode";
import { TOUR_DIR } from "../../core/src/index.js";
import { RevisionDocuments } from "./documents.js";
import { bookHtml, describeStaleness, toursHtml, type BookMessage } from "./html.js";
import { installInstructions } from "./instructions.js";
import { Bookmarks, Library, PATTERN, readTour } from "./library.js";
import { Player } from "./player.js";

/** The side bar: the steps of the tour being played, or every tour of the project. */
class Book implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined;
  /** Whether the reader looks at all tours while one is playing. */
  private browsing = false;
  private turn = 0;
  private shown = "";

  constructor(
    private readonly player: Player,
    private readonly library: Library,
  ) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    this.shown = "";
    view.webview.options = { enableScripts: true, localResourceRoots: [] };
    view.onDidDispose(() => (this.view = undefined));
    view.onDidChangeVisibility(() => void this.refresh(true));
    view.webview.onDidReceiveMessage((message: BookMessage) => this.receive(message));
    void this.refresh(true);
  }

  private receive(message: BookMessage): unknown {
    if (message === "tours" || message === "back") return this.browse(message === "tours");
    if (message === "essentials") return this.player.toggleEssentials();
    if (message === "return") return this.player.back();
    if (typeof message === "string")
      return vscode.commands.executeCommand(`cexplainer.${message === "install" ? "installInstructions" : message}`);
    if ("step" in message) return this.player.pick(message.step);
    return vscode.commands.executeCommand("cexplainer.start", vscode.Uri.parse(message.tour, true));
  }

  async browse(on: boolean): Promise<void> {
    this.browsing = on;
    await this.refresh(true);
  }

  /** Shows what is known at once. Comparing with the code can take a moment, so its result follows. */
  async refresh(compare = false): Promise<void> {
    if (!this.view?.visible) return;
    const turn = ++this.turn;
    await this.render(turn);
    if (!compare || turn !== this.turn) return;
    const { uri } = this.player;
    await this.library.compare(uri && !this.browsing ? [uri] : await this.library.find());
    // Not tied to the turn: what was just learned is worth showing even after another refresh.
    await this.render(++this.turn);
  }

  private async render(turn: number): Promise<void> {
    const entries = await this.library.list();
    if (turn !== this.turn || !this.view) return;
    const { state, uri } = this.player;
    const html =
      state && uri && !this.browsing
        ? bookHtml(state, this.library.known(uri), { count: entries.length, fresh: entries.filter((e) => e.isNew).length })
        : toursHtml(entries, state && uri && { key: uri.toString(), title: state.tour.title });
    // Replacing the page scrolls it back to the top, so do it only for a real difference.
    const content = html.replace(/nonce[-=]"?\w+/g, "");
    if (content === this.shown) return;
    this.shown = content;
    this.view.webview.html = html;
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const bookmarks = new Bookmarks(context.workspaceState);
  const library = new Library(bookmarks);
  const player = new Player(bookmarks);
  const book = new Book(player, library);

  const pickTour = async (): Promise<vscode.Uri | undefined> => {
    const uris = await library.find();
    if (!uris.length)
      void vscode.window.showInformationMessage(`No tours found in ${TOUR_DIR}. Ask your coding agent to explain its changes.`);
    if (uris.length < 2) return uris[0];
    const items = library.compare(uris).then(async () =>
      (await library.list()).map(({ uri, title, path, progress, staleness }) => {
        const stale = staleness && describeStaleness(staleness)[0];
        return { uri, label: title, description: progress, detail: stale ? `${path} · $(warning) ${stale}` : path };
      }),
    );
    return (await vscode.window.showQuickPick(items, { placeHolder: "Choose a tour, newest first" }))?.uri;
  };

  const start = async (uri?: vscode.Uri) => {
    const tour = uri ?? (await pickTour());
    if (!tour) return;
    await player.start(tour);
    if (!player.isPlaying(tour)) return;
    await vscode.commands.executeCommand("cexplainer.book.focus", { preserveFocus: true });
    await book.browse(false);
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
  const settle = (key: string, run: () => unknown) => {
    clearTimeout(timers.get(key));
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key);
        void run();
      }, 700),
    );
  };
  const written = (uri: vscode.Uri) => settle(uri.toString(), () => offer(uri));
  const offer = async (uri: vscode.Uri) => {
    await player.reload(uri);
    const { tour } = await readTour(uri);
    const isFirst = !!tour && library.arrive(uri);
    void book.refresh(true);
    if (!isFirst || player.isPlaying(uri)) return;
    const what = bookmarks.get(uri) ? "Tour updated" : "New tour";
    const answer = await vscode.window.showInformationMessage(`${what}: ${tour.title}`, "Start Tour");
    if (answer) await start(uri);
  };
  const tours = vscode.workspace.createFileSystemWatcher(`**/${PATTERN}`);
  const code = vscode.workspace.createFileSystemWatcher("**/*");
  const edited = (uri: vscode.Uri) => {
    if (!/\/(\.git|node_modules)\//.test(uri.path)) settle("code", () => book.refresh(true));
  };

  context.subscriptions.push(
    player,
    RevisionDocuments.register(),
    player.onDidChange(() => void book.refresh()),
    vscode.window.registerWebviewViewProvider("cexplainer.book", book),
    tours,
    tours.onDidCreate(written),
    tours.onDidChange(written),
    code,
    code.onDidCreate(edited),
    code.onDidChange(edited),
    code.onDidDelete(edited),
    { dispose: () => timers.forEach(clearTimeout) },
  );
}
