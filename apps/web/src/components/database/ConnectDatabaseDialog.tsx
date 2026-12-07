"use client";

import {
  buildRewirePrompt,
  DATABASE_PROVIDER_LABELS,
  DATABASE_PROVIDERS,
  type DatabaseProvider,
} from "@spark/shared";
import { Check, Copy, Plug } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { useDatabaseConnection } from "@/hooks/useDatabaseConnection";
import { cn } from "@/lib/utils";

interface Field {
  name: string;
  label: string;
  placeholder: string;
  type: "text" | "password" | "textarea";
}

const PROVIDER_FIELDS: Record<DatabaseProvider, { help: string; fields: Field[] }> = {
  neon: {
    help: "Neon console → your project → Connect. The password stays on the server.",
    fields: [
      {
        name: "connectionString",
        label: "Connection string",
        placeholder: "postgresql://user:password@ep-….neon.tech/neondb",
        type: "password",
      },
    ],
  },
  supabase: {
    help: "Supabase → Project Settings → API. Use the anon or publishable key, never the secret key.",
    fields: [
      {
        name: "url",
        label: "Project URL",
        placeholder: "https://yourproject.supabase.co",
        type: "text",
      },
      { name: "anonKey", label: "Anon / publishable key", placeholder: "eyJ…", type: "password" },
    ],
  },
  firebase: {
    help: "Firebase console → Project settings → Your apps → Web app. Firestore must be turned on.",
    fields: [
      {
        name: "snippet",
        label: "firebaseConfig",
        placeholder: 'const firebaseConfig = { apiKey: "…", projectId: "…", … };',
        type: "textarea",
      },
    ],
  },
};

const SETUP_FILES: Partial<Record<DatabaseProvider, { path: string; where: string }>> = {
  supabase: { path: "supabase/schema.sql", where: "run it in the Supabase SQL editor" },
  firebase: { path: "firestore.rules", where: "publish it under Firestore → Rules" },
};

export interface ConnectDatabaseDialogProps {
  database: ReturnType<typeof useDatabaseConnection>;
  /** Project files, to surface the schema or rules file the user must apply. */
  files: Record<string, { content: string }>;
  isRewireDisabled: boolean;
  onRewire: (prompt: string) => void;
}

export function ConnectDatabaseDialog({
  database,
  files,
  isRewireDisabled,
  onRewire,
}: ConnectDatabaseDialogProps) {
  const { connection, isSaving, error, connect, disconnect, clearError } = database;
  const [isOpen, setIsOpen] = useState(false);
  const [provider, setProvider] = useState<DatabaseProvider>("neon");
  const [values, setValues] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);

  const setup = connection ? SETUP_FILES[connection.provider] : undefined;
  const setupContent = setup ? files[setup.path]?.content : undefined;
  const { help, fields } = PROVIDER_FIELDS[provider];

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (await connect(provider, values)) setValues({});
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        if (!open) {
          setValues({});
          clearError();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 px-2.5 text-xs">
          <Plug className="h-3.5 w-3.5 text-ember-500" aria-hidden="true" />
          <span>
            {connection
              ? `${DATABASE_PROVIDER_LABELS[connection.provider]} connected`
              : "Connect Database"}
          </span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Connect a database</DialogTitle>
          <DialogDescription>
            Give your app a real database. sparkweb tests the connection, stores it encrypted and
            passes it to your published app.
          </DialogDescription>
        </DialogHeader>

        {connection ? (
          <div className="space-y-3 text-xs">
            <p className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2">
              Connected to {DATABASE_PROVIDER_LABELS[connection.provider]}:{" "}
              <span className="break-all font-mono">{connection.hint}</span>
            </p>
            <p className="text-muted-foreground">
              Next, let Spark move your app's data code to this database. This uses AI credits. Rows
              already in the preview database are not copied.
            </p>
            {setup && (
              <div className="space-y-1.5">
                <p className="text-muted-foreground">
                  After rewiring, copy <span className="font-mono">{setup.path}</span> and{" "}
                  {setup.where}.
                </p>
                {setupContent && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1.5 text-xs"
                    onClick={async () => {
                      await navigator.clipboard.writeText(setupContent);
                      setCopied(true);
                    }}
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>Copy {setup.path}</span>
                  </Button>
                )}
              </div>
            )}
            <div className="flex justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isSaving}
                onClick={() => void disconnect()}
                className="text-xs text-destructive"
              >
                Disconnect
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isRewireDisabled}
                className="text-xs"
                onClick={() => {
                  setIsOpen(false);
                  onRewire(buildRewirePrompt(connection.provider));
                }}
              >
                Rewire app with Spark
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <fieldset className="grid grid-cols-3 gap-2">
              <legend className="sr-only">Database provider</legend>
              {DATABASE_PROVIDERS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={provider === option}
                  onClick={() => {
                    setProvider(option);
                    setValues({});
                    clearError();
                  }}
                  className={cn(
                    "rounded-md border px-2 py-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    provider === option
                      ? "border-ember-500 bg-ember-500/10 text-foreground"
                      : "border-border text-muted-foreground hover:text-foreground"
                  )}
                >
                  {DATABASE_PROVIDER_LABELS[option]}
                </button>
              ))}
            </fieldset>
            <p className="text-xs text-muted-foreground">{help}</p>
            {fields.map((field) => {
              const id = `connect-${provider}-${field.name}`;
              const shared = {
                id,
                required: true,
                autoComplete: "off",
                spellCheck: false,
                placeholder: field.placeholder,
                value: values[field.name] ?? "",
              };
              const update = (value: string) =>
                setValues((prev) => ({ ...prev, [field.name]: value }));
              return (
                <div key={id} className="space-y-1">
                  <label htmlFor={id} className="text-xs font-medium">
                    {field.label}
                  </label>
                  {field.type === "textarea" ? (
                    <Textarea
                      {...shared}
                      rows={6}
                      className="font-mono text-xs"
                      onChange={(e) => update(e.target.value)}
                    />
                  ) : (
                    <Input
                      {...shared}
                      type={field.type}
                      className="font-mono text-xs"
                      onChange={(e) => update(e.target.value)}
                    />
                  )}
                </div>
              );
            })}
            {error && (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" size="sm" isLoading={isSaving} disabled={isSaving}>
              Test and connect
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
