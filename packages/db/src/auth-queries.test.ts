// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDatabaseSession,
  deleteDatabaseSession,
  findUserSessionByToken,
  hashSessionToken,
  UnverifiedEmailLinkError,
  upsertOAuthUserAccount,
} from "./auth-queries";
import { createPgliteDatabase } from "./client";
import { runPgliteMigrations } from "./migrate";
import { accounts, sessions, users } from "./schema/index";

describe("auth queries", () => {
  let pglite: PGlite;
  let testDb: ReturnType<typeof createPgliteDatabase>;

  beforeAll(async () => {
    pglite = new PGlite();
    testDb = createPgliteDatabase(pglite);
    await runPgliteMigrations(testDb);
  });

  afterAll(async () => {
    await pglite.close();
  });

  it("stores only a hash of the session token and resolves the raw token", async () => {
    const [user] = await testDb
      .insert(users)
      .values({ email: "session@example.com" })
      .returning({ id: users.id });
    if (!user) throw new Error("user insert failed");

    const { sessionToken } = await createDatabaseSession(testDb, { userId: user.id });
    const rows = await testDb.select().from(sessions).where(eq(sessions.userId, user.id));

    expect(rows).toHaveLength(1);
    expect(rows[0]?.sessionToken).toBe(hashSessionToken(sessionToken));
    expect(rows[0]?.sessionToken).not.toBe(sessionToken);

    expect((await findUserSessionByToken(testDb, sessionToken))?.id).toBe(user.id);
    // The stored digest itself is not a usable session token.
    expect(await findUserSessionByToken(testDb, rows[0]?.sessionToken ?? "")).toBeNull();

    await deleteDatabaseSession(testDb, sessionToken);
    expect(await findUserSessionByToken(testDb, sessionToken)).toBeNull();
  });

  it("refuses to link an unverified email to an existing user", async () => {
    const [victim] = await testDb
      .insert(users)
      .values({ email: "victim@example.com" })
      .returning({ id: users.id });

    await expect(
      upsertOAuthUserAccount(testDb, {
        provider: "google",
        providerAccountId: "attacker-1",
        email: "Victim@Example.com",
        emailVerified: false,
      })
    ).rejects.toBeInstanceOf(UnverifiedEmailLinkError);

    const linked = await testDb
      .select()
      .from(accounts)
      .where(eq(accounts.providerAccountId, "attacker-1"));
    expect(linked).toHaveLength(0);
    expect(victim).toBeDefined();
  });

  it("links a verified email to the existing user", async () => {
    const [owner] = await testDb
      .insert(users)
      .values({ email: "owner@example.com" })
      .returning({ id: users.id });

    const user = await upsertOAuthUserAccount(testDb, {
      provider: "github",
      providerAccountId: "owner-gh",
      email: "owner@example.com",
      emailVerified: true,
      scope: "read:user",
    });

    expect(user.id).toBe(owner?.id);
    const [account] = await testDb
      .select()
      .from(accounts)
      .where(eq(accounts.providerAccountId, "owner-gh"));
    expect(account?.accessToken).toBeNull();
    expect(account?.refreshToken).toBeNull();
    expect(account?.idToken).toBeNull();
  });

  it("creates a new user for an unverified email nobody owns", async () => {
    const user = await upsertOAuthUserAccount(testDb, {
      provider: "github",
      providerAccountId: "99",
      email: "99+new@users.noreply.github.com",
      emailVerified: false,
    });

    const [row] = await testDb.select().from(users).where(eq(users.id, user.id));
    expect(row?.email).toBe("99+new@users.noreply.github.com");
    expect(row?.emailVerified).toBeNull();
  });
});
