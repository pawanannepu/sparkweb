import { db, getUserConnectedAccounts } from "@spark/db";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountSettingsClient } from "@/components/settings/AccountSettingsClient";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Account & API Keys | sparkweb",
  description: "Manage your sparkweb OAuth profile, connected accounts, and AI provider API keys.",
};

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/signin?next=/settings");
  }

  const connected = await getUserConnectedAccounts(db, user.id);
  const connectedProviders = Array.from(new Set(connected.map((item) => item.provider)));

  return <AccountSettingsClient user={user} connectedProviders={connectedProviders} />;
}
