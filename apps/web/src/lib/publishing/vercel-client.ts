/** Minimal Vercel REST client (spec 0012). `fetchImpl` is injectable for tests. */

const API_ORIGIN = "https://api.vercel.com";
const REQUEST_TIMEOUT_MS = 60_000;

export class VercelApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = "VercelApiError";
  }
}

export interface VercelFile {
  file: string;
  data: string;
  encoding: "utf-8" | "base64";
}

export interface VercelDeploymentState {
  id: string;
  projectId: string;
  readyState: string;
  url: string;
  errorMessage: string | null;
}

interface RawDeployment {
  id: string;
  projectId?: string;
  readyState?: string;
  status?: string;
  url?: string;
  errorMessage?: string;
}

function toState(raw: RawDeployment, projectId: string): VercelDeploymentState {
  return {
    id: raw.id,
    projectId: raw.projectId ?? projectId,
    readyState: raw.readyState ?? raw.status ?? "QUEUED",
    url: raw.url ?? "",
    errorMessage: raw.errorMessage ?? null,
  };
}

export function createVercelClient(token: string, fetchImpl: typeof fetch = fetch) {
  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetchImpl(`${API_ORIGIN}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      throw new VercelApiError(
        body?.error?.message ?? `Vercel request failed (${res.status})`,
        res.status
      );
    }
    return (res.status === 204 ? {} : await res.json()) as T;
  }

  const id = encodeURIComponent;

  return {
    async getUser(): Promise<{ username: string }> {
      const data = await request<{ user: { username?: string; email?: string } }>("/v2/user");
      return { username: data.user.username ?? data.user.email ?? "Vercel user" };
    },

    /** Finds the project, or creates it with public (unprotected) deployments. */
    async ensureProject(name: string): Promise<{ id: string }> {
      try {
        return await request<{ id: string }>(`/v9/projects/${id(name)}`);
      } catch (err) {
        if (!(err instanceof VercelApiError) || err.status !== 404) throw err;
      }
      const created = await request<{ id: string }>("/v11/projects", {
        method: "POST",
        body: JSON.stringify({ name, framework: "vite" }),
      });
      await request(`/v9/projects/${id(created.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ ssoProtection: null }),
      });
      return created;
    },

    async setEnv(projectId: string, env: Record<string, string>): Promise<void> {
      const variables = Object.entries(env).map(([key, value]) => ({
        key,
        value,
        type: "encrypted",
        target: ["production"],
      }));
      if (variables.length === 0) return;
      await request(`/v10/projects/${id(projectId)}/env?upsert=true`, {
        method: "POST",
        body: JSON.stringify(variables),
      });
    },

    async createDeployment(params: {
      name: string;
      projectId: string;
      files: VercelFile[];
    }): Promise<VercelDeploymentState> {
      const raw = await request<RawDeployment>(
        "/v13/deployments?forceNew=1&skipAutoDetectionConfirmation=1",
        {
          method: "POST",
          body: JSON.stringify({
            name: params.name,
            project: params.projectId,
            target: "production",
            files: params.files,
            projectSettings: { framework: "vite" },
          }),
        }
      );
      return toState(raw, params.projectId);
    },

    async getDeployment(deploymentId: string, projectId: string): Promise<VercelDeploymentState> {
      const raw = await request<RawDeployment>(`/v13/deployments/${id(deploymentId)}`);
      return toState(raw, projectId);
    },

    async getBuildLog(deploymentId: string): Promise<string> {
      const events = await request<Array<{ text?: string; payload?: { text?: string } }>>(
        `/v3/deployments/${id(deploymentId)}/events?builds=1&limit=-1`
      );
      return events
        .map((event) => event.text ?? event.payload?.text ?? "")
        .filter(Boolean)
        .join("\n");
    },

    /** The stable public address: a verified custom domain if any, else *.vercel.app. */
    async getProductionUrl(projectId: string): Promise<string | null> {
      const data = await request<{ domains: Array<{ name: string; verified: boolean }> }>(
        `/v9/projects/${id(projectId)}/domains`
      );
      const verified = data.domains
        .filter((domain) => domain.verified)
        .map((domain) => domain.name);
      const chosen = verified.find((name) => !name.endsWith(".vercel.app")) ?? verified[0];
      return chosen ? `https://${chosen}` : null;
    },

    async deleteProject(projectId: string): Promise<void> {
      try {
        await request(`/v9/projects/${id(projectId)}`, { method: "DELETE" });
      } catch (err) {
        if (!(err instanceof VercelApiError) || err.status !== 404) throw err;
      }
    },
  };
}

export type VercelClient = ReturnType<typeof createVercelClient>;
