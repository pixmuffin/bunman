import { describe, expect, test } from "bun:test";
import { previewBody } from "../../src/core/inspect";

describe("previewBody", () => {
  test("pretty-prints JSON content-type", () => {
    expect(previewBody('{"a":1}', "application/json")).toBe('{\n  "a": 1\n}');
  });

  test("pretty-prints JSON without content-type when parseable", () => {
    expect(previewBody("[1,2]", null)).toBe("[\n  1,\n  2\n]");
  });

  test("returns raw text when not JSON", () => {
    expect(previewBody("hello", "text/plain")).toBe("hello");
  });
});
