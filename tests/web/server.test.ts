import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHistoryStore } from "../../src/core/history";
import { parseWebServerArgv, startWebServer } from "../../src/web/server";
import { startEchoServer } from "../helpers/echo-server";

let stopUi = () => {};
let stopEcho = () => {};
let uiPort = 0;
let echoBase = "";

function spec(over: Record<string, unknown> = {}) {
  return {
    method: "GET",
    url: `${echoBase}/`,
    query: [],
    headers: [],
    body: { type: "none" },
    auth: { type: "none" },
    ...over,
  };
}

beforeAll(async () => {
  const echo = await startEchoServer();
  echoBase = echo.baseUrl;
  stopEcho = echo.stop;
  const homeDir = await mkdtemp(join(tmpdir(), "bunman-ui-"));
  const history = createHistoryStore({ homeDir });
  const ui = await startWebServer({ port: 0, history });
  uiPort = ui.port;
  stopUi = ui.stop;
});

afterAll(() => {
  stopUi();
  stopEcho();
});

describe("parseWebServerArgv", () => {
  test("defaults port to 8787", () => {
    expect(parseWebServerArgv([])).toEqual({ port: 8787 });
  });

  test("parses --port", () => {
    expect(parseWebServerArgv(["--port", "9000"])).toEqual({ port: 9000 });
  });

  test("rejects invalid --port", () => {
    const parsed = parseWebServerArgv(["--port", "nope"]);
    expect("error" in parsed).toBe(true);
  });
});

describe("web server", () => {
  test("POST /api/send echoes via core", async () => {
    const res = await fetch(`http://127.0.0.1:${uiPort}/api/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        method: "GET",
        url: `${echoBase}/`,
        query: [],
        headers: [],
        body: { type: "none" },
        auth: { type: "none" },
      }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.outcome.kind).toBe("response");
  });

  test("POST /api/export returns curl", async () => {
    const res = await fetch(`http://127.0.0.1:${uiPort}/api/export`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        format: "curl",
        spec: {
          method: "GET",
          url: "https://example.com/",
          query: [],
          headers: [],
          body: { type: "none" },
          auth: { type: "none" },
        },
      }),
    });
    const data = await res.json();
    expect(data.script).toContain("curl ");
  });

  test("GET / serves index.html", async () => {
    const res = await fetch(`http://127.0.0.1:${uiPort}/`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toMatch(/<select[^>]*id="method"/);
    expect(html).toMatch(/id="url"/);
    expect(html).toMatch(/id="send"/);
    expect(html).toContain("Copy curl");
    expect(html).toContain("Copy fetch");
  });

  test("serves /app.js and /styles.css", async () => {
    const js = await fetch(`http://127.0.0.1:${uiPort}/app.js`);
    expect(js.status).toBe(200);
    const jsText = await js.text();
    expect(jsText.length).toBeGreaterThan(0);

    const css = await fetch(`http://127.0.0.1:${uiPort}/styles.css`);
    expect(css.status).toBe(200);
    const cssText = await css.text();
    expect(cssText.length).toBeGreaterThan(0);
  });

  test("POST /api/send returns preview and appends history", async () => {
    const res = await fetch(`http://127.0.0.1:${uiPort}/api/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(spec()),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.outcome.kind).toBe("response");
    expect(typeof data.preview).toBe("string");
    expect(data.preview.length).toBeGreaterThan(0);

    const listRes = await fetch(`http://127.0.0.1:${uiPort}/api/history`);
    expect(listRes.status).toBe(200);
    const entries = await listRes.json();
    expect(Array.isArray(entries)).toBe(true);
    expect(entries.length).toBeGreaterThan(0);

    const one = await fetch(
      `http://127.0.0.1:${uiPort}/api/history/${entries[0].id}`,
    );
    expect(one.status).toBe(200);
    const entry = await one.json();
    expect(entry.id).toBe(entries[0].id);
    expect(entry.spec.url).toBe(`${echoBase}/`);
  });

  test("GET /api/history/:id returns 404 for missing", async () => {
    const res = await fetch(
      `http://127.0.0.1:${uiPort}/api/history/does-not-exist`,
    );
    expect(res.status).toBe(404);
  });

  test("POST /api/send rejects invalid spec", async () => {
    const res = await fetch(`http://127.0.0.1:${uiPort}/api/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(spec({ url: "not-a-url" })),
    });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBeTruthy();
  });

  test("POST /api/export returns fetch", async () => {
    const res = await fetch(`http://127.0.0.1:${uiPort}/api/export`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        format: "fetch",
        spec: spec({ url: "https://example.com/" }),
      }),
    });
    const data = await res.json();
    expect(data.script).toContain("fetch(");
  });

  test("port in use mentions --port", async () => {
    await expect(startWebServer({ port: uiPort })).rejects.toThrow(/--port/);
  });

  test("POST /api/send returns 400 JSON for incomplete spec", async () => {
    const res = await fetch(`http://127.0.0.1:${uiPort}/api/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ method: "GET", url: `${echoBase}/` }),
    });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(typeof data.error).toBe("string");
    expect(data.error.length).toBeGreaterThan(0);
  });
});

describe("web server history I/O degrade", () => {
  test("POST /api/send still returns outcome when append throws", async () => {
    const echo = await startEchoServer();
    const history = {
      async append() {
        throw new Error("EACCES: permission denied");
      },
      async list() {
        return [];
      },
      async get() {
        return null;
      },
      async clear() {},
    };
    const ui = await startWebServer({
      port: 0,
      history: history as ReturnType<typeof createHistoryStore>,
    });
    try {
      const res = await fetch(`http://127.0.0.1:${ui.port}/api/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          method: "GET",
          url: `${echo.baseUrl}/`,
          query: [],
          headers: [],
          body: { type: "none" },
          auth: { type: "none" },
        }),
      });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.outcome.kind).toBe("response");
      expect(typeof data.preview).toBe("string");
    } finally {
      ui.stop();
      echo.stop();
    }
  });

  test("unexpected handler throw returns JSON error not empty 500", async () => {
    const history = {
      async append() {
        return {
          id: "x",
          timestamp: new Date().toISOString(),
          spec: {
            method: "GET" as const,
            url: "http://127.0.0.1/",
            query: [],
            headers: [],
            body: { type: "none" as const },
            auth: { type: "none" as const },
          },
          outcome: { type: "response" as const, status: 200, durationMs: 1 },
        };
      },
      async list() {
        throw new Error("disk exploded");
      },
      async get() {
        return null;
      },
      async clear() {},
    };
    const ui = await startWebServer({
      port: 0,
      history: history as ReturnType<typeof createHistoryStore>,
    });
    try {
      const res = await fetch(`http://127.0.0.1:${ui.port}/api/history`);
      expect(res.status).toBe(500);
      const data = await res.json();
      expect(typeof data.error).toBe("string");
      expect(data.error.length).toBeGreaterThan(0);
    } finally {
      ui.stop();
    }
  });
});
