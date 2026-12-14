import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { CURATED_TEMPLATES } from "@spark/sandbox/templates";
import { AuthCard } from "@/components/auth/AuthCard";
import { LandingPromptBox } from "@/components/marketing/LandingPromptBox";
import { SiteHeader } from "@/components/marketing/SiteHeader";
import { ProjectsDashboard } from "@/components/projects/ProjectsDashboard";
import HomePage from "./page";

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
  usePathname: () => "/",
}));

describe("Landing, Auth, and Workspace Routes", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders the landing page without a database, featuring the curated templates in order", () => {
    render(<HomePage />);

    expect(screen.getByRole("link", { name: "Get Started" })).toHaveAttribute("href", "/signup");
    const featured = [...CURATED_TEMPLATES].sort((a, b) => a.featuredOrder - b.featuredOrder);
    const cards = screen.getAllByRole("link", { name: /Preview & Remix/ });
    expect(cards).toHaveLength(Math.min(featured.length, 4));
    cards.forEach((card, index) => {
      expect(card).toHaveTextContent(featured[index]?.name ?? "missing template");
    });
  });

  it("renders SiteHeader with Sign In and Get Started when signed out", () => {
    render(<SiteHeader user={null} />);

    expect(screen.getByText("sparkweb")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Features" })).toHaveAttribute("href", "/features");
    expect(screen.getByRole("link", { name: "Templates" })).toHaveAttribute("href", "/templates");
    expect(screen.getByRole("link", { name: "Pricing" })).toHaveAttribute("href", "/pricing");
    expect(screen.getByRole("link", { name: "Docs" })).toHaveAttribute("href", "/docs");
    expect(screen.getByRole("link", { name: "Sign In" })).toHaveAttribute("href", "/signin");
    expect(screen.getByRole("link", { name: /Get Started/i })).toHaveAttribute("href", "/signup");
  });

  it("renders clean SiteHeader with Dashboard CTA when signed in", () => {
    render(
      <SiteHeader
        user={{
          id: "00000000-0000-0000-0000-000000000001",
          email: "creator@sparkweb.local",
          name: "Creator",
        }}
      />
    );

    expect(screen.getByRole("link", { name: /Dashboard/i })).toHaveAttribute("href", "/dashboard");
    expect(screen.queryByRole("link", { name: "Projects" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Deployments" })).not.toBeInTheDocument();
  });

  it("routes LandingPromptBox to /signup?prompt=... when signed out and /studio?prompt=... when signed in", () => {
    const { rerender } = render(<LandingPromptBox isAuthenticated={false} />);

    const textarea = screen.getByLabelText("Describe the application you want to build");
    fireEvent.change(textarea, { target: { value: "Build an invoice tracker" } });
    fireEvent.click(screen.getByRole("button", { name: /Start Building/i }));

    expect(pushMock).toHaveBeenCalledWith("/signup?prompt=Build%20an%20invoice%20tracker");

    pushMock.mockClear();
    rerender(<LandingPromptBox isAuthenticated={true} />);
    fireEvent.click(screen.getByRole("button", { name: /Launch in Studio/i }));
    expect(pushMock).toHaveBeenCalledWith("/studio?prompt=Build%20an%20invoice%20tracker");
  });

  it("renders AuthCard with GitHub and Google OAuth buttons in signin and signup modes", () => {
    const { rerender } = render(
      <AuthCard
        mode="signin"
        nextPath="/projects"
        providers={{ github: true, google: true, demo: true }}
      />
    );

    expect(screen.getByRole("heading", { name: "Sign in to sparkweb" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Continue with GitHub/i })).toHaveAttribute(
      "href",
      "/api/auth/oauth/github?next=%2Fprojects"
    );
    expect(screen.getByRole("link", { name: /Continue with Google/i })).toHaveAttribute(
      "href",
      "/api/auth/oauth/google?next=%2Fprojects"
    );
    expect(
      screen.getByRole("button", { name: /Continue with Local Demo Account/i })
    ).toBeInTheDocument();

    rerender(
      <AuthCard
        mode="signup"
        nextPath="/studio"
        providers={{ github: true, google: true, demo: false }}
      />
    );

    expect(
      screen.getByRole("heading", { name: "Create your sparkweb account" })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Sign up with GitHub/i })).toHaveAttribute(
      "href",
      "/api/auth/oauth/github?next=%2Fstudio"
    );
    expect(
      screen.queryByRole("button", { name: /Continue with Local Demo Account/i })
    ).not.toBeInTheDocument();
  });

  it("loads a fresh document after demo sign-in so no signed-out page stays cached", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ redirectUrl: "/projects" })));
    render(
      <AuthCard
        mode="signin"
        nextPath="/projects"
        providers={{ github: false, google: false, demo: true }}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Continue with Local Demo Account/i }));

    await waitFor(() => expect(hardNavigateMock).toHaveBeenCalledWith("/projects"));
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("renders ProjectsDashboard and filters projects by search query", () => {
    render(
      <ProjectsDashboard
        user={{
          id: "00000000-0000-0000-0000-000000000001",
          email: "creator@sparkweb.local",
          name: "Creator",
        }}
        initialProjects={[
          {
            id: "11111111-1111-4111-8111-111111111111",
            name: "Analytics Portal",
            slug: "analytics-portal",
            description: "Revenue metrics dashboard",
            forkedFromProjectId: null,
            updatedAt: "2026-12-01T00:00:00.000Z",
          },
          {
            id: "22222222-2222-4222-8222-222222222222",
            name: "Booking App",
            slug: "booking-app",
            description: "PGlite appointment scheduler",
            forkedFromProjectId: "33333333-3333-4333-8333-333333333333",
            updatedAt: "2026-12-02T00:00:00.000Z",
          },
        ]}
      />
    );

    expect(screen.getByText("Analytics Portal")).toBeInTheDocument();
    expect(screen.getByText("Booking App")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search projects"), {
      target: { value: "Booking" },
    });

    expect(screen.queryByText("Analytics Portal")).not.toBeInTheDocument();
    expect(screen.getByText("Booking App")).toBeInTheDocument();
  });
});
