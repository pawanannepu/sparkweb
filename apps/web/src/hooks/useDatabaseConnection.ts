"use client";

import type { DatabaseProvider } from "@spark/shared";
import { useCallback, useEffect, useState } from "react";

export interface DatabaseConnectionState {
  connection: { provider: DatabaseProvider; hint: string } | null;
  env: Record<string, string> | null;
}

const DISCONNECTED: DatabaseConnectionState = { connection: null, env: null };

export function useDatabaseConnection(projectId: string) {
  const [state, setState] = useState<DatabaseConnectionState>(DISCONNECTED);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endpoint = `/api/projects/${projectId}/connection`;

  useEffect(() => {
    let cancelled = false;
    setState(DISCONNECTED);
    fetch(endpoint)
      .then(async (res) => {
        if (!res?.ok) return;
        const data = (await res.json()) as Partial<DatabaseConnectionState>;
        if (!cancelled && data.connection) {
          setState({ connection: data.connection, env: data.env ?? null });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [endpoint]);

  const send = useCallback(
    async (init: RequestInit): Promise<boolean> => {
      setIsSaving(true);
      setError(null);
      try {
        const res = await fetch(endpoint, init);
        const data = (await res.json()) as DatabaseConnectionState & { error?: string };
        if (!res.ok) {
          setError(data.error ?? "Could not update the database connection");
          return false;
        }
        setState({ connection: data.connection, env: data.env });
        return true;
      } catch {
        setError("Could not reach sparkweb");
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [endpoint]
  );

  const connect = useCallback(
    (provider: DatabaseProvider, fields: Record<string, string>) =>
      send({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, fields }),
      }),
    [send]
  );

  const disconnect = useCallback(() => send({ method: "DELETE" }), [send]);

  return { ...state, isSaving, error, connect, disconnect, clearError: () => setError(null) };
}
