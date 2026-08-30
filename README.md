# bunman

A simple Postman-like HTTP client for **local use only**. Send requests from the CLI or a browser UI, inspect responses, export `curl` / `fetch` snippets, and keep a local request history — all backed by one shared core engine.

**This is not a hosted service.** Everything runs on your machine; history is stored in a local JSON file.

## Requirements

- [Bun](https://bun.sh) (v1.0+)

## Install

Clone the repo and install dependencies:

```bash
bun install
```

Run commands via the package script or the bin entry:

```bash
bun run bunman -- help
# or, after linking: bunman help
```

## CLI examples

### Send a request

```bash
bun run src/cli/index.ts send --method GET --url https://example.com
```

With headers, query params, and JSON body:

```bash
bun run src/cli/index.ts send \
  --method POST \
  --url https://httpbin.org/post \
  --header "Content-Type: application/json" \
  --query foo=bar \
  --json '{"hello":"world"}'
```

Bearer auth:

```bash
bun run src/cli/index.ts send \
  --url https://api.example.com/data \
  --bearer "$TOKEN"
```

### History

List recent requests (newest first):

```bash
bun run src/cli/index.ts history
```

Show one entry by id:

```bash
bun run src/cli/index.ts history <id>
```

Re-send a past request:

```bash
bun run src/cli/index.ts replay <id>
```

### Export

Generate a `curl` command from flags:

```bash
bun run src/cli/index.ts export curl --method GET --url https://example.com
```

Generate a `fetch` snippet:

```bash
bun run src/cli/index.ts export fetch --method POST --url https://example.com --json '{"a":1}'
```

Export from a history entry:

```bash
bun run src/cli/index.ts export curl --id <id>
```

### Web UI

Start the local web UI (default **http://127.0.0.1:8787**):

```bash
bun run ui
# or
bun run src/cli/index.ts ui
```

Use another port:

```bash
bun run ui -- --port 9000
# or
bun run src/cli/index.ts ui --port 9000
```

The UI provides the same send, history, and export features in a single page. Press `Ctrl+C` to stop the server.

## History location

Request history is persisted at:

```
~/.bunman/history.json
```

Override the directory with the `BUNMAN_HOME` environment variable (useful for tests or a custom data dir):

```bash
export BUNMAN_HOME=/path/to/my-bunman-data
```

The CLI and web UI on the same machine share this file. Up to **50** entries are kept (oldest dropped first).

## Development

Run the test suite (uses a local echo server — no external network in CI):

```bash
bun test
```

Start the UI directly:

```bash
bun run ui
```

## License

Private project (v0.1.0).
