import {
  type AiModelOption,
  type AiProvider,
  AUTO_FREE_UTILITY_MODEL,
  DIRECT_MODELS,
  isDirectModelVisionCapable,
  OPENROUTER_DEFAULT_MODELS,
} from "@spark/shared";
import { getOpenRouterModelsCacheMap, getProviderModelsCacheMap } from "@/lib/openrouter-cache";

export interface ModelCapabilities {
  supportsVision: boolean;
  /** Input context window in tokens when the provider catalog reports it. */
  contextLength?: number;
}

function findKnownModel(modelId: string): AiModelOption | undefined {
  const fromDefaults =
    OPENROUTER_DEFAULT_MODELS.find((m) => m.id === modelId) ??
    DIRECT_MODELS.find((m) => m.id === modelId);
  if (fromDefaults) return fromDefaults;

  for (const entry of getOpenRouterModelsCacheMap().values()) {
    const found = entry.models.find((m) => m.id === modelId);
    if (found) return found;
  }
  for (const entry of getProviderModelsCacheMap().values()) {
    const found = entry.models.find((m) => m.id === modelId);
    if (found) return found;
  }
  return undefined;
}

/**
 * Resolves what a model can do from the bundled defaults and the live catalog caches,
 * falling back to provider naming heuristics for models that were never listed.
 */
export function resolveModelCapabilities(provider: AiProvider, modelId: string): ModelCapabilities {
  // OpenRouter's free router picks a model that supports the request's modalities.
  if (modelId === AUTO_FREE_UTILITY_MODEL) {
    return { supportsVision: true, contextLength: 128_000 };
  }
  const known = findKnownModel(modelId);
  if (known) {
    return {
      supportsVision: known.supportsVision,
      ...(known.contextLength ? { contextLength: known.contextLength } : {}),
    };
  }
  return { supportsVision: isDirectModelVisionCapable(provider, modelId) };
}
