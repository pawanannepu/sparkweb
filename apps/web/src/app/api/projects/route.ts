import { createBlankProjectWithStarter, db, listUserProjects } from "@spark/db";
import {
  CreateProjectBodySchema,
  type CreateProjectResponse,
  ListProjectsQuerySchema,
  type ListProjectsResponse,
} from "@spark/shared";
import { type NextRequest, NextResponse } from "next/server";
import { DEMO_USER, ensureDemoProject, getCurrentUser } from "@/lib/auth";
import { runWithCreationIdempotencyAndRateLimit } from "@/lib/templates/rate-limit";
import { handleTemplateRouteError, serializeProjectSummary } from "@/lib/templates/serializers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const rawParams = {
      limit: req.nextUrl.searchParams.get("limit") ?? undefined,
      offset: req.nextUrl.searchParams.get("offset") ?? undefined,
    };

    const parsed = ListProjectsQuerySchema.safeParse(rawParams);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid project query parameters" },
        { status: 400 }
      );
    }

    if (user.id === DEMO_USER.id) {
      await ensureDemoProject(user.id, db);
    }

    const result = await listUserProjects(db, {
      userId: user.id,
      limit: parsed.data.limit,
      offset: parsed.data.offset,
    });

    const payload: ListProjectsResponse = {
      projects: result.items.map(serializeProjectSummary),
      total: result.total,
      limit: result.limit,
      offset: result.offset,
    };

    return NextResponse.json(payload);
  } catch (err) {
    return handleTemplateRouteError(err, "Failed to list projects");
  }
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    let rawBody: unknown = {};
    const contentLength = req.headers.get("content-length");
    if (contentLength !== "0") {
      try {
        const text = await req.text();
        rawBody = text.trim() ? JSON.parse(text) : {};
      } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
      }
    }

    const parsed = CreateProjectBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid project payload" },
        { status: 400 }
      );
    }

    const payload = await runWithCreationIdempotencyAndRateLimit<CreateProjectResponse>({
      userId: user.id,
      route: "POST:/api/projects",
      slug: "blank",
      rawIdempotencyKey: req.headers.get("idempotency-key"),
      execute: async () => {
        const created = await createBlankProjectWithStarter(db, {
          userId: user.id,
          name: parsed.data.name,
          description: parsed.data.description,
          starterFiles: {},
          ...(parsed.data.nameSource ? { nameSource: parsed.data.nameSource } : {}),
        });
        return {
          project: serializeProjectSummary(created.project),
          redirectUrl: `/projects/${created.project.id}`,
        };
      },
    });

    return NextResponse.json(payload, { status: 201 });
  } catch (err) {
    return handleTemplateRouteError(err, "Failed to create project");
  }
}
