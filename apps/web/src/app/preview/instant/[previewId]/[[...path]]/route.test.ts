// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const objects = new Map<string, { body: Uint8Array; contentType: string; size: number }>();
vi.mock("@/lib/publishing", () => ({
  getArtifactStore: () => ({
    getObject: async (key: string) => objects.get(key) ?? null,
  }),
}));

import { GET } from "./route";

const id = "b".repeat(40);
const text = (value: string, contentType: string) => {
  const body = new TextEncoder().encode(value);
  return { body, contentType, size: body.byteLength };
};

function request(path: string, host = `spv-${id}.localhost:3000`) {
  return new NextRequest(`http://${host}${path}`, { headers: { host } });
}

function call(path: string, segments: string[], host?: string) {
  return GET(request(path, host), {
    params: Promise.resolve({ previewId: id, path: segments.length ? segments : undefined }),
  });
}

describe("instant preview route", () => {
  beforeEach(() => {
    objects.clear();
    objects.set(
      `instant-previews/${id}/index.html`,
      text("<h1>todo</h1>", "text/html; charset=utf-8")
    );
    objects.set(`instant-previews/${id}/assets/app.js`, text("1", "application/javascript"));
    objects.set(`instant-previews/${id}/__spark_status.json`, text("{}", "application/json"));
  });

  it("serves the shell and assets with isolation-compatible headers", async () => {
    const res = await call("/", []);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("<h1>todo</h1>");
    expect(body).toContain("data-spark-route-sync");
    expect(res.headers.get("cross-origin-embedder-policy")).toBe("credentialless");
    // Allows the builder at the host the preview origin hangs off, not only NEXT_PUBLIC_APP_URL.
    expect(res.headers.get("content-security-policy")).toContain("http://localhost:3000");

    const asset = await call("/assets/app.js", ["assets", "app.js"]);
    expect(asset.headers.get("cache-control")).toContain("immutable");
  });

  it("allows framing from the actual builder host, e.g. 127.0.0.1 or a LAN IP", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
    const res = await call("/", [], `spv-${id}.localhost:3100`);
    const csp = res.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("http://localhost:3000");
    expect(csp).toContain("http://localhost:3100");
    vi.unstubAllEnvs();
  });

  it("falls back to index.html for client-side routes", async () => {
    const res = await call("/todos/42", ["todos", "42"]);
    expect(await res.text()).toContain("<h1>todo</h1>");
  });

  it("hides the internal status marker", async () => {
    expect((await call("/__spark_status.json", ["__spark_status.json"])).status).toBe(404);
  });

  it("refuses to run app code on the builder origin", async () => {
    const res = await call("/", [], "localhost:3000");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(`http://spv-${id}.localhost:3000/`);
  });
});
