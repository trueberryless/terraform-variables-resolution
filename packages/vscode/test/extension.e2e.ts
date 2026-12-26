import { strictEqual } from "node:assert";
import { join } from "node:path";
import * as vscode from "vscode";

const FIXTURE = join(__dirname, "../test/fixture");

suite("extension", () => {
  test("shows values from other files and follows unsaved edits", async () => {
    const variables = await vscode.workspace.openTextDocument(
      join(FIXTURE, "terraform.tfvars")
    );
    const document = await vscode.workspace.openTextDocument(
      join(FIXTURE, "modules/app/nested/main.tf")
    );
    await vscode.window.showTextDocument(document);
    await vscode.extensions
      .getExtension("trueberryless.terraform-variables-resolution")
      ?.activate();
    strictEqual(await getLabel(document), '→ "eu-west-1"');

    const edit = new vscode.WorkspaceEdit();
    edit.replace(variables.uri, new vscode.Range(0, 10, 0, 19), "us-east-1");
    await vscode.workspace.applyEdit(edit);
    strictEqual(await getLabel(document), '→ "us-east-1"');
  });

  test("hides values when it is disabled", async () => {
    const configuration =
      vscode.workspace.getConfiguration("terraformResolver");
    const document = await vscode.workspace.openTextDocument(
      join(FIXTURE, "main.tf")
    );
    await configuration.update("enabled", false, true);
    strictEqual(await getLabel(document), undefined);
    await configuration.update("enabled", undefined, true);
    strictEqual(await getLabel(document), '→ "us-east-1"');
  });
});

async function getLabel(document: vscode.TextDocument) {
  const hints = await vscode.commands.executeCommand<vscode.InlayHint[]>(
    "vscode.executeInlayHintProvider",
    document.uri,
    new vscode.Range(0, 0, document.lineCount, 0)
  );
  const label = hints[0]?.label;
  return typeof label === "string" ? label : label?.[0]?.value;
}
