// tests/core/export-fetch.test.ts
import { describe, expect, test } from "bun:test";
import { exportFetch } from "../../src/core/export-fetch";
import type { RequestSpec } from "../../src/core/types";

describe("exportFetch", () => {
  test("generates fetch snippet", () => {
    const spec: RequestSpec = {
      method: "POST",
      url: "https://example.com/items",
      query: [],
      headers: [],
      body: { type: "json", value: { a: 1 } },
      auth: { type: "bearer", token: "t" },
    };
    const out = exportFetch(spec);
    expect(out).toContain("await fetch(");
    expect(out).toContain('method: "POST"');
    expect(out).toContain("Authorization");
    expect(out).toContain("Bearer t");
    expect(out).toContain('body: "{\\"a\\":1}"');
  });

  test("omits body key when none", () => {
    const out = exportFetch({
      method: "GET",
      url: "https://example.com/",
      query: [],
      headers: [],
      body: { type: "none" },
      auth: { type: "none" },
    });
    expect(out).not.toMatch(/\bbody:/);
  });
});
