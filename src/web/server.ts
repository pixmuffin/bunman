import { join } from "node:path";
import { exportCurl } from "../core/export-curl";
import { exportFetch } from "../core/export-fetch";
import { createHistoryStore } from "../core/history";
import { previewBody } from "../core/inspect";
import { validateRequestSpec } from "../core/request";
import { sendRequest } from "../core/send";
import type { HistoryOutcome, RequestSpec, SendOutcome } from "../core/types";

export type StartWebServerOptions = {
  port: number;
  hostname?: string;
  history?: ReturnType<typeof createHistoryStore>;
};

const PUBLIC_DIR = join(import.meta.dir, "public");

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function serveStatic(filename: string): Response {
  const file = Bun.file(join(PUBLIC_DIR, filename));
  return new Response(file);
}

function outcomeFromSend(result: SendOutcome): HistoryOutcome {
  if (result.kind === "response") {
    return { type: "response", status: result.status, durationMs: result.durationMs };
  }
  return { type: "transport_error", message: result.message, durationMs: result.durationMs };
}

function errorStatus(err: unknown): number {
  if (err instanceof SyntaxError) return 400;
  return 500;
}

export function parseWebServerArgv(
  argv: string[],
): { port: number } | { error: string } {
  let port = 8787;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--port") {
      const raw = argv[i + 1];
      if (raw === undefined || raw.startsWith("--")) {
        return { error: "Missing value for --port" };
      }
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 0 || n > 65535) {
        return { error: `Invalid --port: ${raw}` };
      }
      port = n;
      i++;
    }
  }
  return { port };
}

async function handleSend(
  req: Request,
  history: ReturnType<typeof createHistoryStore>,
): Promise<Response> {
  let spec: RequestSpec;
  try {
    spec = (await req.json()) as RequestSpec;
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const valid = validateRequestSpec(spec);
  if (!valid.ok) {
    return json({ error: valid.error }, 400);
  }

  const outcome = await sendRequest(spec);
  const preview =
    outcome.kind === "response"
      ? previewBody(outcome.bodyText, outcome.contentType)
      : outcome.message;

  let warning: string | undefined;
  try {
    await history.append({ spec, outcome: outcomeFromSend(outcome) });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    warning = `Could not write history: ${message}`;
    console.warn(`bunman: ${warning}`);
  }

  return json(warning ? { outcome, preview, warning } : { outcome, preview });
}

async function handleExport(req: Request): Promise<Response> {
  let body: { format?: string; spec?: RequestSpec };
  try {
    body = (await req.json()) as { format?: string; spec?: RequestSpec };
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  if (body.format !== "curl" && body.format !== "fetch") {
    return json({ error: "format must be curl or fetch" }, 400);
  }
  if (!body.spec) {
    return json({ error: "spec is required" }, 400);
  }

  const valid = validateRequestSpec(body.spec);
  if (!valid.ok) {
    return json({ error: valid.error }, 400);
  }

  const script =
    body.format === "curl" ? exportCurl(body.spec) : exportFetch(body.spec);
  return json({ script });
}

export async function startWebServer(
  options: StartWebServerOptions,
): Promise<{ stop: () => void; port: number }> {
  const hostname = options.hostname ?? "127.0.0.1";
  const history = options.history ?? createHistoryStore();

  let server: ReturnType<typeof Bun.serve>;
  try {
    server = Bun.serve({
      port: options.port,
      hostname,
      async fetch(req) {
        try {
          const url = new URL(req.url);
          const path = url.pathname;

          if (req.method === "GET" && path === "/") {
            return serveStatic("index.html");
          }
          if (req.method === "GET" && path === "/app.js") {
            return serveStatic("app.js");
          }
          if (req.method === "GET" && path === "/styles.css") {
            return serveStatic("styles.css");
          }
          if (req.method === "POST" && path === "/api/send") {
            return await handleSend(req, history);
          }
          if (req.method === "GET" && path === "/api/history") {
            return json(await history.list());
          }
          const historyMatch = /^\/api\/history\/([^/]+)$/.exec(path);
          if (req.method === "GET" && historyMatch) {
            const entry = await history.get(decodeURIComponent(historyMatch[1]!));
            if (!entry) return json({ error: "History entry not found" }, 404);
            return json(entry);
          }
          if (req.method === "POST" && path === "/api/export") {
            return await handleExport(req);
          }

          return json({ error: "Not found" }, 404);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return json({ error: message }, errorStatus(err));
        }
      },
    });
  } catch (err) {
    const original = err instanceof Error ? err.message : String(err);
    if (/in use|EADDRINUSE/i.test(original)) {
      throw new Error(
        `Port ${options.port} is already in use. Try a different --port.`,
      );
    }
    throw err;
  }

  return {
    port: server.port,
    stop: () => {
      server.stop(true);
    },
  };
}

if (import.meta.main) {
  const parsed = parseWebServerArgv(Bun.argv.slice(2));
  if ("error" in parsed) {
    console.error(parsed.error);
    process.exit(1);
  }
  try {
    const server = await startWebServer({
      port: parsed.port,
      hostname: "127.0.0.1",
    });
    console.log(`Starting bunman UI on http://127.0.0.1:${server.port}`);
    await new Promise<void>((resolve) => {
      const shutdown = () => {
        server.stop();
        resolve();
      };
      process.once("SIGINT", shutdown);
      process.once("SIGTERM", shutdown);
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(message);
    process.exit(1);
  }
}
