import { ArrowRight, KeyRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { IslandScene } from "@/components/brand";
import { PageIntro } from "@/components/marketing/PageIntro";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { SiteHeader } from "@/components/marketing/SiteHeader";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pricing — sparkweb",
  description:
    "Open-source BYOK studio with unlimited in-browser WebContainers and PGlite, plus managed edge hosting options.",
};

const PLANS = [
  {
    name: "Creator Studio (BYOK)",
    price: "$0",
    cadence: "forever",
    badge: "Open Source",
    description:
      "Bring your own OpenRouter, Anthropic, OpenAI, or Gemini API key. Run unlimited WebContainer previews and PGlite databases directly in your browser.",
    ctaLabel: "Get Started Free",
    ctaHref: "/signup",
    highlighted: true,
    features: [
      "GitHub & Google OAuth authentication",
      "Unlimited projects, branches & snapshots",
      "Encrypted BYOK API keys (AES-256-GCM at rest)",
      "Visual Canvas Inspector & AST Tailwind sync",
      "Self-healing build & runtime verification",
      "Managed PGlite PostgreSQL & SQL Console",
      "Full template library & 1-click remixing",
    ],
  },
  {
    name: "Self-Hosted / Team Node",
    price: "Self-Host",
    cadence: "your infra",
    badge: "Full Ownership",
    description:
      "Deploy sparkweb on your own PostgreSQL, S3/R2 artifact store, and Cloudflare edge router for complete data and domain sovereignty.",
    ctaLabel: "Read Deployment Docs",
    ctaHref: "/docs",
    highlighted: false,
    features: [
      "Everything in Creator Studio (BYOK)",
      "Custom wildcard domain edge router (*.sparkapps.dev)",
      "Automated DNS TXT/CNAME verification & SSL",
      "Isolated static Vite build artifact storage",
      "PostgreSQL session & snapshot storage",
      "Zero proprietary runtime lock-in",
    ],
  },
] as const;

export default async function PricingPage() {
  const user = await getCurrentUser();

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader user={user} />

      <main className="flex-1">
        <PageIntro
          index="03"
          eyebrow="Bring your own key (BYOK)"
          title={
            <>
              Zero token markups.{" "}
              <em className="italic text-foreground/80">Full code ownership.</em>
            </>
          }
          lede="Because previews and databases run inside your browser via WebContainers and PGlite, sparkweb requires zero cloud VM billing for building and testing."
        />

        <div className="mx-auto grid max-w-[1320px] gap-6 px-5 py-16 sm:px-8 sm:py-20 md:grid-cols-2">
          {PLANS.map((plan, index) => (
            <section
              key={plan.name}
              aria-labelledby={`plan-${index}`}
              className={cn(
                "relative flex flex-col justify-between overflow-hidden rounded-[4px] p-8 sm:p-10",
                plan.highlighted
                  ? "bg-tide-800 text-[#ece4d3]"
                  : "border border-foreground/20 bg-card"
              )}
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-2xs uppercase tracking-label opacity-70">
                    Plan {String.fromCharCode(65 + index)} · {plan.badge}
                  </span>
                  {plan.highlighted && (
                    <span className="h-2.5 w-2.5 rounded-full bg-ember-500" aria-hidden="true" />
                  )}
                </div>
                <h2 id={`plan-${index}`} className="mt-6 font-serif text-4xl">
                  {plan.name}
                </h2>

                <div
                  className={cn(
                    "mt-6 flex items-baseline gap-3 border-b pb-8",
                    plan.highlighted ? "border-[#ece4d3]/20" : "border-border"
                  )}
                >
                  <span className="font-poster text-7xl uppercase leading-none">{plan.price}</span>
                  <span className="font-mono text-2xs uppercase tracking-label opacity-70">
                    / {plan.cadence}
                  </span>
                </div>

                <p className="mt-6 text-sm leading-relaxed opacity-80">{plan.description}</p>

                <ul className="mt-8 space-y-3 text-sm">
                  {plan.features.map((feat, featIndex) => (
                    <li key={feat} className="grid grid-cols-[2rem_1fr] items-baseline">
                      <span className="font-mono text-2xs tracking-label opacity-55">
                        {String(featIndex + 1).padStart(2, "0")}
                      </span>
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-10">
                <Link
                  href={user && plan.ctaHref === "/signup" ? "/studio" : plan.ctaHref}
                  className={buttonVariants({
                    variant: plan.highlighted ? "ember" : "default",
                    size: "xl",
                    className: "w-full gap-3",
                  })}
                >
                  <span>
                    {user && plan.ctaHref === "/signup" ? "Open Your Studio" : plan.ctaLabel}
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </section>
          ))}
        </div>

        <section className="paper-grain relative mx-auto grid max-w-[1320px] overflow-hidden border-y border-border md:grid-cols-2">
          <div className="flex flex-col justify-center gap-5 px-5 py-14 sm:px-8">
            <p className="eyebrow flex items-center gap-2">
              <KeyRound className="h-3.5 w-3.5 text-ember-500" aria-hidden="true" />
              Free models supported via OpenRouter
            </p>
            <h2 className="font-serif text-4xl leading-tight">
              Sail on free winds, or bring your own engine.
            </h2>
            <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
              Add an OpenRouter API key in Settings to use free (:free) or paid models across
              Claude, GPT, Gemini, DeepSeek, Qwen, and Llama.
            </p>
            <Link
              href={user ? "/settings" : "/signin?next=/settings"}
              className={buttonVariants({ variant: "outline", className: "w-fit gap-2" })}
            >
              <span>Configure API Keys</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="relative min-h-[320px]">
            <IslandScene className="absolute inset-0" />
          </div>
        </section>
        <div className="h-20" />
      </main>

      <SiteFooter />
    </div>
  );
}
