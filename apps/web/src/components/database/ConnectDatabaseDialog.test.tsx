import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ConnectDatabaseDialog } from "./ConnectDatabaseDialog";

describe("ConnectDatabaseDialog", () => {
  it("offers the three providers and submits the chosen provider's fields", async () => {
    const connect = vi.fn().mockResolvedValue(true);
    render(
      <ConnectDatabaseDialog
        database={{
          connection: null,
          env: null,
          isSaving: false,
          error: null,
          connect,
          disconnect: vi.fn(),
          clearError: vi.fn(),
        }}
        files={{}}
        isRewireDisabled={false}
        onRewire={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Connect Database" }));
    for (const name of ["Neon", "Supabase", "Firebase"]) {
      expect(screen.getByRole("button", { name })).toBeDefined();
    }
    fireEvent.click(screen.getByRole("button", { name: "Supabase" }));
    fireEvent.change(screen.getByLabelText("Project URL"), {
      target: { value: "https://abc.supabase.co" },
    });
    fireEvent.change(screen.getByLabelText("Anon / publishable key"), {
      target: { value: "key" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Test and connect" }));
    await waitFor(() =>
      expect(connect).toHaveBeenCalledWith("supabase", {
        url: "https://abc.supabase.co",
        anonKey: "key",
      })
    );
  });
});
