import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAiSettings } from "./useAiSettings";

describe("useAiSettings hook", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads live models without defaulting any AI model automatically", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (url === "/api/keys") {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                keys: [
                  {
                    provider: "gemini",
                    keyHint: "AIza...9999",
                    updatedAt: "2026-11-26T00:00:00.000Z",
                  },
                ],
                envProviders: [],
              }),
              { status: 200 }
            )
          );
        }

        if (url.startsWith("/api/ai/models")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                configuredProviders: ["gemini"],
                openRouterKeyBudget: {
                  hasKey: false,
                  freeOnly: false,
                  limitUsd: null,
                  remainingUsd: null,
                  isFreeTier: null,
                },
                providerModels: {
                  openrouter: [],
                  anthropic: [],
                  openai: [],
                  gemini: [
                    {
                      id: "gemini-2.5-flash",
                      name: "Gemini 2.5 Flash",
                      provider: "gemini",
                      tier: "paid",
                    },
                  ],
                },
              }),
              { status: 200 }
            )
          );
        }

        return Promise.resolve(new Response(JSON.stringify({}), { status: 404 }));
      })
    );

    const { result } = renderHook(() => useAiSettings());

    await waitFor(() => {
      expect(result.current.directModels.map((m) => m.id)).toEqual(["gemini-2.5-flash"]);
    });

    expect(result.current.selectedModel).toBe("");
    expect(result.current.selectedProvider).toBeNull();

    act(() => {
      result.current.setSelectedModel("gemini-2.5-flash");
    });

    expect(result.current.selectedModel).toBe("gemini-2.5-flash");
    expect(result.current.selectedProvider).toBe("gemini");
  });

  it("fetches live models for a specific provider on refreshAllModels(provider) and saveApiKey", async () => {
    let savedOpenAi = false;
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === "/api/keys" && init?.method === "POST") {
        savedOpenAi = true;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              provider: "openai",
              keyHint: "sk-p...1234",
              updatedAt: "2026-11-26T00:00:00.000Z",
            }),
            { status: 200 }
          )
        );
      }

      if (url === "/api/keys") {
        return Promise.resolve(
          new Response(JSON.stringify({ keys: [], envProviders: [] }), { status: 200 })
        );
      }

      if (url.startsWith("/api/ai/models")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              configuredProviders: savedOpenAi ? ["openai"] : [],
              openRouterKeyBudget: {
                hasKey: false,
                freeOnly: false,
                limitUsd: null,
                remainingUsd: null,
                isFreeTier: null,
              },
              providerModels: {
                openrouter: [],
                anthropic: [],
                openai: savedOpenAi
                  ? [
                      {
                        id: "gpt-4.1",
                        name: "gpt-4.1",
                        provider: "openai",
                        tier: "paid",
                      },
                    ]
                  : [],
                gemini: [],
              },
            }),
            { status: 200 }
          )
        );
      }

      return Promise.resolve(new Response(JSON.stringify({}), { status: 404 }));
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useAiSettings());

    await waitFor(() => {
      expect(result.current.isLoadingModels).toBe(false);
    });

    await act(async () => {
      await result.current.saveApiKey("openai", "sk-proj-test-key-1234");
    });

    expect(result.current.directModels.map((m) => m.id)).toEqual(["gpt-4.1"]);
    expect(result.current.selectedModel).toBe("");

    await act(async () => {
      await result.current.refreshAllModels("openai");
    });

    expect(fetchMock).toHaveBeenCalledWith("/api/ai/models?refresh=1&provider=openai");
  });

  it("preserves a custom :free OpenRouter model ID when the OpenRouter key has a $0 freeOnly budget", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (url === "/api/keys") {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                keys: [
                  {
                    provider: "openrouter",
                    keyHint: "sk-o...1234",
                    updatedAt: "2026-11-26T00:00:00.000Z",
                  },
                ],
                envProviders: [],
              }),
              { status: 200 }
            )
          );
        }

        if (url.startsWith("/api/ai/models")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                configuredProviders: ["openrouter"],
                openRouterKeyBudget: {
                  hasKey: true,
                  freeOnly: true,
                  limitUsd: 0,
                  remainingUsd: 0,
                  isFreeTier: false,
                },
                providerModels: {
                  openrouter: [
                    {
                      id: "openrouter/free",
                      name: "Router: openrouter/free",
                      provider: "openrouter",
                      tier: "free",
                      supportsVision: true,
                    },
                  ],
                  anthropic: [],
                  openai: [],
                  gemini: [],
                },
              }),
              { status: 200 }
            )
          );
        }

        return Promise.resolve(new Response(JSON.stringify({}), { status: 404 }));
      })
    );

    const { result } = renderHook(() => useAiSettings());

    await waitFor(() => {
      expect(result.current.openRouterModels.map((m) => m.id)).toEqual(["openrouter/free"]);
    });

    act(() => {
      result.current.setSelectedModel("custom/my-experimental-vision-model:free");
    });

    expect(result.current.selectedModel).toBe("custom/my-experimental-vision-model:free");
    expect(result.current.selectedProvider).toBe("openrouter");
  });

  it("clears a paid unlisted OpenRouter model when freeOnly budget is active without defaulting another model", async () => {
    window.localStorage.setItem("sparkweb:selected-model", "anthropic/claude-opus-4-unlisted");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (url === "/api/keys") {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                keys: [
                  {
                    provider: "openrouter",
                    keyHint: "sk-o...1234",
                    updatedAt: "2026-11-26T00:00:00.000Z",
                  },
                ],
                envProviders: [],
              }),
              { status: 200 }
            )
          );
        }

        if (url.startsWith("/api/ai/models")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                configuredProviders: ["openrouter"],
                openRouterKeyBudget: {
                  hasKey: true,
                  freeOnly: true,
                  limitUsd: 0,
                  remainingUsd: 0,
                  isFreeTier: false,
                },
                providerModels: {
                  openrouter: [
                    {
                      id: "openrouter/free",
                      name: "Router: openrouter/free",
                      provider: "openrouter",
                      tier: "free",
                      supportsVision: true,
                    },
                  ],
                  anthropic: [],
                  openai: [],
                  gemini: [],
                },
              }),
              { status: 200 }
            )
          );
        }

        return Promise.resolve(new Response(JSON.stringify({}), { status: 404 }));
      })
    );

    const { result } = renderHook(() => useAiSettings());

    await waitFor(() => {
      expect(result.current.selectedModel).toBe("");
    });
  });
});
