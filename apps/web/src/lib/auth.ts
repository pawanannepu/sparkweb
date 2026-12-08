import {
  createBlankProjectWithStarter,
  createDatabaseSession,
  type DatabaseClient,
  db,
  deleteDatabaseSession,
  eq,
  findUserSessionByToken,
  listUserProjects,
  projects,
  users,
} from "@spark/db";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";

/**
 * In production the `__Host-` prefix makes the browser refuse the cookie unless it is
 * Secure, host-only (no Domain) and scoped to `/`, so no subdomain can set or shadow it.
 */
export const SESSION_COOKIE_NAME =
  process.env.NODE_ENV === "production" ? "__Host-sparkweb_session" : "sparkweb_session";
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

export interface UserSession {
  id: string;
  email: string;
  name?: string | null;
  image?: string | null;
}

export const DEMO_USER: UserSession = {
  id: "00000000-0000-0000-0000-000000000001",
  email: "creator@sparkweb.local",
  name: "Sparkweb Creator",
  image: null,
};

export const DEMO_PROJECT_ID = "00000000-0000-0000-0000-000000000001";

export function isDemoAuthEnabled(): boolean {
  if (process.env.ENABLE_DEMO_AUTH === "false") {
    return false;
  }
  return process.env.NODE_ENV !== "production" || process.env.ENABLE_DEMO_AUTH === "true";
}

export function sanitizeNextRedirectPath(
  rawNext: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!rawNext || typeof rawNext !== "string") {
    return fallback;
  }
  const trimmed = rawNext.trim();
  // URL parsers drop tabs/newlines and treat "\\" as "/", so "/\t/evil.com" or "/\\evil.com"
  // would otherwise become the protocol-relative "//evil.com".
  // biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point
  if (!trimmed.startsWith("/") || /[\u0000-\u001f\u007f\\]/.test(trimmed)) {
    return fallback;
  }
  const base = "http://sparkweb.invalid";
  try {
    const resolved = new URL(trimmed, base);
    if (resolved.origin !== base) {
      return fallback;
    }
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback;
  }
}

export function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) {
    return null;
  }

  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key === name) {
      const value = part.slice(eqIndex + 1).trim();
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return null;
}

export function attachSessionCookie(
  response: NextResponse,
  sessionToken: string,
  expires: Date
): NextResponse {
  response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    expires,
  });
  return response;
}

export function clearSessionCookie(response: NextResponse): NextResponse {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
  });
  return response;
}

export async function ensureDemoUser(database: DatabaseClient = db): Promise<UserSession> {
  const existing = await database
    .select({ id: users.id, email: users.email, name: users.name, image: users.image })
    .from(users)
    .where(eq(users.id, DEMO_USER.id))
    .limit(1);

  if (existing.length > 0 && existing[0]) {
    return existing[0];
  }

  try {
    const inserted = await database
      .insert(users)
      .values({
        id: DEMO_USER.id,
        email: DEMO_USER.email,
        name: DEMO_USER.name,
        emailVerified: new Date(),
      })
      .returning();

    if (inserted[0]) {
      return {
        id: inserted[0].id,
        email: inserted[0].email,
        name: inserted[0].name,
        image: inserted[0].image,
      };
    }
  } catch {
    const fallback = await database
      .select({ id: users.id, email: users.email, name: users.name, image: users.image })
      .from(users)
      .where(eq(users.id, DEMO_USER.id))
      .limit(1);
    if (fallback[0]) return fallback[0];
  }

  return DEMO_USER;
}

export async function ensureDemoProject(
  userId: string = DEMO_USER.id,
  database: DatabaseClient = db
) {
  const existing = await database
    .select()
    .from(projects)
    .where(eq(projects.id, DEMO_PROJECT_ID))
    .limit(1);

  if (existing.length > 0 && existing[0]) {
    return existing[0];
  }

  try {
    const created = await database
      .insert(projects)
      .values({
        id: DEMO_PROJECT_ID,
        userId,
        name: "Demo Application",
        slug: "demo-application",
      })
      .returning();

    if (created[0]) return created[0];
  } catch {
    const fallback = await database
      .select()
      .from(projects)
      .where(eq(projects.id, DEMO_PROJECT_ID))
      .limit(1);
    if (fallback[0]) return fallback[0];
  }

  return {
    id: DEMO_PROJECT_ID,
    userId,
    name: "Demo Application",
    slug: "demo-application",
  };
}

/**
 * Ensures a newly signed-in user has at least one starter workspace.
 */
export async function ensureUserHasStarterProject(
  userId: string,
  database: DatabaseClient = db
): Promise<string> {
  const existing = await listUserProjects(database, { userId, limit: 1, offset: 0 });
  if (existing.items[0]) {
    return existing.items[0].id;
  }

  const created = await createBlankProjectWithStarter(database, {
    userId,
    name: "New Workspace",
    description: "Workspace ready for AI code generation",
    starterFiles: {},
  });
  return created.project.id;
}

async function resolveSessionToken(req?: Request): Promise<string | null> {
  if (req) {
    return parseCookieValue(req.headers.get("cookie"), SESSION_COOKIE_NAME);
  }

  try {
    const cookieStore = await cookies();
    return cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
  } catch {
    return null;
  }
}

export async function getCurrentUser(
  req?: Request,
  database: DatabaseClient = db
): Promise<UserSession | null> {
  const sessionToken = await resolveSessionToken(req);
  if (!sessionToken) {
    return null;
  }

  try {
    return await findUserSessionByToken(database, sessionToken);
  } catch {
    return null;
  }
}

export async function createUserSession(
  userId: string,
  database: DatabaseClient = db
): Promise<{ sessionToken: string; expires: Date }> {
  return createDatabaseSession(database, {
    userId,
    ttlMs: SESSION_TTL_SECONDS * 1000,
  });
}

export async function revokeRequestSession(
  req: Request,
  database: DatabaseClient = db
): Promise<void> {
  const sessionToken = parseCookieValue(req.headers.get("cookie"), SESSION_COOKIE_NAME);
  if (!sessionToken) {
    return;
  }
  await deleteDatabaseSession(database, sessionToken);
}
