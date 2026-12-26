import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  createConnection,
  createProtocolConnection,
  DidChangeTextDocumentNotification,
  DidChangeWatchedFilesNotification,
  DidOpenTextDocumentNotification,
  FileChangeType,
  InitializedNotification,
  InitializeRequest,
  InlayHintRefreshRequest,
  InlayHintRequest,
  type ProtocolConnection,
  RegistrationRequest,
  WorkDoneProgress,
  WorkDoneProgressCreateRequest,
} from "vscode-languageserver/node";

import { startServer } from "../src/server";

const MAIN = 'variable "x" {}\noutput "o" {\n  value = var.x\n}';

describe("startServer", () => {
  const progress = vi.fn<(value: { kind: string }) => void>();
  const refresh = vi.fn<() => void>();
  let client: ProtocolConnection;
  let root: string;

  beforeEach(async () => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "terraform-")));
    writeFileSync(join(root, "main.tf"), MAIN);
    writeFileSync(join(root, "terraform.tfvars"), "x = 1");

    const input = new PassThrough();
    const output = new PassThrough();
    startServer(createConnection(input, output));
    client = createProtocolConnection(output, input);
    client.onRequest(InlayHintRefreshRequest.type, refresh);
    client.onRequest(RegistrationRequest.type, () => {});
    client.onRequest(WorkDoneProgressCreateRequest.type, ({ token }) => {
      client.onProgress(WorkDoneProgress.type, token, progress);
    });
    client.listen();

    const result = await client.sendRequest(InitializeRequest.type, {
      capabilities: {
        window: { workDoneProgress: true },
        workspace: {
          didChangeWatchedFiles: { dynamicRegistration: true },
          inlayHint: { refreshSupport: true },
        },
      },
      processId: null,
      rootUri: null,
      workspaceFolders: [{ name: "root", uri: pathToFileURL(root).href }],
    });
    expect(result.capabilities.inlayHintProvider).toBe(true);

    await client.sendNotification(InitializedNotification.type, {});
    await client.sendNotification(DidOpenTextDocumentNotification.type, {
      textDocument: {
        languageId: "terraform",
        text: MAIN,
        uri: getUri("main.tf"),
        version: 1,
      },
    });
  });

  afterEach(() => {
    client.dispose();
    rmSync(root, { recursive: true });
  });

  test("returns hints that link to the value", async () => {
    const hints = await requestHints();
    expect(hints).toHaveLength(1);
    expect(hints?.[0]).toMatchObject({
      label: [
        {
          location: {
            range: { start: { character: 4, line: 0 } },
            uri: getUri("terraform.tfvars"),
          },
          value: "→ 1",
        },
      ],
      position: { character: 15, line: 2 },
    });
  });

  test("reports its progress while it indexes", async () => {
    await requestHints();
    expect(progress.mock.calls.map(([value]) => value.kind)).toEqual(
      expect.arrayContaining(["begin", "end"])
    );
  });

  test("follows edits of open documents", async () => {
    await client.sendNotification(DidChangeTextDocumentNotification.type, {
      contentChanges: [
        {
          range: {
            end: { character: 15, line: 2 },
            start: { character: 10, line: 2 },
          },
          text: "1",
        },
      ],
      textDocument: { uri: getUri("main.tf"), version: 2 },
    });
    expect(await requestHints()).toEqual([]);
  });

  test("asks for new hints when a file changes on disk", async () => {
    await requestHints();
    refresh.mockClear();
    writeFileSync(join(root, "terraform.tfvars"), "x = 2");
    await client.sendNotification(DidChangeWatchedFilesNotification.type, {
      changes: [
        { type: FileChangeType.Changed, uri: getUri("terraform.tfvars") },
      ],
    });

    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(await requestHints()).toMatchObject([{ label: [{ value: "→ 2" }] }]);
  });

  test("keeps its hints when the client reports a new directory", async () => {
    await requestHints();
    await client.sendNotification(DidChangeWatchedFilesNotification.type, {
      changes: [
        { type: FileChangeType.Created, uri: pathToFileURL(root).href },
      ],
    });
    expect(await requestHints()).toHaveLength(1);
  });

  function requestHints() {
    return client.sendRequest(InlayHintRequest.type, {
      range: {
        end: { character: 0, line: 100 },
        start: { character: 0, line: 0 },
      },
      textDocument: { uri: getUri("main.tf") },
    });
  }

  function getUri(file: string) {
    return pathToFileURL(join(root, file)).href;
  }
});
