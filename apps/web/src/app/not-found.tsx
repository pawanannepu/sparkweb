import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { LostAtSea } from "@/components/brand";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Lost at sea — sparkweb",
  description: "This page drifted off the chart.",
};

export default function NotFound() {
  return (
    <LostAtSea
      code="404"
      posterTop="Lost"
      posterBottom="at sea"
      title="This page drifted off the chart."
      description="The address you followed doesn't match any harbour we know. It may have moved, been unpublished, or never existed."
      actions={
        <>
          <Link href="/" className={buttonVariants({ size: "xl", className: "gap-3" })}>
            <span>Return to Harbour</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link href="/templates" className="ink-link font-mono text-2xs uppercase tracking-label">
            Browse Templates
          </Link>
        </>
      }
    />
  );
}
