import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { hasTemplateCover, TemplateCover } from "./TemplateCover";

describe("TemplateCover", () => {
  it("has bespoke cover art for the three experience templates only", () => {
    expect(hasTemplateCover("orbit-experience")).toBe(true);
    expect(hasTemplateCover("corvessa-spirits")).toBe(true);
    expect(hasTemplateCover("the-cel-studio")).toBe(true);
    expect(hasTemplateCover("saas-landing")).toBe(false);
  });

  it("renders the template's miniature hero", () => {
    render(<TemplateCover slug="the-cel-studio" name="THE CEL Studio Portfolio" index={2} />);
    expect(screen.getAllByText("THE-CEL").length).toBeGreaterThan(0);
    expect(screen.getByText("No. 03")).toBeDefined();
  });

  it("falls back to the postcard wash with the first word of the name", () => {
    render(<TemplateCover slug="saas-landing" name="PulseFlow SaaS Landing" index={0} />);
    expect(screen.getByText("PulseFlow")).toBeDefined();
  });

  it("is decorative and hidden from assistive tech", () => {
    const { container } = render(
      <TemplateCover slug="orbit-experience" name="Orbit Immersive Launch" index={0} />
    );
    expect(container.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
  });
});
