import { isAiProvider } from "@spark/shared";
import { type NextRequest, NextResponse } from "next/server";
import { fetchAllProviderModels } from "@/lib/ai-models-fetcher";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const refreshParam = req.nextUrl.searchParams.get("refresh");
  const forceRefresh = refreshParam === "1" || refreshParam === "true";

  const providerParam = req.nextUrl.searchParams.get("provider")?.trim().toLowerCase();
  const provider = providerParam && isAiProvider(providerParam) ? providerParam : undefined;

  const user = await getCurrentUser(req);
  const result = await fetchAllProviderModels({
    userId: user?.id ?? null,
    forceRefresh,
    provider,
  });

  return NextResponse.json(result);
}
