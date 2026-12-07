// @vitest-environment node
import { parseDatabaseConnection, toAppEnv } from "@spark/shared";
import { describe, expect, it, vi } from "vitest";
import { applyConnectionToMessage, patchViteConfig } from "./preview-overlay";
import { verifyDatabaseConnection } from "./verify";

const NEON = "postgresql://user:pw@ep-test.us-east-1.aws.neon.tech/neondb";
const jwt = (role: string) => `header.${btoa(JSON.stringify({ role }))}.signature`;

describe("database connections", () => {
  it("accepts only Neon hosts and keeps the connection string server side", () => {
    expect(
      parseDatabaseConnection("neon", { connectionString: "postgres://a:b@10.0.0.1/db" }).ok
    ).toBe(false);
    const parsed = parseDatabaseConnection("neon", { connectionString: NEON });
    expect(parsed.ok && Object.keys(toAppEnv(parsed.config))).toEqual(["DATABASE_URL"]);
  });

  it("rejects Supabase secret keys and accepts the anon key", () => {
    const url = "https://abc.supabase.co";
    for (const anonKey of [jwt("service_role"), "sb_secret_abcdefghijklmnop"]) {
      expect(parseDatabaseConnection("supabase", { url, anonKey }).ok).toBe(false);
    }
    expect(parseDatabaseConnection("supabase", { url, anonKey: jwt("anon") }).ok).toBe(true);
  });

  it("reads the pasted Firebase config snippet", () => {
    const snippet = `const firebaseConfig = { apiKey: "AIza1", authDomain: "a.firebaseapp.com",
      projectId: "my-app", appId: "1:2:web:3" };`;
    const parsed = parseDatabaseConnection("firebase", { snippet });
    expect(parsed.ok && parsed.config.provider === "firebase" && parsed.config.projectId).toBe(
      "my-app"
    );
  });

  it("reports a failed live check instead of saving", async () => {
    const parsed = parseDatabaseConnection("neon", { connectionString: NEON });
    if (!parsed.ok) throw new Error("fixture");
    const ping = vi.fn().mockRejectedValue(new Error("password authentication failed"));
    const result = await verifyDatabaseConnection(parsed.config, { ping });
    expect(result).toEqual({
      ok: false,
      error: "Could not connect: password authentication failed",
    });
  });
});

describe("preview overlay", () => {
  const config = "export default defineConfig({ plugins: [react()] });";

  it("patches the vite config once", () => {
    const patched = patchViteConfig(config);
    expect(patched).toContain("plugins: [sparkConnection(), react()]");
    expect(patchViteConfig(patched)).toBe(patched);
  });

  it("wires boot files only when a database is connected, without mutating input", () => {
    const payload = { files: { "vite.config.ts": { content: config } } };
    expect(applyConnectionToMessage("PREVIEW_BOOT", payload, null)).toBe(payload);
    const wired = applyConnectionToMessage("PREVIEW_BOOT", payload, { DATABASE_URL: NEON });
    expect(Object.keys(wired.files as object)).toContain("plugins/spark-connection.js");
    expect(payload.files["vite.config.ts"].content).toBe(config);
  });
});
