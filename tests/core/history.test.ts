// tests/core/history.test.ts
import { describe, expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHistoryStore } from "../../src/core/history";
import type { RequestSpec } from "../../src/core/types";

const sampleSpec: RequestSpec = {
  method: "GET",
  url: "https://example.com/",
  query: [],
  headers: [],
  body: { type: "none" },
  auth: { type: "none" },
};

describe("history store", () => {
  test("append, list newest first, get by id", async () => {
    const homeDir = await mkdtemp(join(tmpdir(), "bunman-"));
    const store = createHistoryStore({ homeDir, maxEntries: 50 });
    const a = await store.append({
      spec: sampleSpec,
      outcome: { type: "response", status: 200, durationMs: 1 },
    });
    const b = await store.append({
      spec: { ...sampleSpec, method: "POST" },
      outcome: { type: "transport_error", message: "fail", durationMs: 2 },
    });
    const list = await store.list();
    expect(list.map((e) => e.id)).toEqual([b.id, a.id]);
    expect(await store.get(a.id)).toEqual(a);
  });

  test("caps at maxEntries", async () => {
    const homeDir = await mkdtemp(join(tmpdir(), "bunman-"));
    const store = createHistoryStore({ homeDir, maxEntries: 3 });
    for (let i = 0; i < 5; i++) {
      await store.append({
        spec: sampleSpec,
        outcome: { type: "response", status: 200, durationMs: i },
      });
    }
    const list = await store.list();
    expect(list.length).toBe(3);
    expect(list.map((e) => e.outcome)).toEqual([
      { type: "response", status: 200, durationMs: 4 },
      { type: "response", status: 200, durationMs: 3 },
      { type: "response", status: 200, durationMs: 2 },
    ]);
  });

  test("corrupt file yields empty list and warns", async () => {
    const homeDir = await mkdtemp(join(tmpdir(), "bunman-"));
    await writeFile(join(homeDir, "history.json"), "{not json", "utf8");
    const warnings: string[] = [];
    const store = createHistoryStore({
      homeDir,
      warn: (m) => warnings.push(m),
    });
    expect(await store.list()).toEqual([]);
    expect(warnings.length).toBeGreaterThan(0);
  });

  test("clear empties history", async () => {
    const homeDir = await mkdtemp(join(tmpdir(), "bunman-"));
    const store = createHistoryStore({ homeDir });
    await store.append({
      spec: sampleSpec,
      outcome: { type: "response", status: 200, durationMs: 1 },
    });
    await store.clear();
    expect(await store.list()).toEqual([]);
  });

  test("append warns and does not throw when history dir is not writable", async () => {
    const tmp = await mkdtemp(join(tmpdir(), "bunman-"));
    const homeDir = join(tmp, "not-a-dir");
    await writeFile(homeDir, "blocked", "utf8");
    const warnings: string[] = [];
    const store = createHistoryStore({
      homeDir,
      warn: (m) => warnings.push(m),
    });
    const entry = await store.append({
      spec: sampleSpec,
      outcome: { type: "response", status: 200, durationMs: 1 },
    });
    expect(entry.id).toBeTruthy();
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.join(" ")).toMatch(/history/i);
  });
});
