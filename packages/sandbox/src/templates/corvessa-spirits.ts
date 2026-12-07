import type { CuratedTemplateDefinition } from "@spark/shared";
import { corvessaSpiritsSources } from "./generated/corvessa-spirits";
import { buildTemplateFilesFromSources, computeDeterministicChecksum } from "./shared-base";

const files = buildTemplateFilesFromSources({
  packageName: "corvessa-spirits",
  title: "Corvessa Spirits | The Mezzanotte Experience",
  sources: corvessaSpiritsSources,
});

export const CORVESSA_SPIRITS_TEMPLATE: CuratedTemplateDefinition = {
  slug: "corvessa-spirits",
  name: "Corvessa Spirits Experience",
  description:
    "An illustrated, comic-book brand world for a drinks label: ink loader and age gate, brushed animated opening, comic panels with typewriter captions, a midnight clock, flavour selector, a playable pour, product cards with cart and an ink vortex finale.",
  category: "landing",
  tags: ["brand", "ecommerce", "illustration", "storytelling", "age-gate"],
  starterPrompt:
    "Turn this into the launch site for my craft beverage brand: replace the flavours, products and story captions in src/content.ts and keep the comic style",
  featuredOrder: 2,
  files,
  sourceChecksum: computeDeterministicChecksum(files),
};
