// src/core/request.ts
import type { RequestSpec } from "./types";

const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);

export function validateRequestSpec(
  spec: RequestSpec,
): { ok: true } | { ok: false; error: string } {
  if (!METHODS.has(spec.method)) {
    return { ok: false, error: `Unsupported method: ${spec.method}` };
  }

  let parsed: URL;
  try {
    parsed = new URL(spec.url);
  } catch {
    return { ok: false, error: "Invalid URL" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "URL must use http or https" };
  }

  if (
    (spec.method === "GET" || spec.method === "DELETE") &&
    spec.body.type !== "none"
  ) {
    return {
      ok: false,
      error: `${spec.method} requests must not include a body`,
    };
  }

  if (spec.auth.type === "bearer" && !spec.auth.token.trim()) {
    return { ok: false, error: "Bearer token is required" };
  }
  if (spec.auth.type === "basic" && !spec.auth.username) {
    return { ok: false, error: "Basic auth username is required" };
  }

  return { ok: true };
}
