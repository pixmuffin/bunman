import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sendRequest } from "../../src/core/send";
import type { RequestSpec } from "../../src/core/types";
import { startEchoServer } from "../helpers/echo-server";

let baseUrl = "";
let stop = () => {};

beforeAll(async () => {
  const s = await startEchoServer();
  baseUrl = s.baseUrl;
  stop = s.stop;
});

afterAll(() => stop());

function spec(over: Partial<RequestSpec> & { url?: string }): RequestSpec {
  return {
    method: "GET",
    url: over.url ?? baseUrl,
    query: [],
    headers: [],
    body: { type: "none" },
    auth: { type: "none" },
    ...over,
  };
}

describe("sendRequest", () => {
  test("returns response for 200", async () => {
    const out = await sendRequest(spec({ method: "GET", url: `${baseUrl}/` }));
    expect(out.kind).toBe("response");
    if (out.kind === "response") {
      expect(out.status).toBe(200);
      expect(out.ok).toBe(true);
      expect(out.contentType).toContain("json");
      expect(out.durationMs).toBeGreaterThanOrEqual(0);
      const body = JSON.parse(out.bodyText);
      expect(body.method).toBe("GET");
    }
  });

  test("treats 404 as response not transport error", async () => {
    const out = await sendRequest(
      spec({ url: `${baseUrl}/missing?status=404` }),
    );
    expect(out.kind).toBe("response");
    if (out.kind === "response") {
      expect(out.status).toBe(404);
      expect(out.ok).toBe(false);
    }
  });

  test("sends JSON body and bearer auth", async () => {
    const out = await sendRequest(
      spec({
        method: "POST",
        url: `${baseUrl}/echo`,
        body: { type: "json", value: { x: 2 } },
        auth: { type: "bearer", token: "abc" },
      }),
    );
    expect(out.kind).toBe("response");
    if (out.kind === "response") {
      const body = JSON.parse(out.bodyText);
      expect(body.body).toBe('{"x":2}');
      expect(body.headers["authorization"]).toBe("Bearer abc");
    }
  });

  test("returns transport_error for connection refused", async () => {
    const out = await sendRequest(
      spec({ url: "http://127.0.0.1:1/" }),
    );
    expect(out.kind).toBe("transport_error");
    if (out.kind === "transport_error") {
      expect(out.message.length).toBeGreaterThan(0);
    }
  });

  test("throws on invalid spec", async () => {
    expect(
      sendRequest(spec({ url: "not-a-url" })),
    ).rejects.toThrow(/url/i);
  });
});
