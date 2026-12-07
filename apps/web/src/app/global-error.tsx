"use client";

import "./globals.css";

/**
 * Replaces the root layout when it fails, so it carries its own document and
 * uses only system fonts and the paper palette.
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <html lang="en">
      <head>
        <title>Rough waters — sparkweb</title>
      </head>
      <body className="min-h-screen bg-[#ece4d4] text-[#17181c] antialiased">
        <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-6 px-6 py-16">
          <p className="font-mono text-2xs uppercase tracking-label opacity-60">
            <span className="text-[#d6432c]">500</span> ·{" "}
            {error.digest ? `Log reference ${error.digest}` : "Something went wrong"}
          </p>
          <p
            aria-hidden="true"
            className="text-7xl font-black uppercase tracking-tight sm:text-9xl"
            style={{ fontFamily: "Impact, 'Arial Narrow', sans-serif" }}
          >
            Rough
            <br />
            waters
          </p>
          <h1 className="text-3xl" style={{ fontFamily: "Georgia, serif" }}>
            sparkweb ran aground while loading.
          </h1>
          <p className="max-w-md text-sm leading-relaxed opacity-70">
            The studio shell failed to start. Your projects are safe — try again in a moment.
          </p>
          <div className="flex gap-4">
            <button
              type="button"
              onClick={() => retry()}
              className="h-12 rounded-[3px] bg-[#17181c] px-7 font-mono text-2xs uppercase tracking-label text-[#ece4d3]"
            >
              Try Again
            </button>
            <a
              href="/"
              className="self-center font-mono text-2xs uppercase tracking-label underline underline-offset-4"
            >
              Return to Harbour
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
