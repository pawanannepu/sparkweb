"use client";

import {
  type AiModelOption,
  type AiProvider,
  type ApiKeySummaryDto,
  isOpenRouterModelId,
  type OpenRouterKeyBudgetDto,
  resolveModelProvider,
} from "@spark/shared";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ModelFetchSource } from "@/lib/ai-models-fetcher";

const SELECTED_MODEL_STORAGE_KEY = "sparkweb:selected-model";

function isAllowedUnlistedOpenRouterModel(modelId: string, freeOnly?: boolean): boolean {
  if (!freeOnly) {
    return true;
  }
  return modelId === "openrouter/free" || modelId.endsWith(":free");
}

type ProviderModelsMap = Record<AiProvider, AiModelOption[]>;
type ProviderSourcesMap = Record<AiProvider, ModelFetchSource>;
type ProviderErrorsMap = Partial<Record<AiProvider, string>>;

const EMPTY_PROVIDER_MODELS: ProviderModelsMap = {
  openrouter: [],
  anthropic: [],
  openai: [],
  gemini: [],
};

const EMPTY_PROVIDER_SOURCES: ProviderSourcesMap = {
  openrouter: "unconfigured",
  anthropic: "unconfigured",
  openai: "unconfigured",
  gemini: "unconfigured",
};

export interface UseAiSettingsReturn {
  configuredKeys: ApiKeySummaryDto[];
  envProviders: AiProvider[];
  configuredProviders: AiProvider[];
  openRouterModels: AiModelOption[];
  directModels: AiModelOption[];
  providerModels: ProviderModelsMap;
  providerSources: ProviderSourcesMap;
  providerErrors: ProviderErrorsMap;
  openRouterKeyBudget: OpenRouterKeyBudgetDto | null;
  selectedModel: string;
  selectedProvider: AiProvider | null;
  isLoadingKeys: boolean;
  isLoadingModels: boolean;
  setSelectedModel: (modelId: string) => void;
  hasKeyForProvider: (provider: AiProvider) => boolean;
  saveApiKey: (provider: AiProvider, apiKey: string) => Promise<ApiKeySummaryDto>;
  removeApiKey: (provider: AiProvider) => Promise<void>;
  refreshKeys: () => Promise<void>;
  refreshOpenRouterModels: () => Promise<void>;
  refreshAllModels: (provider?: AiProvider) => Promise<void>;
}

export function useAiSettings(): UseAiSettingsReturn {
  const [configuredKeys, setConfiguredKeys] = useState<ApiKeySummaryDto[]>([]);
  const [envProviders, setEnvProviders] = useState<AiProvider[]>([]);
  const [serverConfiguredProviders, setServerConfiguredProviders] = useState<AiProvider[]>([]);
  const [providerModels, setProviderModels] = useState<ProviderModelsMap>(EMPTY_PROVIDER_MODELS);
  const [providerSources, setProviderSources] =
    useState<ProviderSourcesMap>(EMPTY_PROVIDER_SOURCES);
  const [providerErrors, setProviderErrors] = useState<ProviderErrorsMap>({});
  const [openRouterKeyBudget, setOpenRouterKeyBudget] = useState<OpenRouterKeyBudgetDto | null>(
    null
  );
  const [hasLoadedLiveModels, setHasLoadedLiveModels] = useState(false);
  const [selectedModel, setSelectedModelState] = useState<string>("");
  const [isLoadingKeys, setIsLoadingKeys] = useState(false);
  const [isLoadingModels, setIsLoadingModels] = useState(false);

  // Restore saved model preference if the user explicitly chose one earlier
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(SELECTED_MODEL_STORAGE_KEY);
      if (stored?.trim()) {
        setSelectedModelState(stored.trim());
      }
    } catch {
      // Ignore storage access failures
    }
  }, []);

  const setSelectedModel = useCallback((modelId: string) => {
    const trimmed = modelId.trim();
    setSelectedModelState(trimmed);
    try {
      if (trimmed) {
        window.localStorage.setItem(SELECTED_MODEL_STORAGE_KEY, trimmed);
      } else {
        window.localStorage.removeItem(SELECTED_MODEL_STORAGE_KEY);
      }
    } catch {
      // Ignore storage access failures
    }
  }, []);

  const refreshKeys = useCallback(async () => {
    setIsLoadingKeys(true);
    try {
      const response = await fetch("/api/keys");
      if (!response.ok) return;
      const data = (await response.json()) as {
        keys?: ApiKeySummaryDto[];
        envProviders?: AiProvider[];
      };
      if (Array.isArray(data.keys)) {
        setConfiguredKeys(data.keys);
      }
      if (Array.isArray(data.envProviders)) {
        setEnvProviders(data.envProviders);
      }
    } catch {
      // Ignore transient load failures during initial mount / tests
    } finally {
      setIsLoadingKeys(false);
    }
  }, []);

  const loadAllModels = useCallback(
    async (opts?: {
      refresh?: boolean;
      provider?: AiProvider;
    }): Promise<{
      providerModels: ProviderModelsMap;
      configuredProviders: AiProvider[];
      openRouterKeyBudget: OpenRouterKeyBudgetDto | null;
    } | null> => {
      setIsLoadingModels(true);
      try {
        const searchParams = new URLSearchParams();
        if (opts?.refresh) searchParams.set("refresh", "1");
        if (opts?.provider) searchParams.set("provider", opts.provider);
        const queryString = searchParams.toString();
        const url = queryString ? `/api/ai/models?${queryString}` : "/api/ai/models";

        const response = await fetch(url);
        if (!response.ok) return null;
        const data = (await response.json()) as {
          providerModels?: Partial<ProviderModelsMap>;
          configuredProviders?: AiProvider[];
          openRouterKeyBudget?: OpenRouterKeyBudgetDto;
          sources?: Partial<ProviderSourcesMap>;
          providerErrors?: ProviderErrorsMap;
        };

        const targetProvider = opts?.provider;
        const incomingModels: ProviderModelsMap = {
          openrouter: Array.isArray(data.providerModels?.openrouter)
            ? data.providerModels.openrouter
            : [],
          anthropic: Array.isArray(data.providerModels?.anthropic)
            ? data.providerModels.anthropic
            : [],
          openai: Array.isArray(data.providerModels?.openai) ? data.providerModels.openai : [],
          gemini: Array.isArray(data.providerModels?.gemini) ? data.providerModels.gemini : [],
        };

        setProviderModels((prev) =>
          targetProvider
            ? { ...prev, [targetProvider]: incomingModels[targetProvider] }
            : incomingModels
        );

        if (data.sources) {
          setProviderSources((prev) =>
            targetProvider
              ? {
                  ...prev,
                  [targetProvider]: data.sources?.[targetProvider] ?? prev[targetProvider],
                }
              : {
                  openrouter: data.sources?.openrouter ?? "unconfigured",
                  anthropic: data.sources?.anthropic ?? "unconfigured",
                  openai: data.sources?.openai ?? "unconfigured",
                  gemini: data.sources?.gemini ?? "unconfigured",
                }
          );
        }

        setProviderErrors((prev) => {
          if (targetProvider) {
            const next = { ...prev };
            const errMsg = data.providerErrors?.[targetProvider];
            if (errMsg) next[targetProvider] = errMsg;
            else delete next[targetProvider];
            return next;
          }
          return data.providerErrors ?? {};
        });

        setHasLoadedLiveModels(true);

        if (Array.isArray(data.configuredProviders)) {
          setServerConfiguredProviders(data.configuredProviders);
        }
        if (data.openRouterKeyBudget) {
          setOpenRouterKeyBudget(data.openRouterKeyBudget);
        }

        return {
          providerModels: incomingModels,
          configuredProviders: Array.isArray(data.configuredProviders)
            ? data.configuredProviders
            : [],
          openRouterKeyBudget: data.openRouterKeyBudget ?? null,
        };
      } catch {
        return null;
      } finally {
        setIsLoadingModels(false);
      }
    },
    []
  );

  useEffect(() => {
    refreshKeys().catch(() => {});
    loadAllModels().catch(() => {});
  }, [refreshKeys, loadAllModels]);

  const configuredProviders = useMemo<AiProvider[]>(() => {
    const set = new Set<AiProvider>([
      ...configuredKeys.map((k) => k.provider),
      ...envProviders,
      ...serverConfiguredProviders,
    ]);
    if (openRouterKeyBudget?.hasKey) {
      set.add("openrouter");
    }
    return Array.from(set);
  }, [configuredKeys, envProviders, openRouterKeyBudget?.hasKey, serverConfiguredProviders]);

  const hasKeyForProvider = useCallback(
    (provider: AiProvider): boolean => {
      return configuredProviders.includes(provider);
    },
    [configuredProviders]
  );

  const openRouterModels = useMemo(() => providerModels.openrouter, [providerModels.openrouter]);

  const directModels = useMemo(
    () => [...providerModels.anthropic, ...providerModels.openai, ...providerModels.gemini],
    [providerModels.anthropic, providerModels.gemini, providerModels.openai]
  );

  // Clear invalid/unconfigured selected model without auto-selecting any default model
  useEffect(() => {
    if (!hasLoadedLiveModels || isLoadingKeys || isLoadingModels) return;
    if (!selectedModel) return;

    const currentProvider = resolveModelProvider(selectedModel);
    if (configuredProviders.length > 0 && !configuredProviders.includes(currentProvider)) {
      setSelectedModel("");
      return;
    }

    const liveForProvider = providerModels[currentProvider] ?? [];
    if (liveForProvider.length === 0) return;

    const existsInLive = liveForProvider.some((m) => m.id === selectedModel);
    if (existsInLive) return;

    if (
      currentProvider === "openrouter" &&
      isOpenRouterModelId(selectedModel) &&
      isAllowedUnlistedOpenRouterModel(selectedModel, openRouterKeyBudget?.freeOnly)
    ) {
      return;
    }

    setSelectedModel("");
  }, [
    configuredProviders,
    hasLoadedLiveModels,
    isLoadingKeys,
    isLoadingModels,
    openRouterKeyBudget?.freeOnly,
    providerModels,
    selectedModel,
    setSelectedModel,
  ]);

  const saveApiKey = useCallback(
    async (provider: AiProvider, apiKey: string): Promise<ApiKeySummaryDto> => {
      const response = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, apiKey }),
      });

      const payload = (await response.json()) as ApiKeySummaryDto & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error || "Failed to save API key");
      }

      setConfiguredKeys((prev) => {
        const filtered = prev.filter((item) => item.provider !== payload.provider);
        return [...filtered, payload];
      });
      setServerConfiguredProviders((prev) =>
        prev.includes(provider) ? prev : [...prev, provider]
      );

      await loadAllModels({ refresh: true, provider });
      return payload;
    },
    [loadAllModels]
  );

  const removeApiKey = useCallback(
    async (provider: AiProvider): Promise<void> => {
      const response = await fetch(`/api/keys?provider=${encodeURIComponent(provider)}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error || "Failed to remove API key");
      }

      setConfiguredKeys((prev) => prev.filter((item) => item.provider !== provider));
      setServerConfiguredProviders((prev) => prev.filter((p) => p !== provider));
      setProviderModels((prev) => ({ ...prev, [provider]: [] }));
      setProviderSources((prev) => ({ ...prev, [provider]: "unconfigured" }));

      if (selectedModel && resolveModelProvider(selectedModel) === provider) {
        setSelectedModel("");
      }

      await loadAllModels({ refresh: true });
    },
    [loadAllModels, selectedModel, setSelectedModel]
  );

  const refreshAllModels = useCallback(
    async (provider?: AiProvider) => {
      await loadAllModels({ refresh: true, provider });
    },
    [loadAllModels]
  );

  const selectedProvider = useMemo(
    () => (selectedModel ? resolveModelProvider(selectedModel) : null),
    [selectedModel]
  );

  return {
    configuredKeys,
    envProviders,
    configuredProviders,
    openRouterModels,
    directModels,
    providerModels,
    providerSources,
    providerErrors,
    openRouterKeyBudget,
    selectedModel,
    selectedProvider,
    isLoadingKeys,
    isLoadingModels,
    setSelectedModel,
    hasKeyForProvider,
    saveApiKey,
    removeApiKey,
    refreshKeys,
    refreshOpenRouterModels: refreshAllModels,
    refreshAllModels,
  };
}
