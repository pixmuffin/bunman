import { buildResolvedRequest, validateRequestSpec } from "./request";
import type { RequestSpec, SendOutcome } from "./types";

export async function sendRequest(spec: RequestSpec): Promise<SendOutcome> {
  const valid = validateRequestSpec(spec);
  if (!valid.ok) throw new Error(valid.error);

  const resolved = buildResolvedRequest(spec);
  const started = performance.now();

  try {
    const init: RequestInit = {
      method: resolved.method,
      headers: resolved.headers,
      body: resolved.body,
    };
    if (spec.timeoutMs !== undefined) {
      init.signal = AbortSignal.timeout(spec.timeoutMs);
    }

    const res = await fetch(resolved.url, init);
    const bodyText = await res.text();
    const durationMs = Math.round(performance.now() - started);
    const headerObj: Record<string, string> = {};
    res.headers.forEach((v, k) => {
      headerObj[k] = v;
    });

    return {
      kind: "response",
      status: res.status,
      statusText: res.statusText,
      headers: headerObj,
      bodyText,
      contentType: res.headers.get("content-type"),
      durationMs,
      ok: res.ok,
    };
  } catch (err) {
    const durationMs = Math.round(performance.now() - started);
    const message = err instanceof Error ? err.message : String(err);
    return { kind: "transport_error", message, durationMs };
  }
}
