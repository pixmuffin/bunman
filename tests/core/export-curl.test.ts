// tests/core/export-curl.test.ts
import { describe, expect, test } from "bun:test";
import { exportCurl } from "../../src/core/export-curl";
import type { RequestSpec } from "../../src/core/types";

const postJson: RequestSpec = {
  method: "POST",
  url: "https://example.com/items",
  query: [{ name: "dry", value: "1" }],
  headers: [{ name: "X-Trace", value: "abc" }],
  body: { type: "json", value: { name: "widget" } },
  auth: { type: "bearer", token: "secret" },
};

describe("exportCurl", () => {
  test("generates curl for POST JSON with auth", () => {
    const out = exportCurl(postJson);
    expect(out.startsWith("curl ")).toBe(true);
    expect(out).toContain("-X POST");
    expect(out).toContain("dry=1");
    expect(out).toContain("-H 'Authorization: Bearer secret'");
    expect(out).toContain("-H 'X-Trace: abc'");
    expect(out).toContain("-H 'Content-Type: application/json'");
    expect(out).toContain("--data-raw '{\"name\":\"widget\"}'");
    expect(out).toContain("'https://example.com/items?dry=1'");
  });

  test("omits -X for GET", () => {
    const out = exportCurl({
      method: "GET",
      url: "https://example.com/",
      query: [],
      headers: [],
      body: { type: "none" },
      auth: { type: "none" },
    });
    expect(out).not.toContain("-X ");
  });
});
