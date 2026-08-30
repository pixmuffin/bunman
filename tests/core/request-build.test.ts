// tests/core/request-build.test.ts
import { describe, expect, test } from "bun:test";
import { buildResolvedRequest } from "../../src/core/request";
import type { RequestSpec } from "../../src/core/types";

function base(over: Partial<RequestSpec> = {}): RequestSpec {
  return {
    method: "GET",
    url: "https://example.com/api",
    query: [],
    headers: [],
    body: { type: "none" },
    auth: { type: "none" },
    ...over,
  };
}

describe("buildResolvedRequest", () => {
  test("merges query params into URL", () => {
    const r = buildResolvedRequest(
      base({
        url: "https://example.com/api?existing=1",
        query: [{ name: "q", value: "hi" }],
      }),
    );
    const u = new URL(r.url);
    expect(u.searchParams.get("existing")).toBe("1");
    expect(u.searchParams.get("q")).toBe("hi");
  });

  test("applies bearer auth", () => {
    const r = buildResolvedRequest(
      base({ auth: { type: "bearer", token: "tok" } }),
    );
    expect(r.headers["Authorization"]).toBe("Bearer tok");
  });

  test("applies basic auth", () => {
    const r = buildResolvedRequest(
      base({ auth: { type: "basic", username: "u", password: "p" } }),
    );
    expect(r.headers["Authorization"]).toBe(
      `Basic ${Buffer.from("u:p").toString("base64")}`,
    );
  });

  test("auth overrides Authorization header", () => {
    const r = buildResolvedRequest(
      base({
        headers: [{ name: "Authorization", value: "Bearer old" }],
        auth: { type: "bearer", token: "new" },
      }),
    );
    expect(r.headers["Authorization"]).toBe("Bearer new");
  });

  test("encodes JSON body and sets content-type", () => {
    const r = buildResolvedRequest(
      base({
        method: "POST",
        body: { type: "json", value: { a: 1 } },
      }),
    );
    expect(r.body).toBe('{"a":1}');
    expect(r.headers["Content-Type"]).toBe("application/json");
  });

  test("encodes form body", () => {
    const r = buildResolvedRequest(
      base({
        method: "POST",
        body: {
          type: "form",
          fields: [
            { name: "a", value: "1" },
            { name: "b", value: "x y" },
          ],
        },
      }),
    );
    expect(r.body).toBe("a=1&b=x+y");
    expect(r.headers["Content-Type"]).toBe(
      "application/x-www-form-urlencoded",
    );
  });

  test("raw body uses explicit contentType", () => {
    const r = buildResolvedRequest(
      base({
        method: "PUT",
        body: { type: "raw", value: "<x/>", contentType: "application/xml" },
      }),
    );
    expect(r.body).toBe("<x/>");
    expect(r.headers["Content-Type"]).toBe("application/xml");
  });
});
