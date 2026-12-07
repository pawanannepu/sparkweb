import { describe, expect, it } from "vitest";
import { normalizeAddressBarPath, resolveAppRoute } from "./preview-route";

describe("preview routes", () => {
  it.each([
    ["", "/"],
    ["about", "/about"],
    ["/todos?filter=done", "/todos?filter=done"],
    ["#pricing", "/#pricing"],
    ["https://app--5173.webcontainer.io/settings?tab=2#x", "/settings?tab=2#x"],
  ])("normalizes %j to %j", (input, expected) => {
    expect(normalizeAddressBarPath(input)).toBe(expected);
  });

  it("joins routes onto the preview origin and never leaves it", () => {
    expect(resolveAppRoute("https://app--5173.webcontainer.io/", "/todos/1")).toBe(
      "https://app--5173.webcontainer.io/todos/1"
    );
    expect(resolveAppRoute("http://spv-abc.localhost:3000/", "//evil.example/x")).toBe(
      "http://spv-abc.localhost:3000/"
    );
  });
});
