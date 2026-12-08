import { describe, expect, it } from "vitest";
import { type TemplatePreviewBuildOutcome, warmTemplatePreviews } from "./preview-builder";

const ready = (slug: string): TemplatePreviewBuildOutcome => ({
  previewStatus: "ready",
  previewArtifactKey: `templates/${slug}/abc`,
});

describe("warmTemplatePreviews", () => {
  it("builds each template one at a time, in order", async () => {
    const events: string[] = [];
    await warmTemplatePreviews(["orbit-experience", "the-cel-studio"], async ({ slug }) => {
      events.push(`start:${slug}`);
      await Promise.resolve();
      events.push(`end:${slug}`);
      return ready(slug);
    });

    expect(events).toEqual([
      "start:orbit-experience",
      "end:orbit-experience",
      "start:the-cel-studio",
      "end:the-cel-studio",
    ]);
  });

  it("keeps going past a template whose build throws", async () => {
    const built: string[] = [];
    await expect(
      warmTemplatePreviews(["broken", "corvessa-spirits"], async ({ slug }) => {
        if (slug === "broken") throw new Error("npm install failed");
        built.push(slug);
        return ready(slug);
      })
    ).resolves.toBeUndefined();

    expect(built).toEqual(["corvessa-spirits"]);
  });
});
