import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, inArray } from "drizzle-orm";
import type { DatabaseClient } from "./queries";
import {
  accounts,
  type Deployment,
  deployments,
  type Project,
  type ProjectDomain,
  projectDomains,
  projects,
  sessions,
  users,
} from "./schema/index";

const DEFAULT_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface AuthenticatedUserRecord {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
}

export interface UpsertOAuthAccountParams {
  provider: string;
  providerAccountId: string;
  email: string;
  /** True only when the provider itself vouches that the user owns `email`. */
  emailVerified: boolean;
  name?: string | null;
  image?: string | null;
  scope?: string | null;
}

/** Raised when a sign-in would attach to an existing user through an unverified email. */
export class UnverifiedEmailLinkError extends Error {
  constructor() {
    super("An account with this email exists, but the provider has not verified the email.");
    this.name = "UnverifiedEmailLinkError";
  }
}

/**
 * Session rows store a SHA-256 digest of the cookie token, so a database leak or read
 * replica does not hand out live sessions. The token is 256 random bits, so an unsalted
 * fast hash is sufficient.
 */
export function hashSessionToken(sessionToken: string): string {
  return createHash("sha256").update(sessionToken, "utf8").digest("hex");
}

export interface ProjectDeploymentOverviewRow {
  project: Project;
  domain: ProjectDomain | null;
  activeDeployment: Deployment | null;
  latestDeployment: Deployment | null;
}

/**
 * Resolves an active, non-expired database session and its owning user.
 */
export async function findUserSessionByToken(
  db: DatabaseClient,
  sessionToken: string
): Promise<AuthenticatedUserRecord | null> {
  const trimmed = sessionToken.trim();
  if (!trimmed) {
    return null;
  }

  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      image: users.image,
      expires: sessions.expires,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(
      and(eq(sessions.sessionToken, hashSessionToken(trimmed)), gt(sessions.expires, new Date()))
    )
    .limit(1);

  const row = rows[0];
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    email: row.email,
    name: row.name,
    image: row.image,
  };
}

/**
 * Creates a persistent session row in PostgreSQL for the given user.
 */
export async function createDatabaseSession(
  db: DatabaseClient,
  params: { userId: string; ttlMs?: number }
): Promise<{ sessionToken: string; expires: Date }> {
  const sessionToken = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + (params.ttlMs ?? DEFAULT_SESSION_TTL_MS));

  await db.insert(sessions).values({
    sessionToken: hashSessionToken(sessionToken),
    userId: params.userId,
    expires,
  });

  return { sessionToken, expires };
}

/**
 * Removes a database session row by its token.
 */
export async function deleteDatabaseSession(
  db: DatabaseClient,
  sessionToken: string
): Promise<void> {
  const trimmed = sessionToken.trim();
  if (!trimmed) {
    return;
  }
  await db.delete(sessions).where(eq(sessions.sessionToken, hashSessionToken(trimmed)));
}

/**
 * Finds or creates a user and links/updates their OAuth provider account transactionally.
 */
export async function upsertOAuthUserAccount(
  db: DatabaseClient,
  params: UpsertOAuthAccountParams
): Promise<AuthenticatedUserRecord> {
  const normalizedEmail = params.email.trim().toLowerCase();

  return db.transaction(async (tx) => {
    const existingAccounts = await tx
      .select({ userId: accounts.userId })
      .from(accounts)
      .where(
        and(
          eq(accounts.provider, params.provider),
          eq(accounts.providerAccountId, params.providerAccountId)
        )
      )
      .limit(1);

    const existingAccount = existingAccounts[0];
    if (existingAccount) {
      await tx
        .update(accounts)
        .set({
          // Provider tokens are only needed during the callback; never keep them at rest.
          accessToken: null,
          refreshToken: null,
          idToken: null,
          expiresAt: null,
          tokenType: null,
          scope: params.scope ?? undefined,
        })
        .where(
          and(
            eq(accounts.provider, params.provider),
            eq(accounts.providerAccountId, params.providerAccountId)
          )
        );

      const updatedUsers = await tx
        .update(users)
        .set({
          name: params.name ?? undefined,
          image: params.image ?? undefined,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existingAccount.userId))
        .returning({
          id: users.id,
          email: users.email,
          name: users.name,
          image: users.image,
        });

      if (updatedUsers[0]) {
        return updatedUsers[0];
      }
    }

    const existingUsers = await tx
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        image: users.image,
      })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    let userRecord = existingUsers[0];
    if (userRecord && !params.emailVerified) {
      throw new UnverifiedEmailLinkError();
    }
    if (!userRecord) {
      const inserted = await tx
        .insert(users)
        .values({
          email: normalizedEmail,
          name: params.name ?? null,
          image: params.image ?? null,
          emailVerified: params.emailVerified ? new Date() : null,
        })
        .returning({
          id: users.id,
          email: users.email,
          name: users.name,
          image: users.image,
        });

      userRecord = inserted[0];
      if (!userRecord) {
        throw new Error("Failed to create OAuth user record");
      }
    } else if (params.name || params.image) {
      const updated = await tx
        .update(users)
        .set({
          name: userRecord.name ?? params.name ?? null,
          image: userRecord.image ?? params.image ?? null,
          emailVerified: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(users.id, userRecord.id))
        .returning({
          id: users.id,
          email: users.email,
          name: users.name,
          image: users.image,
        });

      if (updated[0]) {
        userRecord = updated[0];
      }
    }

    await tx
      .insert(accounts)
      .values({
        userId: userRecord.id,
        type: "oauth",
        provider: params.provider,
        providerAccountId: params.providerAccountId,
        scope: params.scope ?? null,
      })
      .onConflictDoNothing();

    return userRecord;
  });
}

/**
 * Lists OAuth provider names connected to a user account without exposing tokens.
 */
export async function getUserConnectedAccounts(
  db: DatabaseClient,
  userId: string
): Promise<Array<{ provider: string; providerAccountId: string }>> {
  return db
    .select({
      provider: accounts.provider,
      providerAccountId: accounts.providerAccountId,
    })
    .from(accounts)
    .where(eq(accounts.userId, userId));
}

/**
 * Lists a user's non-template projects with domain configuration and deployment status.
 */
export async function listUserDeploymentsOverview(
  db: DatabaseClient,
  userId: string
): Promise<ProjectDeploymentOverviewRow[]> {
  const userProjects = await db
    .select()
    .from(projects)
    .where(and(eq(projects.userId, userId), eq(projects.isTemplate, false)))
    .orderBy(desc(projects.updatedAt));

  if (userProjects.length === 0) {
    return [];
  }

  const projectIds = userProjects.map((project) => project.id);

  const [domainRows, deploymentRows] = await Promise.all([
    db.select().from(projectDomains).where(inArray(projectDomains.projectId, projectIds)),
    db
      .select()
      .from(deployments)
      .where(inArray(deployments.projectId, projectIds))
      .orderBy(desc(deployments.createdAt)),
  ]);

  const domainByProject = new Map<string, ProjectDomain>();
  for (const domain of domainRows) {
    domainByProject.set(domain.projectId, domain);
  }

  const activeByProject = new Map<string, Deployment>();
  const latestByProject = new Map<string, Deployment>();
  for (const deployment of deploymentRows) {
    if (!latestByProject.has(deployment.projectId)) {
      latestByProject.set(deployment.projectId, deployment);
    }
    if (deployment.status === "active" && !activeByProject.has(deployment.projectId)) {
      activeByProject.set(deployment.projectId, deployment);
    }
  }

  return userProjects.map((project) => ({
    project,
    domain: domainByProject.get(project.id) ?? null,
    activeDeployment: activeByProject.get(project.id) ?? null,
    latestDeployment: latestByProject.get(project.id) ?? null,
  }));
}
