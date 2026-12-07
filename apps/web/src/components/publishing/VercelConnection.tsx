"use client";

import { type FormEvent, useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const ENDPOINT = "/api/integrations/vercel";

interface VercelStatus {
  connected: boolean;
  keyHint: string | null;
}

/** Connect or remove the Vercel account that Publish deploys to. */
export function VercelConnection() {
  const [status, setStatus] = useState<VercelStatus | null>(null);
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const inputId = useId();

  useEffect(() => {
    let cancelled = false;
    fetch(ENDPOINT)
      .then(async (res) => {
        if (!res?.ok) return;
        const data = (await res.json()) as VercelStatus;
        if (!cancelled && typeof data.connected === "boolean") setStatus(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const send = async (init: RequestInit) => {
    setIsSaving(true);
    setError(null);
    try {
      const res = await fetch(ENDPOINT, init);
      const data = (await res.json()) as VercelStatus & { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not update Vercel");
        return;
      }
      setStatus(data);
      setToken("");
    } catch {
      setError("Could not reach sparkweb");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void send({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
  };

  if (!status) return null;

  return (
    <div className="mt-3 rounded-md border border-border bg-muted/30 px-2.5 py-2 text-xs">
      {status.connected ? (
        <div className="flex items-center justify-between gap-2">
          <span className="truncate">
            Vercel connected <span className="font-mono">{status.keyHint}</span>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isSaving}
            onClick={() => void send({ method: "DELETE" })}
            className="h-6 px-2 text-2xs"
          >
            Remove
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-1.5">
          <label htmlFor={inputId} className="font-medium">
            Vercel access token
          </label>
          <p className="text-muted-foreground">
            Publishing deploys to your own Vercel account.{" "}
            <a
              href="https://vercel.com/account/settings/tokens"
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              Create a token
            </a>
          </p>
          <div className="flex gap-1.5">
            <Input
              id={inputId}
              type="password"
              autoComplete="off"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="h-7 text-xs"
            />
            <Button type="submit" size="sm" disabled={isSaving} className="h-7 text-xs">
              Connect
            </Button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-1.5 text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
