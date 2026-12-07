import { redirect } from "next/navigation";
import { ProjectWorkspaceClient } from "@/components/projects/ProjectWorkspaceClient";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

interface ProjectWorkspacePageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ prompt?: string; autostart?: string }>;
}

export default async function ProjectWorkspacePage({
  params,
  searchParams,
}: ProjectWorkspacePageProps) {
  const [{ id }, query] = await Promise.all([params, searchParams]);

  const user = await getCurrentUser();
  if (!user) {
    redirect(`/signin?next=${encodeURIComponent(`/projects/${id}`)}`);
  }

  return (
    <ProjectWorkspaceClient
      projectId={id}
      user={user}
      initialPrompt={query.prompt ?? null}
      autoStartPrompt={query.autostart === "1"}
    />
  );
}
