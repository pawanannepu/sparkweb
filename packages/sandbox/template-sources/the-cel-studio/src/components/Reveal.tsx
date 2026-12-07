import { createElement, useRef } from "react";
import { useInView } from "../hooks/useSectionProgress";

/** A heading whose line slides up from behind a mask when it enters view. */
export function Reveal({
  as = "h2",
  text,
  className = "",
  id,
}: {
  as?: "h1" | "h2" | "h3" | "p";
  text: string;
  className?: string;
  id?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, 0.2);
  return createElement(
    as,
    { className: `reveal ${className}${seen ? " is-in" : ""}`, id },
    <span ref={ref} className="reveal__mask">
      <span className="reveal__line">{text}</span>
    </span>
  );
}

export function Label({ children }: { children: string }) {
  return <p className="label">/ {children}</p>;
}
