import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startEchoServer } from "../helpers/echo-server";

let echoBase = "";
let stopEcho = () => {};

beforeAll(async () => {
  const echo = await startEchoServer();
  echoBase = echo.baseUrl;
  stopEcho = echo.stop;
});

afterAll(() => stopEcho());

describe("CLI send history I/O", () => {
  test("prints HTTP response and exits 0 when history cannot be written", async () => {
    const tmp = await mkdtemp(join(tmpdir(), "bunman-cli-"));
    const homeDir = join(tmp, "not-a-dir");
    await writeFile(homeDir, "blocked", "utf8");

    const proc = Bun.spawn({
      cmd: [
        "bun",
        "src/cli/index.ts",
        "send",
        "--url",
        `${echoBase}/`,
      ],
      cwd: join(import.meta.dir, "../.."),
      env: { ...process.env, BUNMAN_HOME: homeDir },
      stdout: "pipe",
      stderr: "pipe",
    });

    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);

    expect(exitCode).toBe(0);
    expect(stdout).toMatch(/Status:\s+200/);
    expect(stderr).toMatch(/history/i);
  });
});
