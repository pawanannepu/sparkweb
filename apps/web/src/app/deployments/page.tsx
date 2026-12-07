import { buildDeploymentUrl, db, listUserDeploymentsOverview } from "@spark/db";
import { ArrowRight, ExternalLink, ShieldAlert, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppPageHeader, DashboardShell, EmptyHarbour } from "@/components/dashboard";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Deployments & Domains — sparkweb",
  description:
    "View live published applications, platform subdomains, custom domain verification, and SSL certificate statuses.",
};

export default async function DeploymentsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/signin?next=/deployments");
  }

  const rows = await listUserDeploymentsOverview(db, user.id);

  return (
    <DashboardShell user={user} projectsCount={rows.length}>
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-8 sm:py-14">
        <AppPageHeader
          index="04"
          eyebrow="Harbour master · live sites"
          title="Deployments & Custom Domains"
          description="Monitor live published applications, isolated subdomains, and SSL verification across your projects."
          actions={
            <Link
              href="/dashboard"
              className={buttonVariants({ variant: "outline", className: "gap-1.5" })}
            >
              <span>Back to Dashboard</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          }
        />

        {rows.length === 0 ? (
          <EmptyHarbour
            className="mt-8"
            title="No projects to deploy yet"
            description="Create an application in the studio and click Publish in the top bar to deploy an isolated production bundle."
          >
            <Link href="/studio" className={buttonVariants()}>
              Open Studio
            </Link>
          </EmptyHarbour>
        ) : (
          <ol className="mt-4">
            {rows.map(({ project, domain, activeDeployment, latestDeployment }) => {
              const liveUrl = domain ? buildDeploymentUrl(domain) : null;
              const isLive = Boolean(activeDeployment && liveUrl);
              const customVerified =
                domain?.customDomain &&
                domain.verificationStatus === "verified" &&
                domain.sslStatus === "active";

              return (
                <li
                  key={project.id}
                  className="flex flex-col justify-between gap-4 border-b border-border py-6 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="font-serif text-2xl leading-tight text-foreground">
                        {project.name}
                      </h2>
                      {isLive ? (
                        <Badge variant="success" className="gap-1.5 text-2xs">
                          <span
                            className="h-1.5 w-1.5 animate-pulse rounded-full bg-current"
                            aria-hidden="true"
                          />
                          Live
                        </Badge>
                      ) : latestDeployment ? (
                        <Badge variant="secondary" className="text-2xs capitalize">
                          {latestDeployment.status}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-2xs text-muted-foreground">
                          Unpublished
                        </Badge>
                      )}
                    </div>

                    {domain ? (
                      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        <span className="font-mono text-foreground/80">{liveUrl}</span>
                        {domain.customDomain && (
                          <span className="inline-flex items-center gap-1">
                            {customVerified ? (
                              <ShieldCheck
                                className="h-3.5 w-3.5 text-emerald-500"
                                aria-hidden="true"
                              />
                            ) : (
                              <ShieldAlert
                                className="h-3.5 w-3.5 text-amber-500"
                                aria-hidden="true"
                              />
                            )}
                            <span>
                              {domain.customDomain} ({domain.verificationStatus})
                            </span>
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Not published yet. Open the studio to publish to an isolated subdomain.
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {isLive && liveUrl && (
                      <a
                        href={liveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonVariants({
                          variant: "outline",
                          size: "sm",
                          className: "h-8 gap-1.5 text-xs",
                        })}
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Visit Live</span>
                      </a>
                    )}
                    <Link
                      href={`/projects/${project.id}`}
                      className={buttonVariants({ size: "sm", className: "h-8 gap-1.5 text-xs" })}
                    >
                      <span>Manage in Studio</span>
                    </Link>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </DashboardShell>
  );
}
