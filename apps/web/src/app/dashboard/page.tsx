import { db, listPublishedTemplates, listUserProjects } from "@spark/db";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { DashboardHome } from "@/components/dashboard";
import { getCurrentUser } from "@/lib/auth";
import { ensureCuratedTemplatesSeeded } from "@/lib/templates/seed";
import { serializeProjectSummary, serializeTemplateSummary } from "@/lib/templates/serializers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Dashboard | sparkweb",
  description:
    "Describe what you want to build, launch apps with live AI models, and browse templates.",
};

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/signin?next=/dashboard");
  }

  await ensureCuratedTemplatesSeeded(db);

  const [projectsResult, templatesResult, reqHeaders] = await Promise.all([
    listUserProjects(db, { userId: user.id, limit: 12, offset: 0 }),
    listPublishedTemplates(db, { limit: 6, offset: 0 }),
    headers(),
  ]);

  const originCtx = {
    requestHost: reqHeaders.get("host"),
    forwardedHost: reqHeaders.get("x-forwarded-host"),
    forwardedProto: reqHeaders.get("x-forwarded-proto"),
  };

  const initialProjects = projectsResult.items.map(serializeProjectSummary);
  const templates = templatesResult.items.map((item) => serializeTemplateSummary(item, originCtx));

  return <DashboardHome user={user} initialProjects={initialProjects} templates={templates} />;
}
