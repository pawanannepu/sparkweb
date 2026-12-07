import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth/AuthCard";
import { getCurrentUser, sanitizeNextRedirectPath } from "@/lib/auth";
import { getAvailableAuthProviders } from "@/lib/oauth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign Up | sparkweb",
  description:
    "Create your sparkweb account using GitHub or Google OAuth to build and publish full-stack web apps.",
};

interface SignUpPageProps {
  searchParams: Promise<{
    next?: string;
    prompt?: string;
    error?: string;
    provider?: string;
  }>;
}

export default async function SignUpPage({ searchParams }: SignUpPageProps) {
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
      mode="signup"
      nextPath={nextPath}
      providers={providers}
      errorCode={params.error ?? null}
      errorProvider={params.provider ?? null}
    />
  );
}
