import type { TemplateSummaryDto } from "@spark/shared";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { hardNavigate } from "@/lib/navigation";
import { ProjectSwitcher } from "./ProjectSwitcher";
import { TemplateGallery } from "./TemplateGallery";
import { liveSandboxUrl } from "./TemplatePreviewModal";

vi.mock("@/lib/navigation", () => ({ hardNavigate: vi.fn() }));

function setCrossOriginIsolated(value: boolean): void {
  Object.defineProperty(window, "crossOriginIsolated", { configurable: true, value });
}

function jsonResponse(body: unknown, ok = true) {
  return { ok, status: ok ? 200 : 500, json: async () => body };
}

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
  }),
  usePathname: () => "/templates",
}));

const MOCK_TEMPLATES: TemplateSummaryDto[] = [
  {
    id: "11111111-1111-1111-1111-111111111111",
    slug: "saas-landing",
    name: "PulseFlow SaaS Landing",
    description: "Modern landing page with pricing toggle",
    category: "landing",
    tags: ["marketing", "pricing"],
    remixCount: 4,
    featuredOrder: 1,
    previewStatus: "ready",
    previewUrl: "http://tpl-saas-landing.localhost:3000",
  },
  {
    id: "22222222-2222-2222-2222-222222222222",
    slug: "booking-system",
    name: "Atelier Booking System",
    description: "PGlite appointment scheduler",
    category: "booking",
    tags: ["scheduling", "pglite"],
    remixCount: 2,
    featuredOrder: 2,
    previewStatus: "pending",
    previewUrl: "http://tpl-booking-system.localhost:3000",
  },
];

describe("TemplateGallery & ProjectSwitcher", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.mocked(hardNavigate).mockClear();
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/");
    setCrossOriginIsolated(false);
  });

  it("filters templates by category and search, and renders empty state reset", () => {
    render(<TemplateGallery initialTemplates={MOCK_TEMPLATES} />);

    expect(screen.getByText("Blank Starter")).toBeInTheDocument();
    expect(screen.getByText("PulseFlow SaaS Landing")).toBeInTheDocument();
    expect(screen.getByText("Atelier Booking System")).toBeInTheDocument();

    expect(screen.queryByRole("button", { name: "Admin Dashboard" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Internal Tool" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Booking System" }));
    expect(screen.queryByText("PulseFlow SaaS Landing")).not.toBeInTheDocument();
    expect(screen.getByText("Atelier Booking System")).toBeInTheDocument();

    const searchInput = screen.getByLabelText("Search templates");
    fireEvent.change(searchInput, { target: { value: "nonexistent" } });
    expect(screen.getByText("No templates match your current filter.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("PulseFlow SaaS Landing")).toBeInTheDocument();
  });

  it("loads the saved static bundle for ready templates without building", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<TemplateGallery initialTemplates={MOCK_TEMPLATES} />);

    const [readyBtn] = screen.getAllByRole("button", { name: "Preview" });
    if (!readyBtn) throw new Error("Expected a preview button");
    fireEvent.click(readyBtn);

    expect(screen.getByTitle("PulseFlow SaaS Landing preview")).toHaveAttribute(
      "src",
      "http://tpl-saas-landing.localhost:3000"
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("builds and saves a missing static preview on first open, then shows it", async () => {
    let finishBuild: (value: unknown) => void = () => {};
    const fetchMock = vi.fn().mockReturnValue(
      new Promise((resolve) => {
        finishBuild = resolve;
      })
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<TemplateGallery initialTemplates={MOCK_TEMPLATES} />);

    const pendingBtn = screen.getAllByRole("button", { name: "Preview" })[1];
    if (!pendingBtn) throw new Error("Expected a second preview button");
    fireEvent.click(pendingBtn);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/templates/booking-system/preview-build", {
      method: "POST",
    });
    expect(screen.getByText("Preparing the preview")).toBeInTheDocument();

    finishBuild(
      jsonResponse({
        previewStatus: "ready",
        previewUrl: "http://tpl-booking-system.localhost:3000",
      })
    );
    expect(await screen.findByTitle("Atelier Booking System preview")).toHaveAttribute(
      "src",
      "http://tpl-booking-system.localhost:3000"
    );

    // Reopening uses the saved bundle: no second build.
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(pendingBtn);
    expect(screen.getByTitle("Atelier Booking System preview")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("falls back to the build and live sandbox controls when the build fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse({ previewStatus: "failed", errorMessage: "vite build exploded" }, false)
        )
    );
    render(<TemplateGallery initialTemplates={MOCK_TEMPLATES} />);

    const pendingBtn = screen.getAllByRole("button", { name: "Preview" })[1];
    if (!pendingBtn) throw new Error("Expected a second preview button");
    fireEvent.click(pendingBtn);

    expect(await screen.findByRole("alert")).toHaveTextContent("vite build exploded");
    expect(screen.getByText("Static preview bundle is not built yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Build Preview Now" })).toBeEnabled();
  });

  it("reloads into a cross-origin isolated page before booting the live sandbox", () => {
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => {})));
    render(<TemplateGallery initialTemplates={MOCK_TEMPLATES} />);

    const [readyBtn] = screen.getAllByRole("button", { name: "Preview" });
    if (!readyBtn) throw new Error("Expected a preview button");
    fireEvent.click(readyBtn);
    fireEvent.click(screen.getByRole("button", { name: "Launch Live Sandbox" }));

    expect(hardNavigate).toHaveBeenCalledWith(liveSandboxUrl("saas-landing"));
    expect(screen.queryByTitle("PulseFlow SaaS Landing live sandbox")).not.toBeInTheDocument();
  });

  it("explains instead of reloading again when isolation still is not available", () => {
    window.sessionStorage.setItem("sparkweb:template-isolation-reload", "saas-landing");
    render(<TemplateGallery initialTemplates={MOCK_TEMPLATES} />);

    const [readyBtn] = screen.getAllByRole("button", { name: "Preview" });
    if (!readyBtn) throw new Error("Expected a preview button");
    fireEvent.click(readyBtn);
    fireEvent.click(screen.getByRole("button", { name: "Launch Live Sandbox" }));

    expect(hardNavigate).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("cross-origin isolation");
  });

  it("reopens the live sandbox from the gallery URL once the page is isolated", async () => {
    setCrossOriginIsolated(true);
    window.sessionStorage.setItem("sparkweb:template-isolation-reload", "saas-landing");
    window.history.replaceState(null, "", liveSandboxUrl("saas-landing"));
    const fetchMock = vi.fn().mockReturnValue(new Promise(() => {}));
    vi.stubGlobal("fetch", fetchMock);

    render(<TemplateGallery initialTemplates={MOCK_TEMPLATES} />);

    expect(await screen.findByTitle("PulseFlow SaaS Landing live sandbox")).toHaveAttribute(
      "src",
      "/sandbox/runner"
    );
    expect(fetchMock).toHaveBeenCalledWith("/api/templates/saas-landing?includeFiles=true");
    expect(hardNavigate).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
    expect(window.sessionStorage.getItem("sparkweb:template-isolation-reload")).toBeNull();
  });

  it("opens ProjectSwitcher and lists user projects from GET /api/projects", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        projects: [
          {
            id: "00000000-0000-0000-0000-000000000001",
            name: "Demo Application",
            slug: "demo-application",
            description: null,
            forkedFromProjectId: null,
            updatedAt: new Date().toISOString(),
          },
          {
            id: "33333333-3333-3333-3333-333333333333",
            name: "Atelier Booking System (Remix)",
            slug: "atelier-booking-system-remix",
            description: null,
            forkedFromProjectId: "22222222-2222-2222-2222-222222222222",
            updatedAt: new Date().toISOString(),
          },
        ],
        total: 2,
        limit: 24,
        offset: 0,
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ProjectSwitcher
        currentProjectId="00000000-0000-0000-0000-000000000001"
        currentProjectName="Demo Application"
      />
    );

    const trigger = screen.getByRole("button", { name: "Switch project" });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    fireEvent.click(trigger);

    await waitFor(() => {
      expect(screen.getByText("Atelier Booking System (Remix)")).toBeInTheDocument();
    });
    expect(screen.getByText("New Blank Project")).toBeInTheDocument();
    expect(screen.getByText("Browse Templates")).toBeInTheDocument();
  });
});
