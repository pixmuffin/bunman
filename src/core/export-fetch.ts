// src/core/export-fetch.ts
import { buildResolvedRequest } from "./request";
import type { RequestSpec } from "./types";

export function exportFetch(spec: RequestSpec): string {
  const resolved = buildResolvedRequest(spec);
  const lines: string[] = [];
  lines.push(`const response = await fetch(${JSON.stringify(resolved.url)}, {`);
  lines.push(`  method: ${JSON.stringify(resolved.method)},`);
  lines.push(`  headers: ${JSON.stringify(resolved.headers, null, 2).replace(/\n/g, "\n  ")},`);
  if (resolved.body !== undefined) {
    lines.push(`  body: '${resolved.body.replace(/'/g, "\\'")}',`);
  }
  lines.push(`});`);
  return lines.join("\n");
}
