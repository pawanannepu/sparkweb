import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const POSTCARD_WASHES = ["bg-tide-700", "bg-ember-500", "bg-[#1c2a2e]", "bg-[#b89d68]"] as const;

function Ticks({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-end gap-[3px]", className)}>
      {Array.from({ length: 17 }, (_, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: static decorative ticks
          key={i}
          className={cn("w-px bg-current", i === 8 ? "h-3" : i % 4 === 0 ? "h-2" : "h-1.5")}
        />
      ))}
    </span>
  );
}

function OrbitCover() {
  return (
    <div
      className="relative h-full w-full overflow-hidden"
      style={{
        background:
          "radial-gradient(ellipse at 50% 60%, #f7fffb 0%, #bfe8dc 45%, #5aa592 100%), repeating-radial-gradient(circle at 30% 40%, rgba(255,255,255,0.18) 0 2px, transparent 2px 14px)",
      }}
    >
      <div
        className="absolute inset-0 opacity-60 mix-blend-soft-light"
        style={{
          background:
            "repeating-radial-gradient(ellipse at 70% 30%, rgba(255,255,255,0.6) 0 1px, transparent 1px 11px)",
        }}
      />
      <Ticks className="absolute left-1/2 top-3 -translate-x-1/2 text-[#1e1c1c]/70" />
      <span className="absolute right-3 top-2.5 rounded-full bg-white/70 px-2 py-0.5 text-[9px] font-semibold text-[#1e1c1c]">
        ✦ 100 XP
      </span>
      <span
        className="absolute left-1/2 top-[46%] -translate-x-1/2 -translate-y-1/2 text-5xl font-black tracking-[-0.06em] text-transparent"
        style={{
          backgroundImage: "linear-gradient(180deg,#5b5b5b,#0f0f0f 45%,#2b2b2b 60%,#0a0a0a)",
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          filter: "drop-shadow(0 0 16px rgba(255,252,220,0.9))",
        }}
      >
        orbit
      </span>
      <span className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-white/50 p-0.5">
        <span className="h-4 w-4 rounded-full bg-[radial-gradient(circle_at_35%_30%,#c8f5d8,#3fa877_45%,#1c4839)]" />
        <span className="rounded-full bg-[#1e1c1c] px-6 py-1 text-[8px] font-semibold text-white">
          Join Beta
        </span>
      </span>
    </div>
  );
}

function CorvessaCover() {
  return (
    <div
      className="relative h-full w-full overflow-hidden bg-[#1f1d1d]"
      style={{
        backgroundImage:
          "repeating-linear-gradient(176deg, rgba(255,255,255,0.035) 0 2px, transparent 2px 9px), repeating-linear-gradient(183deg, rgba(0,0,0,0.25) 0 3px, transparent 3px 17px)",
      }}
    >
      <span className="absolute -bottom-6 left-1/2 h-16 w-16 -translate-x-1/2 rounded-full bg-[#efe4d2] shadow-[inset_-18px_-6px_0_#1f1d1d]" />
      <span className="absolute inset-0 grid place-content-center text-center font-serif uppercase leading-[0.85] text-[#efe4d2]">
        <span className="text-[10px] tracking-[0.2em]">The</span>
        <span className="text-3xl font-bold tracking-tight">Mezzanotte</span>
        <span className="text-3xl font-bold tracking-tight">
          Experienc<span className="inline-block translate-y-1.5 -rotate-6 text-lg italic">e</span>
        </span>
      </span>
      <span className="absolute right-3 top-2.5 rounded-sm bg-[#c82924] px-1.5 py-0.5 font-mono text-[8px] font-bold tracking-widest text-[#efe4d2]">
        18+
      </span>
    </div>
  );
}

function CelCover() {
  return (
    <div
      className="relative h-full w-full overflow-hidden"
      style={{
        background:
          "repeating-conic-gradient(from 0deg at 50% 42%, rgba(60,4,0,0.28) 0deg 1.2deg, transparent 1.2deg 7deg), linear-gradient(#ff4a2b,#a8180a)",
      }}
    >
      <span className="absolute left-3 right-3 top-2 flex justify-between text-[7px] font-medium text-white">
        <span className="font-black">THE-CEL</span>
        <span>
          <span className="text-white">● HOME</span> / WORK / STUDIO / CONTACT
        </span>
      </span>
      <span className="absolute bottom-[34%] left-1/2 h-8 w-5 -translate-x-1/2 rounded-t-full bg-[#1a0200]" />
      <span className="absolute bottom-2 left-3 right-3 text-center text-[2.6rem] font-black leading-[0.74] tracking-[-0.05em] text-[#e8e9ee] [clip-path:polygon(0_0,100%_0,100%_47%,0_47%,0_53%,100%_53%,100%_100%,0_100%)]">
        THE-CEL
      </span>
    </div>
  );
}

const COVERS: Partial<Record<string, () => ReactNode>> = {
  "orbit-experience": OrbitCover,
  "corvessa-spirits": CorvessaCover,
  "the-cel-studio": CelCover,
};

export function hasTemplateCover(slug: string): boolean {
  return slug in COVERS;
}

/** Card artwork for a template: a miniature of its hero, or a plain postcard wash. */
export function TemplateCover({
  slug,
  name,
  index,
}: {
  slug: string;
  name: string;
  index: number;
}) {
  const Cover = COVERS[slug];
  return (
    <div aria-hidden="true" className="relative aspect-[16/7] overflow-hidden">
      {Cover ? (
        <div className="h-full w-full transition-transform duration-700 ease-out group-hover:scale-[1.04]">
          <Cover />
        </div>
      ) : (
        <div
          className={cn(
            "flex h-full items-end px-5 pb-4",
            POSTCARD_WASHES[index % POSTCARD_WASHES.length]
          )}
        >
          <span className="truncate font-poster text-3xl uppercase leading-none text-white/90">
            {name.split(" ")[0]}
          </span>
        </div>
      )}
      <span
        className={cn(
          "absolute bottom-2 right-3 font-mono text-2xs tracking-label",
          Cover ? "rounded-sm bg-black/35 px-1 text-white/90" : "text-white/70"
        )}
      >
        No. {String(index + 1).padStart(2, "0")}
      </span>
    </div>
  );
}
