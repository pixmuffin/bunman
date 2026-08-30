import { describe, expect, test } from "bun:test";
import { parseArgv } from "../../src/cli/parse";

describe("parseArgv", () => {
  test("parses send with json and bearer", () => {
    const cmd = parseArgv([
      "send",
      "--method",
      "POST",
      "--url",
      "https://example.com",
      "--json",
      '{"a":1}',
      "--bearer",
      "tok",
      "--header",
      "X-A: 1",
      "--query",
      "q=hi",
    ]);
    expect(cmd.type).toBe("send");
    if (cmd.type === "send") {
      expect(cmd.spec.method).toBe("POST");
      expect(cmd.spec.body).toEqual({ type: "json", value: { a: 1 } });
      expect(cmd.spec.auth).toEqual({ type: "bearer", token: "tok" });
      expect(cmd.spec.headers).toEqual([{ name: "X-A", value: "1" }]);
      expect(cmd.spec.query).toEqual([{ name: "q", value: "hi" }]);
    }
  });

  test("parses export curl --id", () => {
    const cmd = parseArgv(["export", "curl", "--id", "abc"]);
    expect(cmd).toEqual({ type: "export", format: "curl", id: "abc" });
  });

  test("parses ui --port", () => {
    expect(parseArgv(["ui", "--port", "9000"])).toEqual({
      type: "ui",
      port: 9000,
    });
  });

  test("returns error when send missing url", () => {
    const cmd = parseArgv(["send"]);
    expect(cmd.type).toBe("error");
  });
});
