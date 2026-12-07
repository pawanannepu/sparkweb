import type { TemplateSummaryDto } from "@spark/shared";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { ProjectSwitcher } from "./ProjectSwitcher";
import { TemplateGallery } from "./TemplateGallery";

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

  it("shows fallback build banner for pending previews and loads static iframe for ready previews", async () => {
    render(<TemplateGallery initialTemplates={MOCK_TEMPLATES} />);

    const previewButtons = screen.getAllByRole("button", { name: "Preview" });
    const firstBtn = previewButtons[0];
    const secondBtn = previewButtons[1];
    if (!firstBtn || !secondBtn) {
      throw new Error("Expected two preview buttons");
    }

    // Ready template -> static iframe
    fireEvent.click(firstBtn);
    expect(screen.getByTitle("PulseFlow SaaS Landing preview")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    // Pending template -> fallback banner with Build Preview Now + Launch Live Sandbox
    fireEvent.click(secondBtn);
    expect(screen.getByText("Static preview bundle is not built yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Build Preview Now" })).toBeInTheDocument();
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
