import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth/AuthCard";
import { getCurrentUser, sanitizeNextRedirectPath } from "@/lib/auth";
import { getAvailableAuthProviders } from "@/lib/oauth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign In | sparkweb",
  description: "Sign in to sparkweb with GitHub or Google OAuth to open your builder studio.",
};

interface SignInPageProps {
  searchParams: Promise<{
    next?: string;
    prompt?: string;
    error?: string;
    provider?: string;
  }>;
}

export default async function SignInPage({ searchParams }: SignInPageProps) {
  const params = await searchParams;
  const baseNext = sanitizeNextRedirectPath(params.next, "/dashboard");
  const nextPath =
    params.prompt && !baseNext.includes("prompt=")
      ? `/studio?prompt=${encodeURIComponent(params.prompt)}`
      : baseNext;

  const user = await getCurrentUser();
  if (user) {
    redirect(nextPath);
  }

  const providers = getAvailableAuthProviders();

  return (
    <AuthCard
      mode="signin"
      nextPath={nextPath}
      providers={providers}
      errorCode={params.error ?? null}
      errorProvider={params.provider ?? null}
    />
  );
}
