import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { db, getDecryptedApiKey, saveUserApiKey } from "@spark/db";
import type { AiProvider, ProjectFile } from "@spark/shared";
import type { LanguageModel } from "ai";

const LOCAL_DEV_FALLBACK_ENCRYPTION_KEY =
  "sparkweb-local-development-encryption-key-do-not-use-in-prod";

export function resolveAppMasterEncryptionKey(): string | undefined {
  const configured = process.env.SPARK_ENCRYPTION_KEY?.trim();
  if (configured) {
    return configured;
  }
  if (process.env.NODE_ENV !== "production") {
    return LOCAL_DEV_FALLBACK_ENCRYPTION_KEY;
  }
  return undefined;
}

export function getEnvProviderApiKey(provider: AiProvider): string | null {
  switch (provider) {
    case "openrouter":
      return process.env.OPENROUTER_API_KEY?.trim() || null;
    case "anthropic":
      return process.env.ANTHROPIC_API_KEY?.trim() || null;
    case "openai":
      return process.env.OPENAI_API_KEY?.trim() || null;
    case "gemini":
      return process.env.GEMINI_API_KEY?.trim() || null;
  }
}

function isDecryptionFailure(err: unknown): boolean {
  if (!(err instanceof Error)) {
    return false;
  }
  const msg = err.message.toLowerCase();
  return (
    msg.includes("unable to authenticate data") ||
    msg.includes("unsupported state") ||
    msg.includes("authentication tag") ||
    msg.includes("bad decrypt") ||
    msg.includes("wrong final block length")
  );
}

export async function resolveProviderApiKey(params: {
  userId: string;
  provider: AiProvider;
}): Promise<string | null> {
  const primaryKey = resolveAppMasterEncryptionKey();
  try {
    const dbKey = await getDecryptedApiKey(db, params, primaryKey);
    if (dbKey) {
      return dbKey;
    }
  } catch (err) {
    // In local development, keys saved before SPARK_ENCRYPTION_KEY was added to .env.local
    // were encrypted using LOCAL_DEV_FALLBACK_ENCRYPTION_KEY. Transparently migrate them.
    if (
      process.env.NODE_ENV !== "production" &&
      primaryKey &&
      primaryKey !== LOCAL_DEV_FALLBACK_ENCRYPTION_KEY &&
      isDecryptionFailure(err)
    ) {
      try {
        const migratedKey = await getDecryptedApiKey(db, params, LOCAL_DEV_FALLBACK_ENCRYPTION_KEY);
        if (migratedKey) {
          try {
            await saveUserApiKey(
              db,
              {
                userId: params.userId,
                provider: params.provider,
                rawKey: migratedKey,
              },
              primaryKey
            );
          } catch (reencryptErr) {
            console.warn(
              "[ai-provider] Failed to re-encrypt migrated API key:",
              reencryptErr instanceof Error ? reencryptErr.message : String(reencryptErr)
            );
          }
          return migratedKey;
        }
      } catch {
        // Fall through to warning and environment fallback below
      }
    }

    if (isDecryptionFailure(err)) {
      console.warn(
        `[ai-provider] Stored API key for provider "${params.provider}" failed decryption with current SPARK_ENCRYPTION_KEY.`
      );
    }
  }
  return getEnvProviderApiKey(params.provider);
}

export function createAiLanguageModel(
  provider: AiProvider,
  modelId: string,
  apiKey: string
): LanguageModel {
  switch (provider) {
    case "openrouter": {
      const openrouter = createOpenAI({
        apiKey,
        baseURL: "https://openrouter.ai/api/v1",
        headers: {
          "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
          "X-Title": "sparkweb",
        },
      });
      // OpenRouter implements the Chat Completions API rather than OpenAI's Responses API.
      return openrouter.chat(modelId);
    }
    case "anthropic": {
      const anthropic = createAnthropic({ apiKey });
      return anthropic(modelId);
    }
    case "openai": {
      const openai = createOpenAI({ apiKey });
      return openai(modelId);
    }
    case "gemini": {
      const google = createGoogleGenerativeAI({ apiKey });
      return google(modelId);
    }
  }
}

export interface ClassifiedProviderError {
  code: "PROVIDER_KEY_INVALID" | "AI_PROVIDER_ERROR";
  provider: AiProvider;
  message: string;
}

export function classifyProviderApiError(
  err: unknown,
  provider: AiProvider
): ClassifiedProviderError {
  const errRecord = (typeof err === "object" && err !== null ? err : {}) as {
    statusCode?: number;
    message?: string;
    responseBody?: string;
  };
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof errRecord.message === "string"
        ? errRecord.message
        : "Provider request failed";
  const bodyText = typeof errRecord.responseBody === "string" ? errRecord.responseBody : "";
  const combined = `${rawMessage} ${bodyText}`.toLowerCase();

  const isAuthFailure =
    errRecord.statusCode === 401 ||
    errRecord.statusCode === 403 ||
    combined.includes("user not found") ||
    combined.includes("invalid api key") ||
    combined.includes("incorrect api key") ||
    combined.includes("invalid_api_key") ||
    combined.includes("api_key_invalid") ||
    combined.includes("invalid x-api-key") ||
    combined.includes("unauthorized");

  if (isAuthFailure) {
    return {
      code: "PROVIDER_KEY_INVALID",
      provider,
      message: `Authentication failed for ${provider} (401: ${rawMessage}). Your saved API key was rejected or revoked—please replace it with an active key in AI & Keys.`,
    };
  }

  return {
    code: "AI_PROVIDER_ERROR",
    provider,
    message: rawMessage,
  };
}

export async function verifyProviderApiKey(
  provider: AiProvider,
  rawKey: string
): Promise<{ valid: true } | { valid: false; message: string }> {
  if (process.env.NODE_ENV === "test") {
    return { valid: true };
  }

  if (provider === "openrouter") {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch("https://openrouter.ai/api/v1/key", {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${rawKey}`,
        },
        signal: controller.signal,
      });
      if (res.status === 401 || res.status === 403) {
        return {
          valid: false,
          message:
            "OpenRouter rejected this API key (401: User not found). Please paste a valid active key from openrouter.ai/keys.",
        };
      }
    } catch {
      // Allow saving if OpenRouter verification endpoint is temporarily unreachable
    } finally {
      clearTimeout(timer);
    }
  }

  return { valid: true };
}

export interface ParsedGeneratedFilesResult {
  summary?: string;
  files: ProjectFile[];
}

function sanitizeGeneratedPath(rawPath: string): string | null {
  const trimmed = rawPath.trim().replace(/\\/g, "/");
  if (!trimmed || trimmed.startsWith("/")) {
    return null;
  }
  const normalized = trimmed.replace(/^(?:\.\/)+/, "");
  const segments = normalized.split("/");
  if (segments.some((seg) => !seg || seg === "." || seg === "..")) {
    return null;
  }
  return normalized;
}

function tryParseJsonFiles(candidate: string): ParsedGeneratedFilesResult | null {
  try {
    const parsed = JSON.parse(candidate) as {
      summary?: unknown;
      files?: Array<{ path?: unknown; content?: unknown }>;
    };
    if (!parsed || !Array.isArray(parsed.files)) {
      return null;
    }

    const byPath = new Map<string, string>();
    for (const entry of parsed.files) {
      if (typeof entry?.path === "string" && typeof entry?.content === "string") {
        const safePath = sanitizeGeneratedPath(entry.path);
        if (safePath) {
          byPath.set(safePath, entry.content);
        }
      }
    }

    if (byPath.size === 0) {
      return null;
    }

    return {
      summary: typeof parsed.summary === "string" ? parsed.summary : undefined,
      files: Array.from(byPath.entries()).map(([path, content]) => ({ path, content })),
    };
  } catch {
    return null;
  }
}

export function parseGeneratedFilesPayload(rawText: string): ParsedGeneratedFilesResult | null {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return null;
  }

  // 1. Direct JSON payload
  const direct = tryParseJsonFiles(trimmed);
  if (direct) {
    return direct;
  }

  // 2. JSON inside markdown code fence
  const jsonFenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (jsonFenceMatch?.[1]) {
    const fromFence = tryParseJsonFiles(jsonFenceMatch[1].trim());
    if (fromFence) {
      return fromFence;
    }
  }

  // 3. First outermost JSON object in prose
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const sliced = tryParseJsonFiles(trimmed.slice(firstBrace, lastBrace + 1));
    if (sliced) {
      return sliced;
    }
  }

  // 4. Fallback: fenced code blocks with path/file attributes (e.g. ```tsx file="src/App.tsx")
  const blockRegex = /```[a-zA-Z0-9_-]*\s+(?:file|path)=["']([^"']+)["'][^\n]*\n([\s\S]*?)```/g;
  const byPath = new Map<string, string>();
  let match = blockRegex.exec(trimmed);
  while (match !== null) {
    const rawPath = match[1];
    const content = match[2];
    if (rawPath && typeof content === "string") {
      const safePath = sanitizeGeneratedPath(rawPath);
      if (safePath) {
        byPath.set(safePath, content);
      }
    }
    match = blockRegex.exec(trimmed);
  }

  if (byPath.size > 0) {
    return {
      files: Array.from(byPath.entries()).map(([path, content]) => ({ path, content })),
    };
  }

  return null;
}
