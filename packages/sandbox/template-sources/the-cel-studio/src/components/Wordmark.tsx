import { type CSSProperties, useLayoutEffect, useRef } from "react";
import { STUDIO } from "../content";

const MARK = STUDIO.name.replace(/\s+/g, "-");

/**
 * The studio wordmark: ultra-wide black caps sliced by a horizontal line,
 * sized to exactly fill its container's width.
 */
export function Wordmark({
  className = "",
  registered = false,
  style,
}: {
  className?: string;
  registered?: boolean;
  style?: CSSProperties;
}) {
  const box = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = box.current;
    const span = text.current;
    if (!el || !span) return;
    const fit = () => {
      span.style.fontSize = "100px";
      const ratio = el.clientWidth / span.scrollWidth;
      span.style.fontSize = `${Math.floor(100 * ratio * 100) / 100}px`;
    };
    fit();
    void document.fonts?.ready.then(fit);
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={box} className={`wordmark ${className}`} style={style}>
      <span ref={text} className="wordmark__text" role="img" aria-label={STUDIO.name}>
        <span className="wordmark__half wordmark__half--top" aria-hidden="true">
          {MARK}
        </span>
        <span className="wordmark__half wordmark__half--bottom" aria-hidden="true">
          {MARK}
        </span>
        {registered && (
          <span className="wordmark__r" aria-hidden="true">
            ®
          </span>
        )}
      </span>
    </div>
  );
}
