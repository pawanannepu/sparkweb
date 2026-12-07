import { CornerMarks, LogoMark } from "@/components/brand";

export default function SandboxPage() {
  return (
    <div className="paper-grain relative flex min-h-screen flex-col items-center justify-center p-6">
      <CornerMarks />
      <div className="w-full max-w-md space-y-5 rounded-[6px] border border-border bg-card p-8 text-center">
        <LogoMark className="mx-auto h-10 w-10" />
        <p className="eyebrow">Sandbox runner</p>
        <h2 className="font-serif text-3xl leading-tight">Isolated Sandbox Preview Runner</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          This runner executes inside dedicated cross origin headers supporting WebContainers and
          SharedArrayBuffer.
        </p>
        <div className="rounded-[3px] border border-border bg-background/70 p-2 font-mono text-2xs text-muted-foreground">
          Cross-Origin-Embedder-Policy: credentialless
        </div>
      </div>
    </div>
  );
}
