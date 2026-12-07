import { describe, expect, it } from "vitest";
import { CURATED_TEMPLATES, getCuratedTemplateBySlug } from "./index";

describe("curated starter templates", () => {
  it("exports the three experience templates with unique slugs and deterministic checksums", () => {
    const slugs = CURATED_TEMPLATES.map((t) => t.slug);
    expect(slugs).toEqual(["orbit-experience", "corvessa-spirits", "the-cel-studio"]);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(CURATED_TEMPLATES.map((t) => t.featuredOrder)).toEqual([1, 2, 3]);

    for (const tpl of CURATED_TEMPLATES) {
      expect(tpl.name.trim().length).toBeGreaterThan(0);
      expect(tpl.description.trim().length).toBeGreaterThan(0);
      expect(tpl.starterPrompt.trim().length).toBeGreaterThan(0);
      expect(tpl.sourceChecksum).toMatch(/^tpl-[0-9a-f]{16}$/);
      expect(tpl.files["package.json"]?.content).toContain(tpl.slug.split("-")[0] ?? "");
      expect(tpl.files["vite.config.ts"]).toBeDefined();
      expect(tpl.files["index.html"]).toBeDefined();
      expect(tpl.files["src/App.tsx"]).toBeDefined();
      expect(tpl.files["src/main.tsx"]).toBeDefined();
      expect(tpl.files["plugins/spark-inspector.js"]).toBeDefined();
      expect(tpl.files["src/spark-inspector-client.ts"]).toBeDefined();
      expect(tpl.files["src/spark-db-bridge.ts"]).toBeDefined();
      expect(tpl.files["src/lib/db.ts"]).toBeDefined();
    }
  });

  it("packs each experience template's own sources over the starter", () => {
    const expectations: Record<string, string[]> = {
      "orbit-experience": ["src/components/DrawGate.tsx", "src/lib/circle.ts", "src/content.ts"],
      "corvessa-spirits": ["src/components/Pour.tsx", "src/components/Intro.tsx", "src/content.ts"],
      "the-cel-studio": ["src/components/Artwork.tsx", "src/media.ts", "src/content.ts"],
    };
    for (const [slug, paths] of Object.entries(expectations)) {
      const tpl = getCuratedTemplateBySlug(slug);
      expect(tpl).toBeDefined();
      for (const path of paths) expect(tpl?.files[path]?.content.length).toBeGreaterThan(0);
      // Each template ships its own document (fonts, title) instead of the starter shell.
      expect(tpl?.files["index.html"]?.content).toContain("fonts.googleapis.com");
      expect(tpl?.files["src/main.tsx"]?.content).toContain("spark-inspector-client");
      expect(tpl?.files["src/index.css"]?.content).toContain("@tailwind base");
    }
  });
});
