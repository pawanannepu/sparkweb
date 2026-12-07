import { db, listPublishedTemplates } from "@spark/db";
import { TEMPLATE_CATEGORY_LABELS, type TemplateSummaryDto } from "@spark/shared";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CornerMarks, DepthGauge, IslandScene, LogoMark, SeaScene } from "@/components/brand";
import { LandingPromptBox } from "@/components/marketing/LandingPromptBox";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { SiteHeader } from "@/components/marketing/SiteHeader";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth";
import { ensureCuratedTemplatesSeeded } from "@/lib/templates/seed";
import { serializeTemplateSummary } from "@/lib/templates/serializers";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "sparkweb — Small prompts, vast software",
  description:
    "Describe an application in plain words and receive working full-stack software with in-browser WebContainers, PGlite PostgreSQL, visual canvas editing, and isolated live hosting.",
};

const CAPABILITIES = [
  {
    id: "generation",
    title: "In-Browser WebContainer Sandbox",
    description:
      "Every generated app boots a real Vite + React + Tailwind environment inside browser WebAssembly with zero cloud sandbox cold starts.",
    href: "/features#generation",
  },
  {
    id: "inspector",
    title: "Visual Canvas Inspector",
    description:
      "Point and click any rendered element to inspect JSX source locations, edit text inline, and apply Tailwind styles synced via AST.",
    href: "/features#inspector",
  },
  {
    id: "database",
    title: "Managed PGlite PostgreSQL",
    description:
      "Inspect generated tables, edit rows visually, run read-only or write SQL in a console, and export seed snapshots.",
    href: "/features#database",
  },
  {
    id: "self-healing",
    title: "Self-Healing Build Loop",
    description:
      "Runtime exceptions and Vite build errors are captured automatically, diagnosed with sibling imports, and repaired before commit.",
    href: "/features#self-healing",
  },
  {
    id: "history",
    title: "Time-Travel Snapshots & Branches",
    description:
      "Content-addressable snapshots track every prompt and canvas edit so you can inspect diffs, branch experiments, or roll back safely.",
    href: "/features#history",
  },
  {
    id: "hosting",
    title: "One-Click Isolated Live Hosting",
    description:
      "Publish clean production Vite bundles to dedicated subdomains or custom domains with DNS/SSL verification and instant rollbacks.",
    href: "/features#hosting",
  },
  {
    id: "multimodal",
    title: "Multimodal Screenshots & URLs",
    description:
      "Upload design mockups, hand sketches, or reference website URLs to extract color tokens and editable layout outlines before building.",
    href: "/features#multimodal",
  },
  {
    id: "ownership",
    title: "Full Code & Key Ownership",
    description:
      "Bring your own OpenRouter, Anthropic, OpenAI, or Gemini keys encrypted at rest with AES-256-GCM, and export standard React code.",
    href: "/pricing",
  },
] as const;

const VOYAGE = [
  {
    leg: "I",
    coord: "00.00° N",
    title: "Sign in & choose a model",
    body: "Authenticate with GitHub or Google, add your OpenRouter or direct provider key, and describe your app — or upload a screenshot or website URL.",
  },
  {
    leg: "II",
    coord: "12.40° N",
    title: "Iterate visually, inspect data",
    body: "Test live in WebContainers, tweak copy or Tailwind classes with the Canvas Inspector, browse PostgreSQL tables, and branch experiments with snapshots.",
  },
  {
    leg: "III",
    coord: "27.15° N",
    title: "Publish to an isolated live URL",
    body: "Deploy a clean production Vite build to your subdomain or custom domain while draft edits stay isolated until your next release.",
  },
] as const;

const POSTCARD_WASHES = ["bg-tide-700", "bg-ember-500", "bg-[#1c2a2e]", "bg-[#c9b48a]"] as const;

const SEA_TEXT = "text-[#ece4d3]";

async function loadFeaturedTemplates(): Promise<TemplateSummaryDto[]> {
  try {
    await ensureCuratedTemplatesSeeded(db);
    const reqHeaders = await headers();
    const originCtx = {
      requestHost: reqHeaders.get("host"),
      forwardedHost: reqHeaders.get("x-forwarded-host"),
      forwardedProto: reqHeaders.get("x-forwarded-proto"),
    };
    const result = await listPublishedTemplates(db, { limit: 4, offset: 0 });
    return result.items.map((item) => serializeTemplateSummary(item, originCtx));
  } catch {
    return [];
  }
}

export default async function HomePage() {
  const user = await getCurrentUser();
  if (user) {
    redirect("/dashboard");
  }

  const featuredTemplates = await loadFeaturedTemplates();

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <main className="flex-1">
        {/* ───────────────── Hero: the surface ───────────────── */}
        <section className="paper-grain relative isolate flex min-h-[760px] flex-col overflow-hidden sm:min-h-[100svh] sm:max-h-[1000px]">
          <SiteHeader user={user} overlay />
          <SeaScene className="absolute inset-0 -z-10" />

          <div className="mx-auto grid w-full max-w-[1320px] flex-1 grid-cols-12 px-5 pt-28 sm:px-8 sm:pt-32">
            <div className="col-span-12 space-y-7 lg:col-span-7">
              <p className="eyebrow animate-rise flex items-center gap-3 text-foreground/65">
                <span className="text-ember-600 dark:text-ember-400">01</span>
                <span aria-hidden="true" className="h-px w-8 bg-foreground/40" />
                <span>Field log · AI application studio</span>
              </p>
              <h1
                className="animate-rise text-balance font-serif text-5xl sm:text-6xl lg:text-7xl"
                style={{ animationDelay: "80ms" }}
              >
                Small prompts,
                <br />
                <em className="not-italic text-foreground/90">vast software.</em>
              </h1>
              <div
                className="animate-rise flex flex-col gap-7 sm:flex-row sm:items-end sm:gap-12"
                style={{ animationDelay: "160ms" }}
              >
                <p className="font-mono text-xs uppercase leading-[1.9] tracking-label text-foreground/75">
                  A few plain words.
                  <br />A working application.
                  <br />
                  Different scales.
                  <br />
                  The same curiosity.
                </p>
                <div className="flex flex-wrap items-center gap-5">
                  <Link
                    href="/signup"
                    className={buttonVariants({ size: "xl", className: "gap-3" })}
                  >
                    <span>Get Started Free</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/templates"
                    className="ink-link font-mono text-2xs uppercase tracking-label"
                  >
                    Explore Templates
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 rounded-full border border-current"
                    />
                  </Link>
                </div>
              </div>
            </div>

            <nav aria-label="Chapters" className="col-span-5 hidden justify-self-end lg:block">
              <ul className="space-y-1.5 border-l border-foreground/25 pl-4 font-mono text-2xs uppercase tracking-label text-foreground/65">
                <li>
                  <a href="#log" className="hover:text-foreground">
                    Prompts
                  </a>
                </li>
                <li>
                  <a href="#chart" className="hover:text-foreground">
                    Capabilities
                  </a>
                </li>
                <li>
                  <a href="#harbour" className="hover:text-foreground">
                    Templates
                  </a>
                </li>
                <li>
                  <a href="#voyage" className="hover:text-foreground">
                    Voyage
                  </a>
                </li>
              </ul>
            </nav>
          </div>

          {/* Beneath the surface */}
          <div
            className={cn(
              "relative mx-auto flex w-full max-w-[1320px] items-end justify-between px-5 pb-10 sm:px-8",
              SEA_TEXT
            )}
          >
            <p className="font-mono text-2xs uppercase leading-[1.9] tracking-label opacity-80">
              Beneath the surface
              <br />a larger kind
              <br />
              of software
            </p>
            <DepthGauge
              className="hidden opacity-80 md:flex"
              marks={[
                "0 m · Prompt",
                "200 m · Plan",
                "1,000 m · Code",
                "4,000 m · Database",
                "10,000 m · Live",
              ]}
            />
          </div>
        </section>

        {/* ───────────────── 02 · The log (prompt) ───────────────── */}
        <section id="log" className={cn("relative bg-[#07141d] scroll-mt-10", SEA_TEXT)}>
          <div className="mx-auto grid max-w-[1320px] gap-12 px-5 py-20 sm:px-8 sm:py-28 lg:grid-cols-12 lg:items-center">
            <div className="space-y-6 lg:col-span-5">
              <p className="flex items-center gap-3 font-mono text-2xs uppercase tracking-label opacity-70">
                <span className="text-ember-400">02</span>
                <span aria-hidden="true" className="h-px w-8 bg-current opacity-50" />
                <span>Begin a voyage</span>
              </p>
              <h2 className="text-balance font-serif text-5xl sm:text-6xl">
                Write one line. Watch an application surface.
              </h2>
              <p className="max-w-md text-base leading-relaxed opacity-70">
                sparkweb turns plain words, screenshots, or reference URLs into working React and
                PostgreSQL applications running live in your browser — complete with visual styling,
                database tools, and one-click publishing.
              </p>
            </div>
            <div className="lg:col-span-7">
              <LandingPromptBox isAuthenticated={Boolean(user)} onDark />
            </div>
          </div>
        </section>

        {/* ───────────────── 03 · Quiet tools (poster) ───────────────── */}
        <section
          id="chart"
          className="paper-grain relative scroll-mt-10 overflow-hidden border-b border-border"
        >
          <CornerMarks />
          <div className="relative min-h-[380px] lg:absolute lg:inset-y-0 lg:right-0 lg:w-1/2">
            <IslandScene className="absolute inset-0" />
          </div>
          <div className="mx-auto grid max-w-[1320px] lg:grid-cols-12">
            <div className="flex flex-col justify-center gap-8 px-5 py-20 sm:px-8 lg:col-span-6 lg:py-32">
              <p className="eyebrow flex items-center gap-3">
                <span className="text-ember-600 dark:text-ember-400">03</span>
                <span aria-hidden="true" className="h-px w-8 bg-foreground/30" />
                <span>Everything inside one studio</span>
              </p>
              <h2 className="font-poster text-7xl uppercase sm:text-9xl">
                Quiet
                <br />
                Tools
              </h2>
              <p className="max-w-xs font-serif text-xl leading-snug text-foreground/80">
                Between what you describe and what ships, we keep the craft still.
              </p>
              <Link
                href="/features"
                className="ink-link w-fit font-mono text-2xs uppercase tracking-label"
              >
                See All Capabilities
              </Link>
            </div>
          </div>
        </section>

        {/* Capability index */}
        <section className="mx-auto max-w-[1320px] px-5 py-20 sm:px-8 sm:py-24">
          <div className="flex flex-col justify-between gap-6 border-b border-foreground/80 pb-6 sm:flex-row sm:items-end">
            <h2 className="font-serif text-4xl sm:text-5xl">
              Built for creators and full-stack engineers
            </h2>
            <p className="eyebrow">Eight capabilities · one vertical slice each</p>
          </div>
          <ol className="grid sm:grid-cols-2">
            {CAPABILITIES.map((cap, index) => (
              <li
                key={cap.id}
                className="border-b border-border sm:odd:border-r sm:odd:pr-10 sm:even:pl-10"
              >
                <Link
                  href={cap.href}
                  className="group grid grid-cols-[auto_1fr_auto] gap-x-6 py-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="font-mono text-2xs tracking-label text-ember-600 dark:text-ember-400">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="space-y-2">
                    <span className="block font-serif text-2xl leading-tight">{cap.title}</span>
                    <span className="block max-w-md text-sm leading-relaxed text-muted-foreground">
                      {cap.description}
                    </span>
                  </span>
                  <ArrowUpRight
                    className="h-5 w-5 text-foreground/40 transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ember-500"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ol>
        </section>

        {/* ───────────────── 04 · Harbour (templates) ───────────────── */}
        {featuredTemplates.length > 0 && (
          <section id="harbour" className="scroll-mt-10 border-y border-border bg-card/60">
            <div className="mx-auto max-w-[1320px] px-5 py-20 sm:px-8 sm:py-24">
              <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
                <div className="space-y-4">
                  <p className="eyebrow flex items-center gap-3">
                    <span className="text-ember-600 dark:text-ember-400">04</span>
                    <span aria-hidden="true" className="h-px w-8 bg-foreground/30" />
                    <span>The harbour · template library</span>
                  </p>
                  <h2 className="font-serif text-4xl sm:text-6xl">
                    Remix working starters in one click
                  </h2>
                  <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
                    Preview real interactive templates on isolated origins, then duplicate them into
                    your workspace with seeded databases and prompts.
                  </p>
                </div>
                <Link
                  href="/templates"
                  className={buttonVariants({ variant: "outline", className: "gap-2" })}
                >
                  <span>Browse All Templates</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>

              <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                {featuredTemplates.map((tpl, index) => (
                  <Link
                    key={tpl.id}
                    href="/templates"
                    className="group flex flex-col overflow-hidden rounded-[4px] border border-border bg-background transition-shadow hover:shadow-[0_24px_50px_-30px_rgba(8,14,24,0.5)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div
                      className={cn(
                        "relative flex aspect-[4/3] items-end p-4",
                        POSTCARD_WASHES[index % POSTCARD_WASHES.length]
                      )}
                    >
                      <span className="absolute right-4 top-4 font-mono text-2xs tracking-label text-white/70">
                        No. {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="font-poster text-4xl uppercase leading-none text-white/90">
                        {tpl.name.split(" ")[0]}
                      </span>
                    </div>
                    <div className="flex flex-1 flex-col gap-2 p-5">
                      <span className="eyebrow">{TEMPLATE_CATEGORY_LABELS[tpl.category]}</span>
                      <h3 className="font-serif text-2xl leading-tight">{tpl.name}</h3>
                      <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                        {tpl.description}
                      </p>
                      <span className="mt-auto inline-flex items-center gap-1.5 pt-3 font-mono text-2xs uppercase tracking-label text-foreground/80 group-hover:text-ember-600 dark:group-hover:text-ember-400">
                        Preview & Remix
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* ───────────────── 05 · Voyage (how it works) ───────────────── */}
        <section
          id="voyage"
          className="mx-auto max-w-[1320px] scroll-mt-10 px-5 py-20 sm:px-8 sm:py-28"
        >
          <p className="eyebrow flex items-center gap-3">
            <span className="text-ember-600 dark:text-ember-400">05</span>
            <span aria-hidden="true" className="h-px w-8 bg-foreground/30" />
            <span>The voyage, in three legs</span>
          </p>
          <ol className="relative mt-12 grid gap-12 lg:grid-cols-3 lg:gap-10">
            <span
              aria-hidden="true"
              className="absolute left-0 right-0 top-[34px] hidden border-t border-dashed border-foreground/30 lg:block"
            />
            {VOYAGE.map((step) => (
              <li key={step.leg} className="relative space-y-4">
                <div className="flex items-center gap-4">
                  <span className="relative z-10 flex h-[68px] w-[68px] items-center justify-center rounded-full border border-foreground/70 bg-background font-serif text-3xl">
                    {step.leg}
                  </span>
                  <span className="eyebrow">{step.coord}</span>
                </div>
                <h3 className="font-serif text-3xl leading-tight">{step.title}</h3>
                <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
                  {step.body}
                </p>
              </li>
            ))}
          </ol>
        </section>

        {/* ───────────────── Closing: set sail ───────────────── */}
        <section className="relative overflow-hidden bg-tide-800 text-[#ece4d3]">
          <div className="mx-auto flex max-w-[1320px] flex-col gap-10 px-5 py-20 sm:px-8 sm:py-24 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-6">
              <p className="font-mono text-2xs uppercase tracking-label opacity-70">
                Self-hosted OAuth · encrypted keys · standard Vite output
              </p>
              <h2 className="font-poster text-7xl uppercase sm:text-9xl">Set sail</h2>
            </div>
            <div className="flex flex-col items-start gap-6 lg:items-end">
              <LogoMark className="h-16 w-16 [&_.fill-foreground]:fill-[#ece4d3] [&_.fill-background]:fill-tide-800 [&_.stroke-background]:stroke-tide-800" />
              <div className="flex flex-wrap gap-3">
                <Link
                  href="/signup"
                  className={buttonVariants({ variant: "ember", size: "xl", className: "gap-3" })}
                >
                  <span>Create Account</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/docs"
                  className={buttonVariants({
                    size: "xl",
                    variant: "outline",
                    className:
                      "border-[#ece4d3]/40 text-[#ece4d3] hover:border-[#ece4d3] hover:bg-white/5",
                  })}
                >
                  Read Docs
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
