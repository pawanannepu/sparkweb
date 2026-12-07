import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getAvailableAuthProviders } from "@/lib/oauth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getCurrentUser(req);
  const providers = getAvailableAuthProviders();

  return NextResponse.json({
    user,
    providers,
  });
}
