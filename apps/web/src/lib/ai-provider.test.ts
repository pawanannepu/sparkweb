import { afterEach, describe, expect, it, vi } from "vitest";
import {
  classifyProviderApiError,
  createAiLanguageModel,
  parseGeneratedFilesPayload,
  resolveProviderApiKey,
} from "./ai-provider";

const { mockGetDecryptedApiKey, mockSaveUserApiKey } = vi.hoisted(() => ({
  mockGetDecryptedApiKey: vi.fn(),
  mockSaveUserApiKey: vi.fn(),
}));

vi.mock("@spark/db", () => ({
  db: {},
  getDecryptedApiKey: mockGetDecryptedApiKey,
  saveUserApiKey: mockSaveUserApiKey,
}));

describe("ai-provider helpers", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("parses direct JSON payload with files", () => {
    const raw = JSON.stringify({
      summary: "Built app",
      files: [{ path: "src/App.tsx", content: "export default function App() { return null; }" }],
    });

    const parsed = parseGeneratedFilesPayload(raw);
    expect(parsed?.summary).toBe("Built app");
    expect(parsed?.files).toEqual([
      { path: "src/App.tsx", content: "export default function App() { return null; }" },
    ]);
  });

  it("parses fenced JSON inside prose and rejects path traversal", () => {
    const raw = `Here is the generated code:
\`\`\`json
{
  "summary": "Updated view",
  "files": [
    { "path": "./src/App.tsx", "content": "const x = 1;" },
    { "path": "../secrets.txt", "content": "bad" }
  ]
}
\`\`\``;

    const parsed = parseGeneratedFilesPayload(raw);
    expect(parsed?.files).toEqual([{ path: "src/App.tsx", content: "const x = 1;" }]);
  });

  it("creates an OpenRouter language model using OpenAI-compatible chat endpoint", () => {
    const model = createAiLanguageModel(
      "openrouter",
      "qwen/qwen-2.5-coder-32b-instruct:free",
      "sk-or-v1-test"
    );
    expect(model).toBeDefined();
    expect(typeof model).toBe("object");
    expect((model as { modelId?: string }).modelId).toBe("qwen/qwen-2.5-coder-32b-instruct:free");
  });

  it("migrates local dev fallback-encrypted keys to configured SPARK_ENCRYPTION_KEY", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("SPARK_ENCRYPTION_KEY", "a".repeat(64));

    mockGetDecryptedApiKey
      .mockRejectedValueOnce(new Error("Unsupported state or unable to authenticate data"))
      .mockResolvedValueOnce("sk-or-v1-migrated-key");
    mockSaveUserApiKey.mockResolvedValueOnce({
      id: "key-1",
      provider: "openrouter",
      keyHint: "sk-or-...-key",
    });

    const resolved = await resolveProviderApiKey({
      userId: "user-123",
      provider: "openrouter",
    });

    expect(resolved).toBe("sk-or-v1-migrated-key");
    expect(mockGetDecryptedApiKey).toHaveBeenCalledTimes(2);
    expect(mockSaveUserApiKey).toHaveBeenCalledWith(
      expect.anything(),
      { userId: "user-123", provider: "openrouter", rawKey: "sk-or-v1-migrated-key" },
      "a".repeat(64)
    );
  });

  it("does not fall back to dev key on ordinary missing-key errors", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("SPARK_ENCRYPTION_KEY", "a".repeat(64));
    vi.stubEnv("OPENROUTER_API_KEY", "");

    mockGetDecryptedApiKey.mockRejectedValueOnce(new Error("No key found"));

    const resolved = await resolveProviderApiKey({
      userId: "user-123",
      provider: "openrouter",
    });

    expect(resolved).toBeNull();
    expect(mockGetDecryptedApiKey).toHaveBeenCalledTimes(1);
    expect(mockSaveUserApiKey).not.toHaveBeenCalled();
  });

  it("classifies OpenRouter 401 User not found errors as PROVIDER_KEY_INVALID", () => {
    const classified = classifyProviderApiError(
      Object.assign(new Error("User not found."), {
        statusCode: 401,
        responseBody: '{"error":{"message":"User not found.","code":401}}',
      }),
      "openrouter"
    );

    expect(classified.code).toBe("PROVIDER_KEY_INVALID");
    expect(classified.provider).toBe("openrouter");
    expect(classified.message).toContain("Authentication failed for openrouter");
    expect(classified.message).toContain("401");
  });
});
