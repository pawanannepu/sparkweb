import { describe, expect, it } from "vitest";
import {
  describeElementReference,
  formatElementLocation,
  MAX_PROMPT_ELEMENTS,
  type PromptElementReference,
  PromptElementReferencesSchema,
  readElementReferences,
  toggleElementReference,
  toPromptElementReference,
} from "./element-references";

const button: PromptElementReference = {
  selector: '[data-source-loc="src/App.tsx:42:5"]',
  tagName: "button",
  file: "src/App.tsx",
  line: 42,
  textContent: "Get started",
  classes: ["btn"],
};

describe("toPromptElementReference", () => {
  it("keeps the source location and collapses whitespace", () => {
    const ref = toPromptElementReference({
      selector: "#cta",
      tagName: "BUTTON",
      source: { file: "src/App.tsx", line: 7 },
      classes: ["a", "b"],
      textContent: "  Get \n  started ",
      html: "<button>\n  Get started\n</button>",
    });
    expect(ref).toEqual({
      selector: "#cta",
      tagName: "button",
      file: "src/App.tsx",
      line: 7,
      textContent: "Get started",
      html: "<button> Get started </button>",
      classes: ["a", "b"],
    });
    expect(PromptElementReferencesSchema.safeParse([ref]).success).toBe(true);
  });

  it("truncates long text so the payload always validates", () => {
    const ref = toPromptElementReference({
      selector: "div",
      tagName: "div",
      classes: [],
      textContent: "x".repeat(5_000),
      html: `<div>${"y".repeat(5_000)}</div>`,
    });
    expect(ref.file).toBeUndefined();
    expect(PromptElementReferencesSchema.safeParse([ref]).success).toBe(true);
  });
});

describe("toggleElementReference", () => {
  it("adds, then removes the same element on a second click", () => {
    const added = toggleElementReference([], button);
    expect(added).toEqual([button]);
    expect(toggleElementReference(added, { ...button })).toEqual([]);
  });

  it("drops the oldest element when the list is full", () => {
    const many = Array.from({ length: MAX_PROMPT_ELEMENTS + 1 }, (_, i) => ({
      ...button,
      line: i + 1,
      selector: `[data-source-loc="src/App.tsx:${i + 1}:1"]`,
    }));
    const result = many.reduce<PromptElementReference[]>(
      (list, el) => toggleElementReference(list, el),
      []
    );
    expect(result).toHaveLength(MAX_PROMPT_ELEMENTS);
    expect(result[0]?.line).toBe(2);
  });
});

describe("labels and stored references", () => {
  it("describes and locates an element", () => {
    expect(describeElementReference(button)).toBe('button "Get started"');
    expect(formatElementLocation(button)).toBe("src/App.tsx:42");
    expect(formatElementLocation({ ...button, file: undefined })).toBeNull();
  });

  it("reads elements stored on a message and ignores anything malformed", () => {
    expect(readElementReferences({ selectedElements: [button] })).toEqual([button]);
    expect(readElementReferences({ selectedElements: [{ nope: true }] })).toEqual([]);
    expect(readElementReferences(null)).toEqual([]);
  });
});
