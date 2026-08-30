// tests/core/request-validate.test.ts
import { describe, expect, test } from "bun:test";
import { validateRequestSpec } from "../../src/core/request";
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

describe("validateRequestSpec", () => {
  test("accepts a minimal GET", () => {
    expect(validateRequestSpec(base()).ok).toBe(true);
  });

  test("rejects relative URL", () => {
    const r = validateRequestSpec(base({ url: "/relative" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/url/i);
  });

  test("rejects non-http(s) scheme", () => {
    const r = validateRequestSpec(base({ url: "ftp://example.com" }));
    expect(r.ok).toBe(false);
  });

  test("rejects GET with JSON body", () => {
    const r = validateRequestSpec(
      base({ body: { type: "json", value: { a: 1 } } }),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/body/i);
  });

  test("rejects DELETE with raw body", () => {
    const r = validateRequestSpec(
      base({ method: "DELETE", body: { type: "raw", value: "x" } }),
    );
    expect(r.ok).toBe(false);
  });

  test("accepts POST with JSON body", () => {
    expect(
      validateRequestSpec(
        base({ method: "POST", body: { type: "json", value: { a: 1 } } }),
      ).ok,
    ).toBe(true);
  });

  test("rejects bearer with empty token", () => {
    const r = validateRequestSpec(
      base({ auth: { type: "bearer", token: "" } }),
    );
    expect(r.ok).toBe(false);
  });

  test("rejects basic with empty username", () => {
    const r = validateRequestSpec(
      base({ auth: { type: "basic", username: "", password: "x" } }),
    );
    expect(r.ok).toBe(false);
  });

  test("accepts basic with empty password", () => {
    expect(
      validateRequestSpec(
        base({ auth: { type: "basic", username: "u", password: "" } }),
      ).ok,
    ).toBe(true);
  });

  test("returns ok:false for incomplete spec without throwing", () => {
    const incomplete = {
      method: "GET",
      url: "http://127.0.0.1/",
    } as Partial<RequestSpec>;
    let result: ReturnType<typeof validateRequestSpec> | undefined;
    expect(() => {
      result = validateRequestSpec(incomplete as RequestSpec);
    }).not.toThrow();
    expect(result?.ok).toBe(false);
    if (result && !result.ok) expect(result.error.length).toBeGreaterThan(0);
  });

  test("returns ok:false for missing body/auth/query/headers as any", () => {
    const incomplete = { method: "GET", url: "http://127.0.0.1/" } as any;
    expect(validateRequestSpec(incomplete).ok).toBe(false);
  });

  test("returns ok:false when bearer token is missing without throwing", () => {
    const spec = {
      method: "GET",
      url: "http://127.0.0.1/",
      query: [],
      headers: [],
      body: { type: "none" },
      auth: { type: "bearer" },
    } as any;
    let result: ReturnType<typeof validateRequestSpec> | undefined;
    expect(() => {
      result = validateRequestSpec(spec);
    }).not.toThrow();
    expect(result?.ok).toBe(false);
  });
});
