// src/core/types.ts
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type NameValue = { name: string; value: string };

export type BodySpec =
  | { type: "none" }
  | { type: "json"; value: unknown }
  | { type: "raw"; value: string; contentType?: string }
  | { type: "form"; fields: NameValue[] };

export type AuthSpec =
  | { type: "none" }
  | { type: "bearer"; token: string }
  | { type: "basic"; username: string; password: string };

export type RequestSpec = {
  method: HttpMethod;
  url: string;
  query: NameValue[];
  headers: NameValue[];
  body: BodySpec;
  auth: AuthSpec;
  timeoutMs?: number;
};

export type HttpResult = {
  kind: "response";
  status: number;
  statusText: string;
  headers: Record<string, string>;
  bodyText: string;
  contentType: string | null;
  durationMs: number;
  ok: boolean;
};

export type TransportFailure = {
  kind: "transport_error";
  message: string;
  durationMs: number;
};

export type SendOutcome = HttpResult | TransportFailure;

export type HistoryOutcome =
  | { type: "response"; status: number; durationMs: number }
  | { type: "transport_error"; message: string; durationMs: number };

export type HistoryEntry = {
  id: string;
  timestamp: string;
  spec: RequestSpec;
  outcome: HistoryOutcome;
};

export type ResolvedRequest = {
  url: string;
  method: HttpMethod;
  headers: Record<string, string>;
  body: string | undefined;
};
