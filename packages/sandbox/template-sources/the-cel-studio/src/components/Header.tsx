import { useEffect, useState } from "react";
import { NAV, STUDIO } from "../content";
import { isStudioOpen } from "../lib/status";
import { Wordmark } from "./Wordmark";

function useHeaderTheme(): "dark" | "light" {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const probe = document
        .elementsFromPoint(window.innerWidth / 2, 20)
        .find(
          (el) => el instanceof HTMLElement && el.closest("[data-theme]") && !el.closest(".header")
        );
      const next =
        (probe?.closest("[data-theme]")?.getAttribute("data-theme") as "dark" | "light" | null) ??
        "dark";
      setTheme((prev) => (prev === next ? prev : next));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  return theme;
}

function useOpenStatus(): boolean {
  const check = () =>
    isStudioOpen(new Date(), STUDIO.timeZone, STUDIO.hours.open, STUDIO.hours.close);
  const [open, setOpen] = useState(check);
  useEffect(() => {
    const id = window.setInterval(() => setOpen(check()), 60_000);
    return () => window.clearInterval(id);
  });
  return open;
}

export function RollLink({
  label,
  href,
  active = false,
  onClick,
}: {
  label: string;
  href: string;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <a
      href={href}
      className={`roll${active ? " is-active" : ""}`}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
    >
      <span className="roll__inner" data-text={label}>
        {label}
      </span>
    </a>
  );
}

export function Header() {
  const theme = useHeaderTheme();
  const open = useOpenStatus();
  const [menu, setMenu] = useState(false);

  return (
    <header className={`header header--${theme}${menu ? " is-menu" : ""}`}>
      <a href="#top" className="header__logo" aria-label={`${STUDIO.name} home`}>
        <Wordmark />
      </a>
      <p className="header__status">
        <span className={`status-dot${open ? " is-open" : ""}`} aria-hidden="true" />
        {open ? "OPEN" : "CLOSED"} ({STUDIO.hours.label})
      </p>
      <p className="header__city">{STUDIO.city}</p>
      <nav className="header__nav" aria-label="Main">
        <button
          type="button"
          className="header__menu"
          onClick={() => setMenu(!menu)}
          aria-expanded={menu}
          aria-controls="nav-list"
        >
          {menu ? "CLOSE" : "MENU"}
        </button>
        <ul id="nav-list">
          {NAV.map((item, i) => (
            <li key={item}>
              {i === 0 && <span className="nav-dot" aria-hidden="true" />}
              <RollLink
                label={item.toUpperCase()}
                href={i === 0 ? "#top" : `#${item.toLowerCase()}`}
                active={i === 0}
                onClick={() => setMenu(false)}
              />
              {i < NAV.length - 1 && <span className="slash">/</span>}
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
