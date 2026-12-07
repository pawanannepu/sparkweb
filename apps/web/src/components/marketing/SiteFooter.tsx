import Link from "next/link";
import { LogoMark } from "@/components/brand";

const COLUMNS = [
  {
    title: "Platform",
    links: [
      { href: "/features", label: "Features Overview" },
      { href: "/templates", label: "Template Library" },
      { href: "/pricing", label: "Pricing & BYOK" },
      { href: "/docs", label: "Documentation" },
    ],
  },
  {
    title: "Capabilities",
    links: [
      { href: "/features#generation", label: "AI App Generation" },
      { href: "/features#inspector", label: "Visual Canvas Inspector" },
      { href: "/features#database", label: "Managed PGlite Database" },
      { href: "/features#hosting", label: "Isolated Live Hosting" },
    ],
  },
  {
    title: "Workspace",
    links: [
      { href: "/signin", label: "Sign In" },
      { href: "/signup", label: "Create Account" },
      { href: "/projects", label: "Projects Dashboard" },
      { href: "/deployments", label: "Deployments & Domains" },
    ],
  },
] as const;

export function SiteFooter() {
  return (
    <footer className="paper-grain border-t border-border bg-background">
      <div className="mx-auto max-w-[1320px] px-5 pb-10 pt-16 sm:px-8">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-6">
            <Link
              href="/"
              aria-label="sparkweb home"
              className="inline-flex items-center gap-3 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <LogoMark className="h-10 w-10" />
              <span className="font-serif text-4xl leading-none">sparkweb</span>
            </Link>
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
              Describe an application in plain words and receive working full-stack software with
              in-browser WebContainers, PGlite PostgreSQL, visual canvas editing, and isolated live
              hosting.
            </p>
          </div>

          {COLUMNS.map((column, index) => (
            <div key={column.title} className="lg:col-span-2">
              <h2 className="eyebrow">
                <span className="mr-2 text-ember-600 dark:text-ember-400">0{index + 1}</span>
                {column.title}
              </h2>
              <ul className="mt-4 space-y-2.5 text-sm">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-foreground/75 underline-offset-4 transition-colors hover:text-foreground hover:underline"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-16 flex flex-col gap-3 border-t border-border pt-6 font-mono text-2xs uppercase tracking-label text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>sparkweb — AI Full-Stack Application Builder</p>
          <p className="flex items-center gap-3">
            <span>Vite · React · Tailwind · PGlite</span>
            <span aria-hidden="true" className="h-px w-8 bg-border" />
            <span>Your code, your keys</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
