// @vitest-environment node
import type { SnapshotFilesMap } from "@spark/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArtifactObject, ArtifactStore } from "@/lib/publishing/types";

const buildMock = vi.fn();
vi.mock("@/lib/publishing/build-runner", () => ({
  runIsolatedViteBuild: (...args: unknown[]) => buildMock(...args),
}));
vi.mock("@/lib/publishing/deploy-service", () => ({
  getArtifactStore: () => {
    throw new Error("tests pass a store explicitly");
  },
}));

import {
  computeInstantPreviewId,
  getInstantPreviewId,
  getInstantPreviewState,
  INSTANT_PREVIEW_STATUS_FILE,
  instantPreviewStoragePrefix,
  isInstantPreviewEnabled,
  isSnapshotEligibleForInstantPreview,
  isValidInstantPreviewId,
  resolveInstantPreviewSecret,
  resolveInstantPreviewUrl,
  scheduleInstantPreviewBuild,
} from "./index";

class MemoryStore implements ArtifactStore {
  readonly objects = new Map<string, ArtifactObject>();
  async putObject(key: string, body: Uint8Array, contentType: string) {
    this.objects.set(key, { body, contentType, size: body.byteLength });
  }
  async uploadDirectory(prefix: string) {
    await this.putObject(
      `${prefix}/index.html`,
      new TextEncoder().encode("<h1>app</h1>"),
      "text/html"
    );
    return { fileCount: 1, totalBytes: 12 };
  }
  async getObject(key: string) {
    return this.objects.get(key) ?? null;
  }
  async deletePrefix() {}
}

const files: SnapshotFilesMap = {
  "package.json": { content: "{}" },
  "src/App.tsx": { content: "export default () => null" },
};

describe("instant preview keys", () => {
  it("derives a stable, secret-dependent, DNS-safe id", () => {
    const a = computeInstantPreviewId("p1", "hash", "secret-a");
    expect(a).toBe(computeInstantPreviewId("p1", "hash", "secret-a"));
    expect(a).not.toBe(computeInstantPreviewId("p1", "hash", "secret-b"));
    expect(a).not.toBe(computeInstantPreviewId("p2", "hash", "secret-a"));
    expect(isValidInstantPreviewId(a)).toBe(true);
    expect(`spv-${a}`.length).toBeLessThanOrEqual(63);
    expect(() => instantPreviewStoragePrefix("../etc")).toThrow();
  });

  it("builds the isolated origin from the builder host", () => {
    expect(resolveInstantPreviewUrl("abc", { requestHost: "localhost:3000" })).toBe(
      "http://spv-abc.localhost:3000/"
    );
  });

  it("only offers fast previews for verified snapshots with an app", () => {
    expect(isSnapshotEligibleForInstantPreview({ treeHash: "h", files })).toBe(true);
    expect(
      isSnapshotEligibleForInstantPreview({ treeHash: "h", files, message: "[Unverified - x] y" })
    ).toBe(false);
    expect(isSnapshotEligibleForInstantPreview({ treeHash: "h", files, trigger: "initial" })).toBe(
      false
    );
    expect(isSnapshotEligibleForInstantPreview({ treeHash: "h", files: {} })).toBe(false);
  });
});

describe("instant preview builds", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("SPARK_ENCRYPTION_KEY", "test-secret");
    buildMock.mockReset();
    buildMock.mockResolvedValue({
      success: true,
      distDir: "/tmp/dist",
      buildLogs: "",
      durationMs: 1,
      errorMessage: null,
      cleanup: async () => {},
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("builds once, uploads, then reports ready", async () => {
    const store = new MemoryStore();
    expect((await getInstantPreviewState("p1", "h1", store)).state).toBe("missing");

    await Promise.all([
      scheduleInstantPreviewBuild({ projectId: "p1", treeHash: "h1", files }, store),
      scheduleInstantPreviewBuild({ projectId: "p1", treeHash: "h1", files }, store),
    ]);
    expect(buildMock).toHaveBeenCalledTimes(1);
    const { state, previewId } = await getInstantPreviewState("p1", "h1", store);
    expect(state).toBe("ready");
    expect(store.objects.has(`${instantPreviewStoragePrefix(previewId)}/index.html`)).toBe(true);

    await scheduleInstantPreviewBuild({ projectId: "p1", treeHash: "h1", files }, store);
    expect(buildMock).toHaveBeenCalledTimes(1);
  });

  it("records failures so broken code is not rebuilt on every reload", async () => {
    buildMock.mockResolvedValue({
      success: false,
      distDir: null,
      buildLogs: "",
      durationMs: 1,
      errorMessage: "Vite build failed",
      cleanup: async () => {},
    });
    const store = new MemoryStore();
    await scheduleInstantPreviewBuild({ projectId: "p2", treeHash: "bad", files }, store);
    expect((await getInstantPreviewState("p2", "bad", store)).state).toBe("failed");
    await scheduleInstantPreviewBuild({ projectId: "p2", treeHash: "bad", files }, store);
    expect(buildMock).toHaveBeenCalledTimes(1);
  });

  it("skips queued versions that a newer save superseded", async () => {
    let release: () => void = () => {};
    buildMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () =>
            resolve({
              success: true,
              distDir: "/tmp/dist",
              buildLogs: "",
              durationMs: 1,
              errorMessage: null,
              cleanup: async () => {},
            });
        })
    );
    const store = new MemoryStore();
    const first = scheduleInstantPreviewBuild({ projectId: "p3", treeHash: "v1", files }, store);
    await vi.waitFor(() => expect(buildMock).toHaveBeenCalledTimes(1));
    const second = scheduleInstantPreviewBuild({ projectId: "p3", treeHash: "v2", files }, store);
    const third = scheduleInstantPreviewBuild({ projectId: "p3", treeHash: "v3", files }, store);
    release();
    await Promise.all([first, second, third]);
    // v1 was already running; v2 was superseded by v3 before it started.
    expect(buildMock).toHaveBeenCalledTimes(2);
    expect((await getInstantPreviewState("p3", "v2", store)).state).toBe("missing");
    expect((await getInstantPreviewState("p3", "v3", store)).state).toBe("ready");
  });

  it("is disabled by INSTANT_PREVIEW=false", async () => {
    vi.stubEnv("INSTANT_PREVIEW", "false");
    const store = new MemoryStore();
    await scheduleInstantPreviewBuild({ projectId: "p4", treeHash: "h", files }, store);
    expect(buildMock).not.toHaveBeenCalled();
    expect((await getInstantPreviewState("p4", "h", store)).state).toBe("disabled");
  });

  it("never exposes the status marker path as a servable asset name", () => {
    expect(INSTANT_PREVIEW_STATUS_FILE.startsWith("__")).toBe(true);
    expect(getInstantPreviewId("p1", "h1")).toHaveLength(40);
  });
});

describe("instant preview secret", () => {
  it("never uses a public fallback secret in production", () => {
    const env = { NODE_ENV: "production" };
    expect(() => resolveInstantPreviewSecret(env)).toThrow(/SPARK_ENCRYPTION_KEY/);
    expect(isInstantPreviewEnabled(env)).toBe(false);
  });

  it("uses the configured secret in production", () => {
    const env = { NODE_ENV: "production", SPARK_ENCRYPTION_KEY: "k".repeat(64) };
    expect(resolveInstantPreviewSecret(env)).toBe("k".repeat(64));
    expect(isInstantPreviewEnabled(env)).toBe(true);
  });
});
