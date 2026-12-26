import {
  type Hint,
  isTerraformFile,
  Workspace,
} from "@terraform-variables-resolution/core";
import { fileURLToPath, pathToFileURL } from "node:url";
import { TextDocument } from "vscode-languageserver-textdocument";
import {
  type Connection,
  DidChangeWatchedFilesNotification,
  type InitializeParams,
  type InlayHint,
  InlayHintKind,
  MarkupKind,
  type Position,
  type Range,
  TextDocuments,
  TextDocumentSyncKind,
  WatchKind,
} from "vscode-languageserver/node";

/** Answers inlay hint requests on `connection` for the workspace that the client opens. */
export function startServer(connection: Connection): void {
  const documents = new TextDocuments(TextDocument);
  const workspace = new Workspace();
  const roots = new Set<string>();
  let capabilities: InitializeParams["capabilities"] = {};
  let ready = Promise.resolve();

  connection.onInitialize((params) => {
    capabilities = params.capabilities;
    for (const uri of getRootUris(params)) addPath(roots, uri);
    return {
      capabilities: {
        inlayHintProvider: true,
        textDocumentSync: TextDocumentSyncKind.Incremental,
        workspace: {
          workspaceFolders: { changeNotifications: true, supported: true },
        },
      },
      serverInfo: { name: "terraform-variables-language-server" },
    };
  });

  connection.onInitialized(async () => {
    ready = load();
    if (capabilities.workspace?.didChangeWatchedFiles?.dynamicRegistration) {
      await connection.client.register(DidChangeWatchedFilesNotification.type, {
        watchers: [
          { globPattern: "**/*.{tf,tofu,tfvars,tfvars.json}" },
          { globPattern: "**", kind: WatchKind.Delete },
        ],
      });
    }
    if (capabilities.workspace?.workspaceFolders) {
      connection.workspace.onDidChangeWorkspaceFolders(({ added, removed }) => {
        for (const { uri } of removed) roots.delete(uriToPath(uri) ?? "");
        for (const { uri } of added) addPath(roots, uri);
        ready = load();
      });
    }
  });

  documents.onDidChangeContent(({ document }) => {
    const path = uriToPath(document.uri);
    if (!path || !isTerraformFile(path)) return;
    workspace.setDocument(path, document.getText());
    refreshHints();
  });

  documents.onDidClose(({ document }) => {
    const path = uriToPath(document.uri);
    if (!path || !isTerraformFile(path)) return;
    workspace.closeDocument(path);
    refreshHints();
  });

  connection.onDidChangeWatchedFiles(({ changes }) => {
    let hasChanges = false;
    for (const { uri } of changes) {
      const path = uriToPath(uri);
      if (path && workspace.syncPath(path)) hasChanges = true;
    }
    if (hasChanges) refreshHints();
  });

  connection.languages.inlayHint.on(async ({ range, textDocument }) => {
    await ready;
    const path = uriToPath(textDocument.uri);
    const document = documents.get(textDocument.uri);
    if (!path || !document) return [];
    return workspace
      .getHints(path, ...getOffsets(document, range))
      .map(createInlayHint);
  });

  documents.listen(connection);
  connection.listen();

  async function load() {
    const progress = await connection.window.createWorkDoneProgress();
    progress.begin("Indexing Terraform files");
    const start = performance.now();
    await workspace.load(Array.from(roots), {
      onProgress: (fileCount) => progress.report(`${fileCount} files`),
    });
    progress.done();
    const duration = Math.round(performance.now() - start);
    connection.console.info(
      `Indexed ${workspace.fileCount} files in ${duration} ms.`
    );
    refreshHints();
  }

  function refreshHints() {
    if (capabilities.workspace?.inlayHint?.refreshSupport) {
      void connection.languages.inlayHint.refresh();
    }
  }
}

function getRootUris(params: InitializeParams) {
  if (params.workspaceFolders) {
    return params.workspaceFolders.map((folder) => folder.uri);
  }
  return params.rootUri ? [params.rootUri] : [];
}

function getOffsets(
  document: TextDocument,
  { end, start }: Range
): [number, number] {
  const toOffset = (position: Position) => document.offsetAt(position);
  return [toOffset(start), toOffset(end)];
}

function addPath(paths: Set<string>, uri: string) {
  const path = uriToPath(uri);
  if (path) paths.add(path);
}

function uriToPath(uri: string) {
  return uri.startsWith("file:") ? fileURLToPath(uri) : undefined;
}

function createInlayHint({
  label,
  position,
  target,
  tooltip,
}: Hint): InlayHint {
  const markdown = { kind: MarkupKind.Markdown, value: tooltip };
  return {
    kind: InlayHintKind.Parameter,
    label: [
      {
        location: {
          range: { end: target.position, start: target.position },
          uri: pathToFileURL(target.path).href,
        },
        tooltip: markdown,
        value: label,
      },
    ],
    paddingLeft: true,
    position,
  };
}
