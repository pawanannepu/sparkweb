import type { CuratedTemplateDefinition } from "@spark/shared";
import { orbitExperienceSources } from "./generated/orbit-experience";
import { buildTemplateFilesFromSources, computeDeterministicChecksum } from "./shared-base";

const files = buildTemplateFilesFromSources({
  packageName: "orbit-experience",
  title: "Orbit | Draw an O to begin",
  sources: orbitExperienceSources,
});

export const ORBIT_EXPERIENCE_TEMPLATE: CuratedTemplateDefinition = {
  slug: "orbit-experience",
  name: "Orbit Immersive Launch",
  description:
    "A scroll-driven story site: draw an O over WebGL water to enter, earn XP, travel a ruler-guided timeline through script typography, falling petals and light rays, then hold to connect two reaching hands and reveal the brand.",
  category: "landing",
  tags: ["immersive", "webgl", "storytelling", "gamified", "waitlist"],
  starterPrompt:
    "Rebrand this experience for my product: change the wordmark, the three story lines and the join form copy in src/content.ts, keep every animation",
  featuredOrder: 1,
  files,
  sourceChecksum: computeDeterministicChecksum(files),
};
