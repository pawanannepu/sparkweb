import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageIntro } from "@/components/marketing/PageIntro";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { SiteHeader } from "@/components/marketing/SiteHeader";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Documentation — sparkweb",
  description:
    "Quickstart guide, OAuth configuration, BYOK AI keys, WebContainer sandbox architecture, PGlite database tools, and live publishing docs.",
};

export default async function DocsPage() {
  const user = await getCurrentUser();

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader user={user} />

      <main className="flex-1">
        <PageIntro
          index="04"
          eyebrow="Documentation"
          title={
            <>
              sparkweb Studio & <em className="italic text-foreground/80">Platform Guide</em>
            </>
          }
          lede="Everything you need to authenticate with OAuth, configure AI provider keys, inspect in-browser databases, and publish applications to live domains."
        />

        <div className="mx-auto grid max-w-[1320px] gap-12 px-5 py-16 sm:px-8 lg:grid-cols-12">
          <aside className="space-y-4 lg:sticky lg:top-24 lg:col-span-3 lg:self-start">
            <p className="eyebrow">On This Page</p>
            <nav
              aria-label="Documentation sections"
              className="flex flex-col border-l border-foreground/20 text-sm [&>a]:-ml-px [&>a]:border-l [&>a]:border-transparent [&>a]:py-1.5 [&>a]:pl-4 [&>a]:text-foreground/70 [&>a:hover]:border-ember-500 [&>a:hover]:text-foreground"
            >
              <a href="#quickstart">1. Quickstart Workflow</a>
              <a href="#oauth-setup">2. OAuth Configuration</a>
              <a href="#api-keys">3. AI Provider Keys (BYOK)</a>
              <a href="#database-viewer">4. PGlite Database & SQL</a>
              <a href="#publishing">5. Live Publishing & Domains</a>
            </nav>
          </aside>

          <div className="space-y-0 lg:col-span-9 [&_p]:max-w-[72ch] [&_li]:max-w-[72ch]">
            <section
              id="quickstart"
              className="scroll-mt-24 space-y-4 border-b border-border pb-12 pt-2 [&+section]:pt-12"
            >
              <h2 className="font-serif text-4xl">1. Quickstart Workflow</h2>
              <p className="text-base leading-relaxed text-muted-foreground">
                Sign in on{" "}
                <Link
                  href="/signin"
                  className="text-foreground underline decoration-ember-500/60 underline-offset-4 hover:decoration-ember-500"
                >
                  /signin
                </Link>{" "}
                or{" "}
                <Link
                  href="/signup"
                  className="text-foreground underline decoration-ember-500/60 underline-offset-4 hover:decoration-ember-500"
                >
                  /signup
                </Link>{" "}
                using GitHub or Google OAuth. Once signed in, open{" "}
                <Link
                  href="/projects"
                  className="text-foreground underline decoration-ember-500/60 underline-offset-4 hover:decoration-ember-500"
                >
                  /projects
                </Link>{" "}
                to create a blank workspace or remix a starter from{" "}
                <Link
                  href="/templates"
                  className="text-foreground underline decoration-ember-500/60 underline-offset-4 hover:decoration-ember-500"
                >
                  /templates
                </Link>
                .
              </p>
              <p className="text-base leading-relaxed text-muted-foreground">
                Inside the studio (
                <code className="font-mono text-xs text-foreground">/projects/[id]</code>), describe
                your app in the Prompt Assistant, attach a UI screenshot or website URL for outline
                extraction, or toggle Inspect Mode in the Preview toolbar to click and edit elements
                directly.
              </p>
            </section>

            <section
              id="oauth-setup"
              className="scroll-mt-24 space-y-4 border-b border-border pb-12 pt-2 [&+section]:pt-12"
            >
              <h2 className="font-serif text-4xl">2. OAuth Configuration</h2>
              <p className="text-base leading-relaxed text-muted-foreground">
                sparkweb stores OAuth accounts and sessions directly in PostgreSQL (`users`,
                `accounts`, and `sessions` tables). Configure either or both providers via
                environment variables:
              </p>
              <pre className="overflow-x-auto rounded-[4px] bg-[#0d1524] p-5 font-mono text-xs leading-relaxed text-[#e6dfcf]">
                {`# GitHub OAuth (Callback: <APP_ORIGIN>/api/auth/callback/github)
GITHUB_CLIENT_ID=...
GITHUB_CLIENT_SECRET=...

# Google OAuth (Callback: <APP_ORIGIN>/api/auth/callback/google)
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...

# Session / state signing & API key encryption
AUTH_SECRET=...
SPARK_ENCRYPTION_KEY=...`}
              </pre>
              <p className="text-xs text-muted-foreground">
                In local development when OAuth client IDs are unset, `/signin` and `/signup` also
                offer a 1-click Local Demo Account session backed by PostgreSQL.
              </p>
            </section>

            <section
              id="api-keys"
              className="scroll-mt-24 space-y-4 border-b border-border pb-12 pt-2 [&+section]:pt-12"
            >
              <h2 className="font-serif text-4xl">3. AI Provider Keys (BYOK)</h2>
              <p className="text-base leading-relaxed text-muted-foreground">
                Configure your OpenRouter, Anthropic, OpenAI, or Gemini keys in{" "}
                <Link
                  href="/settings"
                  className="text-foreground underline decoration-ember-500/60 underline-offset-4 hover:decoration-ember-500"
                >
                  /settings
                </Link>{" "}
                or via the API Keys dialog inside the studio. Keys are encrypted at rest with
                AES-256-GCM using{" "}
                <code className="font-mono text-xs text-foreground">SPARK_ENCRYPTION_KEY</code> and
                never sent back to the browser after saving.
              </p>
            </section>

            <section
              id="database-viewer"
              className="scroll-mt-24 space-y-4 border-b border-border pb-12 pt-2 [&+section]:pt-12"
            >
              <h2 className="font-serif text-4xl">4. PGlite Database & SQL Console</h2>
              <p className="text-base leading-relaxed text-muted-foreground">
                Generated apps run an in-browser PostgreSQL instance powered by PGlite. Switch to
                the <strong className="text-foreground">Database</strong> tab in the workbench to
                browse tables, insert or edit rows, execute SQL queries, save reusable query
                snippets, or export current table rows into a seed file.
              </p>
            </section>

            <section
              id="publishing"
              className="scroll-mt-24 space-y-4 border-b border-border pb-12 pt-2 [&+section]:pt-12"
            >
              <h2 className="font-serif text-4xl">5. Live Publishing & Isolated Domains</h2>
              <p className="text-base leading-relaxed text-muted-foreground">
                Click <strong className="text-foreground">Publish</strong> in the studio top bar to
                build an isolated production Vite bundle and deploy it to your subdomain (or a
                verified custom domain). Monitor all deployed apps and domain SSL states from{" "}
                <Link
                  href="/deployments"
                  className="text-foreground underline decoration-ember-500/60 underline-offset-4 hover:decoration-ember-500"
                >
                  /deployments
                </Link>
                .
              </p>
            </section>

            <div className="mt-12 flex flex-wrap items-center justify-between gap-6 rounded-[4px] bg-tide-800 p-8 text-[#ece4d3]">
              <span className="font-serif text-3xl">Ready to build your first application?</span>
              <Link
                href={user ? "/studio" : "/signup"}
                className={buttonVariants({ variant: "ember", size: "lg", className: "gap-2" })}
              >
                <span>{user ? "Open Studio" : "Sign Up with OAuth"}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
