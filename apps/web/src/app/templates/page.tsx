import { db, listPublishedTemplates } from "@spark/db";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { after } from "next/server";
import { TemplateGallery } from "@/components/templates/TemplateGallery";
import { getCurrentUser } from "@/lib/auth";
import { warmTemplatePreviews } from "@/lib/templates/preview-builder";
import { ensureCuratedTemplatesSeeded } from "@/lib/templates/seed";
import { serializeTemplateSummary } from "@/lib/templates/serializers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Template Library | sparkweb",
  description:
    "Browse curated full stack starter templates, run live interactive previews, and remix any starter into your sparkweb studio.",
};

export default async function TemplatesPage() {
  await ensureCuratedTemplatesSeeded(db);

  const [user, reqHeaders] = await Promise.all([getCurrentUser(), headers()]);
  const originCtx = {
    requestHost: reqHeaders.get("host"),
    forwardedHost: reqHeaders.get("x-forwarded-host"),
    forwardedProto: reqHeaders.get("x-forwarded-proto"),
  };

  const result = await listPublishedTemplates(db, { limit: 24, offset: 0 });
  const initialTemplates = result.items.map((item) => serializeTemplateSummary(item, originCtx));

  // Previews never built (new templates, or sources that changed) are compiled and saved after
  // the response, so visitors get the saved static bundle instead of booting a WebContainer.
  const unbuilt = initialTemplates
    .filter((tpl) => tpl.previewStatus === "pending")
    .map((tpl) => tpl.slug);
  if (unbuilt.length > 0) {
    after(() => warmTemplatePreviews(unbuilt));
  }

  return <TemplateGallery initialTemplates={initialTemplates} user={user} />;
}
