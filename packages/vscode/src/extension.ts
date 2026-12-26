import {
  type Hint,
  isTerraformFile,
  Workspace,
} from "@terraform-variables-resolution/core";
import * as vscode from "vscode";

const CONFIG_SECTION = "terraformResolver";

export function activate(context: vscode.ExtensionContext): void {
  const workspace = new Workspace();
  const output = vscode.window.createOutputChannel(
    "Terraform Variables Resolution",
    { log: true }
  );
  const statusBarItem = createStatusBarItem();
  const hintsChanged = new vscode.EventEmitter<void>();
  let ready = load();

  context.subscriptions.push(
    output,
    statusBarItem,
    hintsChanged,
    ...watchDocuments(workspace, hintsChanged),
    ...watchFiles(workspace, hintsChanged),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      ready = load();
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration(CONFIG_SECTION)) return;
      updateStatusBarItem(statusBarItem);
      hintsChanged.fire();
    }),
    vscode.languages.registerInlayHintsProvider(
      { pattern: "**/*.{tf,tofu}", scheme: "file" },
      {
        onDidChangeInlayHints: hintsChanged.event,
        async provideInlayHints(document, range, token) {
          if (!isEnabled()) return [];
          await ready;
          if (token.isCancellationRequested) return [];
          return workspace
            .getHints(
              document.uri.fsPath,
              document.offsetAt(range.start),
              document.offsetAt(range.end)
            )
            .map(createInlayHint);
        },
      }
    ),
    vscode.commands.registerCommand("terraform-resolver.refresh", async () => {
      ready = load();
      await ready;
      vscode.window.setStatusBarMessage(
        `Indexed ${workspace.fileCount} Terraform files.`,
        3000
      );
    }),
    vscode.commands.registerCommand("terraform-resolver.toggle", () =>
      setEnabled(!isEnabled())
    )
  );

  async function load() {
    const roots = (vscode.workspace.workspaceFolders ?? [])
      .filter((folder) => folder.uri.scheme === "file")
      .map((folder) => folder.uri.fsPath);
    const start = performance.now();
    await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Window },
      (progress) =>
        workspace.load(roots, {
          onProgress: (fileCount) =>
            progress.report({
              message: `Indexing Terraform files: ${fileCount}`,
            }),
        })
    );
    const duration = Math.round(performance.now() - start);
    output.info(`Indexed ${workspace.fileCount} files in ${duration} ms.`);
    hintsChanged.fire();
  }
}

function watchDocuments(
  workspace: Workspace,
  hintsChanged: vscode.EventEmitter<void>
) {
  const setDocument = (document: vscode.TextDocument) => {
    if (!isTerraformDocument(document)) return;
    workspace.setDocument(document.uri.fsPath, document.getText());
    hintsChanged.fire();
  };
  for (const document of vscode.workspace.textDocuments) setDocument(document);

  return [
    vscode.workspace.onDidOpenTextDocument(setDocument),
    vscode.workspace.onDidChangeTextDocument(({ contentChanges, document }) => {
      if (contentChanges.length > 0) setDocument(document);
    }),
    vscode.workspace.onDidCloseTextDocument((document) => {
      if (!isTerraformDocument(document)) return;
      workspace.closeDocument(document.uri.fsPath);
      hintsChanged.fire();
    }),
  ];
}

function watchFiles(
  workspace: Workspace,
  hintsChanged: vscode.EventEmitter<void>
) {
  const files = vscode.workspace.createFileSystemWatcher(
    "**/*.{tf,tofu,tfvars,tfvars.json}"
  );
  // Deleting a directory only reports the directory itself.
  const deletions = vscode.workspace.createFileSystemWatcher("**", true, true);
  const syncPath = (uri: vscode.Uri) => {
    if (workspace.syncPath(uri.fsPath)) hintsChanged.fire();
  };

  return [
    files,
    deletions,
    files.onDidChange(syncPath),
    files.onDidCreate(syncPath),
    deletions.onDidDelete(syncPath),
  ];
}

function isTerraformDocument({ uri }: vscode.TextDocument) {
  return uri.scheme === "file" && isTerraformFile(uri.fsPath);
}

function createInlayHint({ label, position, target, tooltip }: Hint) {
  const part = new vscode.InlayHintLabelPart(label);
  part.location = new vscode.Location(
    vscode.Uri.file(target.path),
    new vscode.Position(target.position.line, target.position.character)
  );
  part.tooltip = new vscode.MarkdownString(tooltip);

  const hint = new vscode.InlayHint(
    new vscode.Position(position.line, position.character),
    [part],
    vscode.InlayHintKind.Parameter
  );
  hint.paddingLeft = true;
  return hint;
}

function createStatusBarItem() {
  const item = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    100
  );
  item.command = "terraform-resolver.toggle";
  updateStatusBarItem(item);
  item.show();
  return item;
}

function updateStatusBarItem(item: vscode.StatusBarItem) {
  const enabled = isEnabled();
  item.text = `$(symbol-variable) TF${enabled ? "" : " (disabled)"}`;
  item.tooltip = enabled
    ? "Terraform values are shown. Click to hide them."
    : "Terraform values are hidden. Click to show them.";
}

function isEnabled() {
  return vscode.workspace.getConfiguration(CONFIG_SECTION).get("enabled", true);
}

function setEnabled(enabled: boolean) {
  const target = vscode.workspace.workspaceFolders
    ? vscode.ConfigurationTarget.Workspace
    : vscode.ConfigurationTarget.Global;
  return vscode.workspace
    .getConfiguration(CONFIG_SECTION)
    .update("enabled", enabled, target);
}
