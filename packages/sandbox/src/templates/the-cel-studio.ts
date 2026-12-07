import type { CuratedTemplateDefinition } from "@spark/shared";
import { theCelStudioSources } from "./generated/the-cel-studio";
import { buildTemplateFilesFromSources, computeDeterministicChecksum } from "./shared-base";

const files = buildTemplateFilesFromSources({
  packageName: "the-cel-studio",
  title: "Animation Studio Lisbon | THE CEL Studio",
  sources: theCelStudioSources,
});

export const THE_CEL_STUDIO_TEMPLATE: CuratedTemplateDefinition = {
  slug: "the-cel-studio",
  name: "THE CEL Studio Portfolio",
  description:
    "A bold creative-studio portfolio: full-width sliced wordmark over a red hero, live open/closed status, rolling nav links, sticky project cards that tilt into a stack with broadcast safe-area overlays, a showreel that grows to full screen, client wall, news and a red footer.",
  category: "landing",
  tags: ["portfolio", "agency", "studio", "showreel", "editorial"],
  starterPrompt:
    "Make this my studio's portfolio: set the name, city, projects and clients in src/content.ts, and put my own footage in src/media.ts",
  featuredOrder: 3,
  files,
  sourceChecksum: computeDeterministicChecksum(files),
};
