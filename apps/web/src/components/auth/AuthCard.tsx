"use client";

import { AlertCircle, ArrowLeft, Github, Loader2, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CornerMarks, IslandScene, Logo } from "@/components/brand";
import { Button, buttonVariants } from "@/components/ui/button";
import type { AvailableAuthProviders } from "@/lib/oauth";

export interface AuthCardProps {
  mode: "signin" | "signup";
  nextPath: string;
  providers: AvailableAuthProviders;
  errorCode?: string | null;
  errorProvider?: string | null;
}

const ERROR_MESSAGES: Record<string, string> = {
  oauth_denied: "Authorization was cancelled. Choose an OAuth provider to continue.",
  access_denied: "Authorization was cancelled. Choose an OAuth provider to continue.",
  provider_not_configured:
    "OAuth credentials for this provider are not configured in the environment yet.",
  unsupported_provider: "The requested OAuth provider is not supported.",
  missing_state: "Your sign-in session expired before returning. Please try again.",
  malformed_state: "Invalid OAuth state parameter. Please try again.",
  invalid_signature: "OAuth state signature could not be verified. Please try again.",
  expired_state: "The sign-in request timed out. Please start again.",
  provider_mismatch: "OAuth callback provider mismatch. Please try again.",
  state_mismatch: "OAuth CSRF check failed. Please start sign-in again.",
  missing_code: "The OAuth provider did not return an authorization code.",
  email_not_verified:
    "An account with this email already exists. Verify the email with your provider, or sign in with the method you used before.",
  oauth_callback_failed:
    "Could not complete OAuth sign-in with the provider. Verify your credentials and callback URL.",
};

function GoogleIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"
      />
    </svg>
  );
}

export function AuthCard({ mode, nextPath, providers, errorCode, errorProvider }: AuthCardProps) {
  const router = useRouter();
  const [isStartingDemo, setIsStartingDemo] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const isSignUp = mode === "signup";
  const resolvedError =
    localError ||
    (errorCode
      ? errorCode === "provider_not_configured" && errorProvider
        ? `OAuth credentials for ${errorProvider} (${errorProvider.toUpperCase()}_CLIENT_ID / SECRET) are not configured yet.`
        : (ERROR_MESSAGES[errorCode] ?? "Authentication failed. Please try again.")
      : null);

  const handleDemoSignIn = async () => {
    if (isStartingDemo) return;
    setIsStartingDemo(true);
    setLocalError(null);
    try {
      const res = await fetch("/api/auth/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ next: nextPath }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        redirectUrl?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Could not start local demo session");
      }
      router.push(data.redirectUrl || nextPath);
      router.refresh();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Could not sign in");
    } finally {
      setIsStartingDemo(false);
    }
  };

  const encodedNext = encodeURIComponent(nextPath);

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <div className="paper-grain relative flex min-h-screen w-full flex-col lg:w-[52%]">
        <CornerMarks className="hidden sm:block" />
        <header className="flex h-16 w-full items-center justify-between px-6 sm:px-10">
          <Logo />
          <Link
            href="/"
            className={buttonVariants({
              variant: "ghost",
              size: "sm",
              className: "gap-1.5 text-xs",
            })}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Home</span>
          </Link>
        </header>

        <main className="flex flex-1 flex-col justify-center px-6 py-10 sm:px-10 lg:px-16">
          <div className="mx-auto w-full max-w-[440px]">
            <p
              aria-hidden="true"
              className="animate-rise font-poster text-7xl uppercase sm:text-8xl"
            >
              {isSignUp ? (
                <>
                  Come
                  <br />
                  aboard
                </>
              ) : (
                <>
                  Welcome
                  <br />
                  back
                </>
              )}
            </p>

            <div className="mt-8 space-y-3">
              <p className="eyebrow flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 text-ember-500" aria-hidden="true" />
                <span>OAuth Authentication</span>
              </p>
              <h1 className="font-serif text-3xl leading-tight text-foreground">
                {isSignUp ? "Create your sparkweb account" : "Sign in to sparkweb"}
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {isSignUp
                  ? "Connect GitHub or Google to save projects, encrypt personal AI keys, and publish live apps."
                  : "Continue with your OAuth provider to open your projects, sandboxes, and deployments."}
              </p>
            </div>

            {resolvedError && (
              <div
                role="alert"
                className="mt-6 flex items-start gap-2 rounded-[3px] border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-xs text-destructive"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{resolvedError}</span>
              </div>
            )}

            <div className="mt-8 space-y-3">
              {providers.github ? (
                <a
                  href={`/api/auth/oauth/github?next=${encodedNext}`}
                  className={buttonVariants({
                    variant: "default",
                    className: "h-12 w-full gap-2.5 text-sm font-medium",
                  })}
                >
                  <Github className="h-4 w-4" aria-hidden="true" />
                  <span>{isSignUp ? "Sign up with GitHub" : "Continue with GitHub"}</span>
                </a>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  disabled
                  className="h-12 w-full justify-between px-4 text-sm opacity-70"
                >
                  <span className="inline-flex items-center gap-2">
                    <Github className="h-4 w-4" aria-hidden="true" />
                    <span>{isSignUp ? "Sign up with GitHub" : "Continue with GitHub"}</span>
                  </span>
                  <span className="font-mono text-2xs text-muted-foreground">Needs env</span>
                </Button>
              )}

              {providers.google ? (
                <a
                  href={`/api/auth/oauth/google?next=${encodedNext}`}
                  className={buttonVariants({
                    variant: "outline",
                    className: "h-12 w-full gap-2.5 bg-card text-sm font-medium",
                  })}
                >
                  <GoogleIcon />
                  <span>{isSignUp ? "Sign up with Google" : "Continue with Google"}</span>
                </a>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  disabled
                  className="h-12 w-full justify-between px-4 text-sm opacity-70"
                >
                  <span className="inline-flex items-center gap-2">
                    <GoogleIcon />
                    <span>{isSignUp ? "Sign up with Google" : "Continue with Google"}</span>
                  </span>
                  <span className="font-mono text-2xs text-muted-foreground">Needs env</span>
                </Button>
              )}
            </div>

            {providers.demo && (
              <>
                <div className="my-6 flex items-center gap-3" aria-hidden="true">
                  <span className="h-px flex-1 bg-border" />
                  <span className="eyebrow">Local Development</span>
                  <span className="h-px flex-1 bg-border" />
                </div>

                <Button
                  type="button"
                  variant="ember"
                  disabled={isStartingDemo}
                  onClick={() => {
                    void handleDemoSignIn();
                  }}
                  className="h-12 w-full gap-2 text-sm"
                >
                  {isStartingDemo ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Starting session...</span>
                    </>
                  ) : (
                    <span>Continue with Local Demo Account</span>
                  )}
                </Button>
              </>
            )}

            {!providers.github && !providers.google && (
              <p className="mt-5 rounded-[3px] border border-border bg-card/70 p-3 text-xs leading-relaxed text-muted-foreground">
                To enable live OAuth, set{" "}
                <code className="font-mono text-foreground">GITHUB_CLIENT_ID</code> /{" "}
                <code className="font-mono text-foreground">GOOGLE_CLIENT_ID</code> and their
                secrets.{" "}
                <Link
                  href="/docs#oauth-setup"
                  className="font-medium text-foreground underline underline-offset-4"
                >
                  View setup guide
                </Link>
              </p>
            )}

            {isSignUp && (
              <ul className="mt-8 space-y-2 border-t border-border pt-6 text-sm text-muted-foreground">
                {[
                  "Unlimited WebContainer sandboxes with client-side PGlite PostgreSQL",
                  "Bring your own OpenRouter, Anthropic, OpenAI, or Gemini key",
                  "Instant template remixing and isolated live deployments",
                ].map((item, index) => (
                  <li key={item} className="grid grid-cols-[2rem_1fr] items-baseline">
                    <span className="font-mono text-2xs tracking-label text-ember-600 dark:text-ember-400">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            )}

            <p className="mt-8 text-sm text-muted-foreground">
              {isSignUp ? (
                <>
                  Already have an account?{" "}
                  <Link
                    href={`/signin?next=${encodedNext}`}
                    className="font-medium text-foreground underline decoration-ember-500/60 underline-offset-4"
                  >
                    Sign in
                  </Link>
                </>
              ) : (
                <>
                  New to sparkweb?{" "}
                  <Link
                    href={`/signup?next=${encodedNext}`}
                    className="font-medium text-foreground underline decoration-ember-500/60 underline-offset-4"
                  >
                    Create an account
                  </Link>
                </>
              )}
            </p>
          </div>
        </main>

        <footer className="px-6 pb-6 font-mono text-2xs uppercase tracking-label text-muted-foreground sm:px-10">
          sparkweb — Self-hosted OAuth sessions stored in PostgreSQL
        </footer>
      </div>

      <aside
        aria-hidden="true"
        className="relative hidden flex-1 overflow-hidden bg-background lg:block"
      >
        <IslandScene className="absolute inset-0" anchor="right" />
        <p className="absolute right-10 top-10 text-right font-serif text-2xl leading-snug text-[#ece4d3]/90">
          Between what was described
          <br />
          and what ships, a still harbour.
        </p>
      </aside>
    </div>
  );
}
