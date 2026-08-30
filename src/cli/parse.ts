import type { AuthSpec, BodySpec, HttpMethod, NameValue, RequestSpec } from "../core/types";

export type CliCommand =
  | { type: "send"; spec: RequestSpec }
  | { type: "history"; id?: string }
  | { type: "replay"; id: string }
  | { type: "export"; format: "curl" | "fetch"; spec?: RequestSpec; id?: string }
  | { type: "ui"; port: number }
  | { type: "help" }
  | { type: "error"; message: string };

const METHODS = new Set<string>(["GET", "POST", "PUT", "PATCH", "DELETE"]);

type ParsedFlags = {
  method?: string;
  url?: string;
  headers: NameValue[];
  query: NameValue[];
  json?: unknown;
  body?: string;
  form: NameValue[];
  bearer?: string;
  user?: string;
  password?: string;
  timeout?: number;
  port?: number;
  id?: string;
  positionals: string[];
};

function takeValue(
  args: string[],
  i: number,
  flag: string,
): { value: string; next: number } | { error: string } {
  const value = args[i + 1];
  if (value === undefined || value.startsWith("--")) {
    return { error: `Missing value for ${flag}` };
  }
  return { value, next: i + 1 };
}

function splitHeader(raw: string): NameValue | { error: string } {
  const idx = raw.indexOf(":");
  if (idx === -1) return { error: `Invalid header (expected Name: value): ${raw}` };
  const name = raw.slice(0, idx).trim();
  const value = raw.slice(idx + 1).trim();
  if (!name) return { error: `Invalid header (empty name): ${raw}` };
  return { name, value };
}

function splitPair(raw: string, label: string): NameValue | { error: string } {
  const idx = raw.indexOf("=");
  if (idx === -1) return { error: `Invalid ${label} (expected name=value): ${raw}` };
  const name = raw.slice(0, idx);
  const value = raw.slice(idx + 1);
  if (!name) return { error: `Invalid ${label} (empty name): ${raw}` };
  return { name, value };
}

function walkFlags(args: string[]): ParsedFlags | { error: string } {
  const out: ParsedFlags = {
    headers: [],
    query: [],
    form: [],
    positionals: [],
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (!arg.startsWith("--")) {
      out.positionals.push(arg);
      continue;
    }

    switch (arg) {
      case "--method": {
        const taken = takeValue(args, i, arg);
        if ("error" in taken) return taken;
        out.method = taken.value;
        i = taken.next;
        break;
      }
      case "--url": {
        const taken = takeValue(args, i, arg);
        if ("error" in taken) return taken;
        out.url = taken.value;
        i = taken.next;
        break;
      }
      case "--header": {
        const taken = takeValue(args, i, arg);
        if ("error" in taken) return taken;
        const header = splitHeader(taken.value);
        if ("error" in header) return header;
        out.headers.push(header);
        i = taken.next;
        break;
      }
      case "--query": {
        const taken = takeValue(args, i, arg);
        if ("error" in taken) return taken;
        const pair = splitPair(taken.value, "query");
        if ("error" in pair) return pair;
        out.query.push(pair);
        i = taken.next;
        break;
      }
      case "--json": {
        const taken = takeValue(args, i, arg);
        if ("error" in taken) return taken;
        try {
          out.json = JSON.parse(taken.value);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return { error: `Invalid JSON body: ${message}` };
        }
        i = taken.next;
        break;
      }
      case "--body": {
        const taken = takeValue(args, i, arg);
        if ("error" in taken) return taken;
        out.body = taken.value;
        i = taken.next;
        break;
      }
      case "--form": {
        const taken = takeValue(args, i, arg);
        if ("error" in taken) return taken;
        const pair = splitPair(taken.value, "form");
        if ("error" in pair) return pair;
        out.form.push(pair);
        i = taken.next;
        break;
      }
      case "--bearer": {
        const taken = takeValue(args, i, arg);
        if ("error" in taken) return taken;
        out.bearer = taken.value;
        i = taken.next;
        break;
      }
      case "--user": {
        const taken = takeValue(args, i, arg);
        if ("error" in taken) return taken;
        out.user = taken.value;
        i = taken.next;
        break;
      }
      case "--password": {
        const taken = takeValue(args, i, arg);
        if ("error" in taken) return taken;
        out.password = taken.value;
        i = taken.next;
        break;
      }
      case "--timeout": {
        const taken = takeValue(args, i, arg);
        if ("error" in taken) return taken;
        const timeout = Number(taken.value);
        if (!Number.isFinite(timeout) || timeout < 0) {
          return { error: `Invalid --timeout: ${taken.value}` };
        }
        out.timeout = timeout;
        i = taken.next;
        break;
      }
      case "--port": {
        const taken = takeValue(args, i, arg);
        if ("error" in taken) return taken;
        const port = Number(taken.value);
        if (!Number.isInteger(port) || port < 0 || port > 65535) {
          return { error: `Invalid --port: ${taken.value}` };
        }
        out.port = port;
        i = taken.next;
        break;
      }
      case "--id": {
        const taken = takeValue(args, i, arg);
        if ("error" in taken) return taken;
        out.id = taken.value;
        i = taken.next;
        break;
      }
      default:
        return { error: `Unknown flag: ${arg}` };
    }
  }

  return out;
}

function resolveAuth(flags: ParsedFlags): AuthSpec {
  if (flags.bearer !== undefined) return { type: "bearer", token: flags.bearer };
  if (flags.user !== undefined) {
    return { type: "basic", username: flags.user, password: flags.password ?? "" };
  }
  return { type: "none" };
}

function resolveBody(flags: ParsedFlags): BodySpec {
  if (flags.json !== undefined) return { type: "json", value: flags.json };
  if (flags.form.length > 0) return { type: "form", fields: flags.form };
  if (flags.body !== undefined) return { type: "raw", value: flags.body };
  return { type: "none" };
}

function resolveMethod(flags: ParsedFlags): HttpMethod | { error: string } {
  const raw = (flags.method ?? "GET").toUpperCase();
  if (!METHODS.has(raw)) return { error: `Unsupported method: ${flags.method}` };
  return raw as HttpMethod;
}

function buildSpec(flags: ParsedFlags): RequestSpec | { error: string } {
  const method = resolveMethod(flags);
  if (typeof method === "object") return method;
  if (!flags.url) return { error: "--url is required" };
  const spec: RequestSpec = {
    method,
    url: flags.url,
    query: flags.query,
    headers: flags.headers,
    body: resolveBody(flags),
    auth: resolveAuth(flags),
  };
  if (flags.timeout !== undefined) spec.timeoutMs = flags.timeout;
  return spec;
}

export function parseArgv(argv: string[]): CliCommand {
  if (argv.length === 0 || argv[0] === "help" || argv[0] === "--help" || argv[0] === "-h") {
    return { type: "help" };
  }

  const command = argv[0]!;
  const flags = walkFlags(argv.slice(1));
  if ("error" in flags) return { type: "error", message: flags.error };

  switch (command) {
    case "send": {
      const spec = buildSpec(flags);
      if ("error" in spec) return { type: "error", message: spec.error };
      return { type: "send", spec };
    }
    case "history": {
      const id = flags.id ?? flags.positionals[0];
      return id ? { type: "history", id } : { type: "history" };
    }
    case "replay": {
      const id = flags.id ?? flags.positionals[0];
      if (!id) return { type: "error", message: "replay requires a history id" };
      return { type: "replay", id };
    }
    case "export": {
      const format = flags.positionals[0];
      if (format !== "curl" && format !== "fetch") {
        return { type: "error", message: "export requires format: curl or fetch" };
      }
      if (flags.id) return { type: "export", format, id: flags.id };
      const spec = buildSpec(flags);
      if ("error" in spec) return { type: "error", message: spec.error };
      return { type: "export", format, spec };
    }
    case "ui": {
      return { type: "ui", port: flags.port ?? 8787 };
    }
    default:
      return { type: "error", message: `Unknown command: ${command}` };
  }
}
