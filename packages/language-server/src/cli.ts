#!/usr/bin/env node
import { createConnection, ProposedFeatures } from "vscode-languageserver/node";

import { startServer } from "./server";

startServer(
  createConnection(ProposedFeatures.all, process.stdin, process.stdout)
);
