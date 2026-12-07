import type { CuratedTemplateDefinition } from "@spark/shared";
import { CORVESSA_SPIRITS_TEMPLATE } from "./corvessa-spirits";
import { ORBIT_EXPERIENCE_TEMPLATE } from "./orbit-experience";
import { THE_CEL_STUDIO_TEMPLATE } from "./the-cel-studio";

export { CORVESSA_SPIRITS_TEMPLATE } from "./corvessa-spirits";
export { ORBIT_EXPERIENCE_TEMPLATE } from "./orbit-experience";
export {
  buildTemplateFiles,
  buildTemplateFilesFromSources,
  computeDeterministicChecksum,
} from "./shared-base";
export { THE_CEL_STUDIO_TEMPLATE } from "./the-cel-studio";

export const CURATED_TEMPLATES: readonly CuratedTemplateDefinition[] = [
  ORBIT_EXPERIENCE_TEMPLATE,
  CORVESSA_SPIRITS_TEMPLATE,
  THE_CEL_STUDIO_TEMPLATE,
];

export function getCuratedTemplateBySlug(slug: string): CuratedTemplateDefinition | undefined {
  return CURATED_TEMPLATES.find((tpl) => tpl.slug === slug);
}
