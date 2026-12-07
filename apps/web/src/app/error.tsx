"use client";

import { RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { LostAtSea } from "@/components/brand";
import { Button } from "@/components/ui/button";

export default function ErrorPage({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <LostAtSea
      code="500"
      posterTop="Rough"
      posterBottom="waters"
      coordinates={error.digest ? `Log reference · ${error.digest}` : "Something went wrong"}
      title="We hit a squall on the way here."
      description="An unexpected error interrupted this page. Your projects and snapshots are safe — try the passage again, or head back to port."
      actions={
        <>
          <Button size="xl" onClick={() => retry()} className="gap-3">
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Try Again</span>
          </Button>
          <Link href="/" className="ink-link font-mono text-2xs uppercase tracking-label">
            Return to Harbour
          </Link>
        </>
      }
    />
  );
}
