import { db, listUserProjects } from "@spark/db";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ProjectsDashboard } from "@/components/projects/ProjectsDashboard";
import { DEMO_USER, ensureDemoProject, getCurrentUser } from "@/lib/auth";
import { serializeProjectSummary } from "@/lib/templates/serializers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Projects | sparkweb",
  description: "Manage your sparkweb applications, open studio workspaces, or create new apps.",
};

export default async function ProjectsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/signin?next=/projects");
  }

  if (user.id === DEMO_USER.id) {
    await ensureDemoProject(user.id, db);
  }

  const result = await listUserProjects(db, { userId: user.id, limit: 48, offset: 0 });
  const initialProjects = result.items.map(serializeProjectSummary);

  return <ProjectsDashboard user={user} initialProjects={initialProjects} />;
}
