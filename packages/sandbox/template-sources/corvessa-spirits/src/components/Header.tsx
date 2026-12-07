import { useEffect, useRef, useState } from "react";
import { BRAND, NAV } from "../content";
import { type Ambient, startAmbient } from "../lib/ambient";
import { Crest } from "./art";

export function Header({ cartCount, bump }: { cartCount: number; bump: number }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const ambient = useRef<Ambient | null>(null);

  useEffect(() => () => ambient.current?.stop(), []);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const toggleSound = () => {
    if (soundOn) {
      ambient.current?.stop();
      ambient.current = null;
    } else {
      ambient.current = startAmbient();
    }
    setSoundOn(!soundOn);
  };

  return (
    <>
      <header className="header">
        <a href="#top" className="header__crest" aria-label={`${BRAND.house} home`}>
          <Crest />
        </a>
        <p className="header__title">{BRAND.experience.join(" ")}</p>
        <div className="header__actions">
          <button
            type="button"
            className={`sound${soundOn ? " is-on" : ""}`}
            onClick={toggleSound}
            aria-pressed={soundOn}
            aria-label="Ambient sound"
          >
            <span />
            <span />
            <span />
            <span />
          </button>
          <span
            key={bump}
            className={`cart${bump ? " is-bumped" : ""}`}
            role="status"
            aria-label={`${cartCount} items in cart`}
          >
            Cart <b>{cartCount}</b>
          </span>
          <button
            type="button"
            className="menu-btn"
            onClick={() => setMenuOpen(true)}
            aria-expanded={menuOpen}
            aria-controls="site-menu"
          >
            Menu
            <span className="menu-btn__lines" aria-hidden="true" />
          </button>
        </div>
      </header>
      <nav
        id="site-menu"
        className={`overlay-menu${menuOpen ? " is-open" : ""}`}
        aria-hidden={!menuOpen}
        aria-label="Main"
      >
        <button
          type="button"
          className="overlay-menu__close"
          onClick={() => setMenuOpen(false)}
          tabIndex={menuOpen ? 0 : -1}
        >
          Close ✕
        </button>
        <ol>
          {NAV.map((item, i) => (
            <li key={item.href} style={{ transitionDelay: menuOpen ? `${120 + i * 70}ms` : "0ms" }}>
              <a href={item.href} onClick={() => setMenuOpen(false)} tabIndex={menuOpen ? 0 : -1}>
                <small>{String(i + 1).padStart(2, "0")}</small>
                {item.label}
              </a>
            </li>
          ))}
        </ol>
        <p className="overlay-menu__foot">{BRAND.founded}</p>
      </nav>
    </>
  );
}
