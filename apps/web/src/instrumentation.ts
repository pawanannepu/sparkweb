/**
 * Runs once when a Next.js server starts. Node-only work (env validation, database
 * migrations) lives in a separate module so the edge runtime never loads it.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { runServerStartup } = await import("./lib/server-startup");
  await runServerStartup();
}
