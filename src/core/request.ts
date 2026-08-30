// src/core/request.ts
import type { HttpMethod, RequestSpec, ResolvedRequest } from "./types";

function headerMap(headers: RequestSpec["headers"]): Record<string, string> {
  const out: Record<string, string> = {};
  const index = new Map<string, string>(); // lower -> canonical key
  for (const { name, value } of headers) {
    const lower = name.toLowerCase();
    const existing = index.get(lower);
    if (existing) delete out[existing];
    index.set(lower, name);
    out[name] = value;
  }
  return out;
}

function setHeader(
  headers: Record<string, string>,
  name: string,
  value: string,
): void {
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === name.toLowerCase()) delete headers[key];
  }
  headers[name] = value;
}

function hasHeader(headers: Record<string, string>, name: string): boolean {
  return Object.keys(headers).some((k) => k.toLowerCase() === name.toLowerCase());
}

export function buildResolvedRequest(spec: RequestSpec): ResolvedRequest {
  const url = new URL(spec.url);
  for (const { name, value } of spec.query) {
    url.searchParams.append(name, value);
  }

  const headers = headerMap(spec.headers);

  if (spec.auth.type === "bearer") {
    setHeader(headers, "Authorization", `Bearer ${spec.auth.token}`);
  } else if (spec.auth.type === "basic") {
    const token = Buffer.from(
      `${spec.auth.username}:${spec.auth.password}`,
    ).toString("base64");
    setHeader(headers, "Authorization", `Basic ${token}`);
  }

  let body: string | undefined;
  if (spec.body.type === "json") {
    body = JSON.stringify(spec.body.value);
    if (!hasHeader(headers, "Content-Type")) {
      setHeader(headers, "Content-Type", "application/json");
    }
  } else if (spec.body.type === "form") {
    const params = new URLSearchParams();
    for (const { name, value } of spec.body.fields) {
      params.append(name, value);
    }
    body = params.toString();
    if (!hasHeader(headers, "Content-Type")) {
      setHeader(headers, "Content-Type", "application/x-www-form-urlencoded");
    }
  } else if (spec.body.type === "raw") {
    body = spec.body.value;
    if (!hasHeader(headers, "Content-Type")) {
      setHeader(
        headers,
        "Content-Type",
        spec.body.contentType ?? "text/plain",
      );
    }
  }

  return {
    url: url.toString(),
    method: spec.method as HttpMethod,
    headers,
    body,
  };
}

const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);

export function validateRequestSpec(
  spec: RequestSpec,
): { ok: true } | { ok: false; error: string } {
  if (spec == null || typeof spec !== "object") {
    return { ok: false, error: "Invalid request spec" };
  }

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

  if (!Array.isArray(spec.query)) {
    return { ok: false, error: "query must be an array" };
  }
  if (!Array.isArray(spec.headers)) {
    return { ok: false, error: "headers must be an array" };
  }

  const body = spec.body;
  if (body == null || typeof body !== "object" || typeof (body as { type?: unknown }).type !== "string") {
    return { ok: false, error: "Invalid or missing body" };
  }

  const auth = spec.auth;
  if (auth == null || typeof auth !== "object" || typeof (auth as { type?: unknown }).type !== "string") {
    return { ok: false, error: "Invalid or missing auth" };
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

  if (spec.auth.type === "bearer") {
    const token = (spec.auth as { token?: unknown }).token;
    if (typeof token !== "string" || !token.trim()) {
      return { ok: false, error: "Bearer token is required" };
    }
  }
  if (spec.auth.type === "basic") {
    const username = (spec.auth as { username?: unknown }).username;
    if (typeof username !== "string" || !username) {
      return { ok: false, error: "Basic auth username is required" };
    }
  }

  return { ok: true };
}
