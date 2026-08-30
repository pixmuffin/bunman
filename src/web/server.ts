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
  await history.append({ spec, outcome: outcomeFromSend(outcome) });

  const preview =
    outcome.kind === "response"
      ? previewBody(outcome.bodyText, outcome.contentType)
      : outcome.message;

  return json({ outcome, preview });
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
          return handleSend(req, history);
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
          return handleExport(req);
        }

        return json({ error: "Not found" }, 404);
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
