# bunman — Design Spec

A simple Postman-like HTTP client built with Bun: CLI + local web UI sharing one core engine. Send requests, inspect responses, export `curl` and `fetch` snippets, and keep a local request history.

**Date:** 2026-08-30  
**Status:** Approved for implementation planning  
**Runtime:** Bun (TypeScript)

---

## Goals

- Send HTTP requests (GET/POST/PUT/PATCH/DELETE) with query params, headers, body, and simple auth helpers.
- Inspect results: status, headers, body preview (pretty JSON when possible, else raw), and timing.
- Generate copy-pasteable **curl** and standard **`fetch`** scripts from the same request model.
- Offer both a **CLI** and a **local web UI** in v1, backed by one shared core.
- Persist a **local history** of recent requests for replay/edit (no named collections).

## Non-goals (v1)

- Named collections, environments, or variable substitution
- Scripted / assertion-based tests (status/JSON-path checks deferred)
- Cookie jars, OAuth, multipart file uploads
- Cloud sync, team sharing, or a published hosted service
- Heavy SPA framework; axios or other client-library exporters

---

## Architecture

Monolith package: **core engine + thin CLI and web adapters**.

```
┌─────────────┐     ┌─────────────┐
│  CLI (bin)  │     │  Web (UI)   │
│  argv/flags │     │  HTML + JS  │
└──────┬──────┘     └──────┬──────┘
       │                   │
       └─────────┬─────────┘
                 ▼
        ┌────────────────┐
        │  Core engine   │
        │  request model │
        │  send / inspect│
        │  export        │
        │  history store │
        └────────┬───────┘
                 ▼
           Bun fetch()
                 +
        ~/.bunman/history.json
```

- **Core** owns validation, request building, execution, inspection helpers, codegen, and history I/O.
- **CLI** parses argv → core → stdout / exit codes.
- **Web** is `Bun.serve` serving a static single-page UI plus in-process handlers that call the same core (no separate service package).
- History is a local JSON file shared by CLI and web on the same machine.

---

## Request model (`RequestSpec`)

Normalized shape used by send, export, history, CLI, and UI:

| Field | Notes |
|-------|--------|
| `method` | `GET` \| `POST` \| `PUT` \| `PATCH` \| `DELETE` |
| `url` | Absolute URL string |
| `query` | Key/value list merged into the URL query string |
| `headers` | Key/value list (auth may add/override `Authorization`) |
| `body` | Discriminated: `none` \| `json` \| `raw` \| `form` (application/x-www-form-urlencoded) |
| `auth` | `none` \| `bearer` (token) \| `basic` (username/password) |

**Validation (reject before network):**

- URL must be absolute and parseable (`http:` / `https:`).
- Method required and in the allowed set.
- GET/DELETE with a non-`none` body → validation error (v1 clarity).
- Bearer requires non-empty token; Basic requires username (password may be empty).

---

## Send & inspect

`sendRequest(spec) → HttpResult |` throws only for programmer misuse; operational failures return a structured error result.

**`HttpResult` (success path, including non-2xx):**

- `status`, `statusText`
- `headers` (normalized string map)
- `bodyText`
- `contentType` (from response headers when present)
- `durationMs`
- `ok` — `status` in 200–299 (informational for display; non-2xx is not a transport error)

**Inspect / preview:**

- If body looks like JSON, pretty-print for display; otherwise show raw text.
- Always surface status, headers, and timing in both adapters.

**Transport errors** (DNS, connection refused, timeout, abort): structured failure with message; default **append to history** as a failed entry so users can retry from history.

---

## Export

Pure functions from `RequestSpec` (no network):

- **`exportCurl(spec)`** — POSIX-friendly `curl` with `-X`, `-H`, and body flags as appropriate.
- **`exportFetch(spec)`** — standard `fetch(url, { method, headers, body })` snippet runnable in browser, Node, and Bun.

Exporters must reflect the same auth/header/body encoding as `sendRequest`.

---

## History

- **Store:** `~/.bunman/history.json` (or `BUNMAN_HOME` override for tests/CI).
- **Entry:** id, timestamp, `RequestSpec`, outcome summary (status or error message, duration when available).
- **Operations:** append, list (newest first), get by id, clear.
- **Cap:** keep last **50** entries (FIFO drop oldest).
- **Corrupt/missing file:** treat as empty history; log/print a warning; do not crash.

CLI: `history`, `history <id>`, `replay <id>`.  
Web: history panel loads a spec into the form; Send creates a new history entry.

---

## CLI surface

Binary name: `bunman`.

| Command | Purpose |
|---------|---------|
| `bunman send` | Build spec from flags, send, print inspect output |
| `bunman history` | List recent entries |
| `bunman history <id>` | Show one entry |
| `bunman replay <id>` | Re-send from history |
| `bunman export curl\|fetch` | Print snippet from flags or `--id` history entry |
| `bunman ui` | Start local web UI (default `http://127.0.0.1:8787`) |

Representative send flags: `--method`, `--url`, `--header` (repeatable), `--query` (repeatable), `--body` / `--json`, `--form`, `--bearer`, `--user` / `--password`, `--timeout`.

Exit codes: `0` on completed HTTP response (any status); non-zero on validation or transport failure.

---

## Web UI

- Single page served by Bun: method, URL, query editor, headers editor, body type + editor, auth fields, Send.
- Response pane: status, timing, headers, body preview.
- History list: select to populate form; actions to copy curl / copy fetch.
- Default bind: `127.0.0.1:8787`; `--port` / env override; clear error if port in use.

Handlers call core in-process (send, history, export). No separate public REST product API beyond what the UI needs.

---

## Package layout (indicative)

```
src/
  core/
    request.ts      # RequestSpec types + validation
    send.ts         # sendRequest
    inspect.ts      # preview helpers
    export-curl.ts
    export-fetch.ts
    history.ts
  cli/
    index.ts
  web/
    server.ts
    public/         # static HTML/CSS/JS
tests/
  core/             # unit + local echo-server integration
```

Exact filenames may shift during implementation; boundaries above are required.

---

## Error handling summary

| Case | Behavior |
|------|----------|
| Validation failure | No network; CLI non-zero; UI inline error |
| Non-2xx HTTP | Normal `HttpResult`; show status; allow export |
| Transport failure | Structured error; append history by default |
| History I/O failure | Warn; degrade to empty/in-memory for the session when possible |
| UI port in use | Fail with message suggesting another port |

---

## Testing strategy (TDD)

1. **Core unit tests first** (red → green → refactor): validation, auth header construction, query merge, body encoding, curl/fetch string snapshots, history cap/FIFO, corrupt-file recovery.
2. **`sendRequest` against a local Bun echo server** in tests — no external network in CI.
3. **Thin adapter checks:** CLI flag → `RequestSpec` mapping; web handler delegates to core (mock core or echo server).

No production core behavior without a failing test first.

---

## Success criteria (v1)

- [ ] CLI and web can send GET/POST/PUT/PATCH/DELETE with query, headers, json/raw/form body, Bearer/Basic auth.
- [ ] Response shows status, headers, body preview, and duration.
- [ ] Export produces correct curl and `fetch` for the current (or history) spec.
- [ ] History persists locally, lists recent requests, supports replay.
- [ ] Core covered by automated tests with red-green evidence; adapters smoke-tested.

---

## Implementation notes

- Prefer Bun built-ins (`fetch`, `Bun.serve`, file I/O) over extra dependencies unless a clear gap appears.
- Keep adapters thin: all policy lives in core so CLI and web stay feature-parity.
- Follow-up candidates (not v1): simple assertions, collections, environments, cookie jar.
