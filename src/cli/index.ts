#!/usr/bin/env bun
import { exportCurl } from "../core/export-curl";
import { exportFetch } from "../core/export-fetch";
import { createHistoryStore } from "../core/history";
import { previewBody } from "../core/inspect";
import { validateRequestSpec } from "../core/request";
import { sendRequest } from "../core/send";
import type { HistoryEntry, HistoryOutcome, RequestSpec, SendOutcome } from "../core/types";
import { startWebServer } from "../web/server";
import { parseArgv } from "./parse";

function printHelp(): void {
  console.log(`bunman — HTTP client

Usage:
  bunman send --url <url> [options]
  bunman history [id]
  bunman replay <id>
  bunman export curl|fetch [--id <id> | --url <url> ...]
  bunman ui [--port <port>]
  bunman help

Send options:
  --method GET|POST|PUT|PATCH|DELETE   (default GET)
  --url <url>                          required
  --header "Name: value"               repeatable
  --query name=value                   repeatable
  --json <json>                        JSON body
  --body <text>                        raw body
  --form name=value                    repeatable form body
  --bearer <token>
  --user <name> --password <pass>
  --timeout <ms>
`);
}

function printResponse(result: Extract<SendOutcome, { kind: "response" }>): void {
  console.log(`Status: ${result.status} ${result.statusText}`);
  console.log(`Duration: ${result.durationMs}ms`);
  console.log("");
  console.log("Headers:");
  for (const [name, value] of Object.entries(result.headers)) {
    console.log(`  ${name}: ${value}`);
  }
  console.log("");
  console.log("Body:");
  console.log(previewBody(result.bodyText, result.contentType));
}

function outcomeFromSend(result: SendOutcome): HistoryOutcome {
  if (result.kind === "response") {
    return { type: "response", status: result.status, durationMs: result.durationMs };
  }
  return { type: "transport_error", message: result.message, durationMs: result.durationMs };
}

async function sendAndRecord(
  spec: RequestSpec,
  history: ReturnType<typeof createHistoryStore>,
): Promise<number> {
  const valid = validateRequestSpec(spec);
  if (!valid.ok) {
    console.error(valid.error);
    return 1;
  }

  const result = await sendRequest(spec);

  if (result.kind === "response") {
    printResponse(result);
  } else {
    console.error(`Transport error: ${result.message}`);
  }

  try {
    await history.append({ spec, outcome: outcomeFromSend(result) });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`bunman: could not write history: ${message}`);
  }

  return result.kind === "response" ? 0 : 1;
}

function formatHistoryLine(entry: HistoryEntry): string {
  const summary =
    entry.outcome.type === "response"
      ? String(entry.outcome.status)
      : `ERROR ${entry.outcome.message}`;
  return `${entry.id}  ${entry.timestamp}  ${entry.spec.method}  ${entry.spec.url}  ${summary}`;
}

function printHistoryEntry(entry: HistoryEntry): void {
  console.log(formatHistoryLine(entry));
  console.log("");
  console.log(JSON.stringify(entry.spec, null, 2));
}

async function main(): Promise<number> {
  const cmd = parseArgv(Bun.argv.slice(2));
  const history = createHistoryStore();

  switch (cmd.type) {
    case "error":
      console.error(cmd.message);
      return 1;
    case "help":
      printHelp();
      return 0;
    case "send":
      return sendAndRecord(cmd.spec, history);
    case "history": {
      if (cmd.id) {
        const entry = await history.get(cmd.id);
        if (!entry) {
          console.error(`History entry not found: ${cmd.id}`);
          return 1;
        }
        printHistoryEntry(entry);
        return 0;
      }
      const entries = await history.list();
      if (entries.length === 0) {
        console.log("No history.");
        return 0;
      }
      for (const entry of entries) {
        console.log(formatHistoryLine(entry));
      }
      return 0;
    }
    case "replay": {
      const entry = await history.get(cmd.id);
      if (!entry) {
        console.error(`History entry not found: ${cmd.id}`);
        return 1;
      }
      return sendAndRecord(entry.spec, history);
    }
    case "export": {
      let spec = cmd.spec;
      if (cmd.id) {
        const entry = await history.get(cmd.id);
        if (!entry) {
          console.error(`History entry not found: ${cmd.id}`);
          return 1;
        }
        spec = entry.spec;
      }
      if (!spec) {
        console.error("export requires --id or request flags including --url");
        return 1;
      }
      const valid = validateRequestSpec(spec);
      if (!valid.ok) {
        console.error(valid.error);
        return 1;
      }
      console.log(cmd.format === "curl" ? exportCurl(spec) : exportFetch(spec));
      return 0;
    }
    case "ui": {
      try {
        const server = await startWebServer({ port: cmd.port, history });
        console.log(`Starting bunman UI on http://127.0.0.1:${server.port}`);
        await new Promise<void>((resolve) => {
          const shutdown = () => {
            server.stop();
            resolve();
          };
          process.once("SIGINT", shutdown);
          process.once("SIGTERM", shutdown);
        });
        return 0;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(message);
        return 1;
      }
    }
  }
}

const code = await main();
process.exit(code);
