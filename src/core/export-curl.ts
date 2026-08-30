// src/core/export-curl.ts
import { buildResolvedRequest } from "./request";
import type { RequestSpec } from "./types";

function shellSingleQuote(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

export function exportCurl(spec: RequestSpec): string {
  const resolved = buildResolvedRequest(spec);
  const parts: string[] = ["curl"];

  if (resolved.method !== "GET") {
    parts.push("-X", resolved.method);
  }

  parts.push(shellSingleQuote(resolved.url));

  for (const [name, value] of Object.entries(resolved.headers)) {
    parts.push("-H", shellSingleQuote(`${name}: ${value}`));
  }

  if (resolved.body !== undefined) {
    parts.push("--data-raw", shellSingleQuote(resolved.body));
  }

  return parts.join(" ");
}
