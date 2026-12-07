// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  activateDeployment: vi.fn(),
  failDeployment: vi.fn(),
  markDeploymentBuilding: vi.fn(),
}));

vi.mock("@spark/db", () => ({ ...db, db: {} }));

import { createVercelClient, type VercelClient } from "./vercel-client";
import { executeVercelDeployment, toVercelFiles } from "./vercel-deploy";

function fakeClient(finalState: string): VercelClient {
  const state = {
    id: "dpl_1",
    projectId: "prj_1",
    url: "x.vercel.app",
    errorMessage: null,
  };
  return {
    ...createVercelClient("token"),
    ensureProject: vi.fn().mockResolvedValue({ id: "prj_1" }),
    setEnv: vi.fn(),
    createDeployment: vi.fn().mockResolvedValue({ ...state, readyState: "BUILDING" }),
    getDeployment: vi.fn().mockResolvedValue({ ...state, readyState: finalState }),
    getBuildLog: vi.fn().mockResolvedValue("log"),
    getProductionUrl: vi.fn().mockResolvedValue("https://app.vercel.app"),
  };
}

const run = (client: VercelClient) =>
  executeVercelDeployment({
    projectId: "p1",
    deploymentId: "d1",
    subdomain: "app",
    snapshotFiles: { "src/main.tsx": { content: "" } },
    env: { DATABASE_URL: "secret" },
    client,
    sleep: async () => {},
  });

describe("executeVercelDeployment", () => {
  beforeEach(() => vi.clearAllMocks());

  it("activates with Vercel's URL only once the build is READY", async () => {
    const client = fakeClient("READY");
    await run(client);
    expect(client.setEnv).toHaveBeenCalledWith("prj_1", { DATABASE_URL: "secret" });
    expect(db.activateDeployment).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ deploymentUrl: "https://app.vercel.app" })
    );
    expect(db.failDeployment).not.toHaveBeenCalled();
  });

  it("records a failure and the build log when Vercel reports ERROR", async () => {
    await run(fakeClient("ERROR"));
    expect(db.activateDeployment).not.toHaveBeenCalled();
    expect(db.failDeployment).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ buildLogs: "log" })
    );
  });

  it("never uploads env files or builder scripts", () => {
    const paths = toVercelFiles({
      ".env.local": { content: "SECRET=1" },
      "src/spark-db-bridge.ts": { content: "" },
      "src/App.tsx": { content: "" },
    }).map((file) => file.file);
    expect(paths).toContain("src/App.tsx");
    expect(paths).not.toContain(".env.local");
    expect(paths).not.toContain("src/spark-db-bridge.ts");
  });
});
