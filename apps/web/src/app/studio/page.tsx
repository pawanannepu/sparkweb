import { createBlankProjectWithStarter, db, listUserProjects } from "@spark/db";
import { redirect } from "next/navigation";
import { DEMO_USER, ensureDemoProject, getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

interface StudioEntryPageProps {
  searchParams: Promise<{ prompt?: string }>;
}

export default async function StudioEntryPage({ searchParams }: StudioEntryPageProps) {
  const params = await searchParams;
  const promptText = params.prompt?.trim();
  const nextQuery = promptText ? `/studio?prompt=${encodeURIComponent(promptText)}` : "/studio";

  const user = await getCurrentUser();
  if (!user) {
    redirect(`/signin?next=${encodeURIComponent(nextQuery)}`);
  }

  if (promptText) {
    const created = await createBlankProjectWithStarter(db, {
      userId: user.id,
      name: promptText.slice(0, 48),
      description: promptText,
      starterFiles: {},
      nameSource: "auto",
    });
    redirect(`/projects/${created.project.id}?prompt=${encodeURIComponent(promptText)}`);
  }

  if (user.id === DEMO_USER.id) {
    await ensureDemoProject(user.id, db);
  }

  const existing = await listUserProjects(db, { userId: user.id, limit: 1, offset: 0 });
  if (existing.items[0]) {
    redirect(`/projects/${existing.items[0].id}`);
  }

  const created = await createBlankProjectWithStarter(db, {
    userId: user.id,
    name: "New Workspace",
    description: "Workspace ready for AI code generation",
    starterFiles: {},
  });

  redirect(`/projects/${created.project.id}`);
}
