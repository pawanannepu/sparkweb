import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import type { ProjectSummaryDto, TemplateSummaryDto } from "@spark/shared";
import { DashboardHome, DashboardShell } from "./index";

const pushMock = vi.fn();
const refreshMock = vi.fn();
const hardNavigateMock = vi.fn();

vi.mock("@/lib/navigation", () => ({
  hardNavigate: (url: string) => hardNavigateMock(url),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
  }),
  usePathname: () => "/dashboard",
}));

const testUser = {
  id: "user-pawan-1",
  email: "pawan@example.com",
  name: "Pawan Kumar",
  image: null,
};

const sampleProjects: ProjectSummaryDto[] = [
  {
    id: "proj-1",
    name: "Invoice Tracker",
    slug: "invoice-tracker",
    description: "Track recurring client invoices",
    forkedFromProjectId: null,
    updatedAt: "2026-12-07T00:00:00.000Z",
  },
];

const sampleTemplates: TemplateSummaryDto[] = [
  {
    id: "tpl-1",
    slug: "pulseflow-saas",
    name: "PulseFlow SaaS Landing",
    description: "Modern SaaS marketing page",
    category: "landing",
    tags: ["landing", "saas"],
    previewUrl: "/preview/templates/pulseflow-saas",
    remixCount: 12,
    featuredOrder: 1,
    previewStatus: "ready",
  },
];

describe("DashboardShell and DashboardHome", () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders left sidebar navigation links and personalized greeting", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            keys: [],
            envProviders: [],
            configuredProviders: ["openrouter"],
            providerModels: {
              openrouter: [
                {
                  id: "anthropic/claude-sonnet-4",
                  name: "Claude Sonnet 4",
                  provider: "openrouter",
                  tier: "paid",
                },
              ],
              anthropic: [],
              openai: [],
              gemini: [],
            },
          }),
          { status: 200 }
        )
      )
    );

    render(
      <DashboardHome user={testUser} initialProjects={sampleProjects} templates={sampleTemplates} />
    );

    expect(screen.getByText("Pawan's sparkweb")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "What's the vision, Pawan?" })).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "Dashboard navigation" });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "New" })).toHaveAttribute("href", "/dashboard");
    expect(screen.getByRole("link", { name: /Projects/i })).toHaveAttribute("href", "/projects");
    expect(screen.getByRole("link", { name: "Templates" })).toHaveAttribute("href", "/templates");
    expect(screen.getByRole("link", { name: "Deployments" })).toHaveAttribute(
      "href",
      "/deployments"
    );
    expect(screen.getByRole("link", { name: "AI & Keys" })).toHaveAttribute("href", "/settings");
  });

  it("creates a project from the dashboard prompt composer and navigates with autostart=1", async () => {
    window.localStorage.setItem("sparkweb:selected-model", "anthropic/claude-sonnet-4");

    const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/projects") && init?.method === "POST") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              project: {
                id: "proj-new-123",
                name: "Create a todo application",
                slug: "create-a-todo-application",
              },
              redirectUrl: "/projects/proj-new-123",
            }),
            { status: 201 }
          )
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            keys: [],
            envProviders: [],
            configuredProviders: ["openrouter"],
            providerModels: {
              openrouter: [
                {
                  id: "anthropic/claude-sonnet-4",
                  name: "Claude Sonnet 4",
                  provider: "openrouter",
                  tier: "paid",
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
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <DashboardHome user={testUser} initialProjects={sampleProjects} templates={sampleTemplates} />
    );

    const longPrompt = `Create a todo application. ${"Add many detailed features. ".repeat(1_000)}`;
    const textarea = screen.getByLabelText("Describe the application you want to build");
    fireEvent.change(textarea, { target: { value: longPrompt } });

    const buildButton = screen.getByRole("button", { name: /^Build$/i });
    fireEvent.click(buildButton);

    await waitFor(() => {
      expect(hardNavigateMock).toHaveBeenCalledWith("/projects/proj-new-123?autostart=1");
    });
    // The full prompt is handed off untruncated, outside the URL.
    expect(window.sessionStorage.getItem("sparkweb:pending-prompt:proj-new-123")).toBe(
      longPrompt.trim()
    );
    const createCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/api/projects"));
    const createBody = JSON.parse(String(createCall?.[1]?.body)) as { description: string };
    expect(createBody.description.length).toBeLessThanOrEqual(500);
  });

  it("signs out with a full page load so no signed-in page stays cached", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    render(<DashboardShell user={testUser}>content</DashboardShell>);

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    await waitFor(() => expect(hardNavigateMock).toHaveBeenCalledWith("/"));
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/signout", { method: "POST" });
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("renders DashboardShell children cleanly", () => {
    render(
      <DashboardShell user={testUser}>
        <div>Child Content</div>
      </DashboardShell>
    );

    expect(screen.getByText("Child Content")).toBeInTheDocument();
  });
});
