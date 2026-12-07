import { type CSSProperties, type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import { FLAVORS, type Flavor, PRODUCTS, type Product } from "../content";
import { Bottle, Burst } from "./art";

export function Flavors() {
  const [activeId, setActiveId] = useState<Flavor["id"]>(FLAVORS[0]?.id ?? "");
  const active = FLAVORS.find((f) => f.id === activeId) ?? FLAVORS[0];
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  if (!active) return null;

  const onKey = (event: KeyboardEvent, index: number) => {
    const dir =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? -1
          : 0;
    if (!dir) return;
    event.preventDefault();
    const next = (index + dir + FLAVORS.length) % FLAVORS.length;
    const flavor = FLAVORS[next];
    if (flavor) {
      setActiveId(flavor.id);
      tabs.current[next]?.focus();
    }
  };

  return (
    <section
      id="flavours"
      className="flavors"
      style={{ "--glow": active.glow, "--liquid": active.liquid } as CSSProperties}
      aria-labelledby="flavors-title"
    >
      <header className="section-head">
        <p className="eyebrow">Chapter II</p>
        <h2 id="flavors-title">Choose your sin</h2>
      </header>
      <div className="flavors__grid">
        <div
          className="flavors__tabs"
          role="tablist"
          aria-label="Flavours"
          aria-orientation="vertical"
        >
          {FLAVORS.map((flavor, i) => (
            <button
              key={flavor.id}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${flavor.id}`}
              aria-selected={flavor.id === active.id}
              aria-controls="flavor-panel"
              tabIndex={flavor.id === active.id ? 0 : -1}
              className="flavor-tab"
              onClick={() => setActiveId(flavor.id)}
              onKeyDown={(event) => onKey(event, i)}
            >
              <span className="flavor-tab__num">{String(i + 1).padStart(2, "0")}</span>
              <span className="flavor-tab__name">{flavor.name}</span>
              <span className="flavor-tab__short">{flavor.short}</span>
            </button>
          ))}
        </div>
        <div className="flavors__stage">
          <div className="flavors__halo" />
          <Bottle
            key={active.id}
            className="flavors__bottle"
            liquid={active.liquid}
            sub={active.name.split(" ").slice(-1)[0]}
          />
        </div>
        <div
          id="flavor-panel"
          className="flavors__notes"
          role="tabpanel"
          aria-labelledby={`tab-${active.id}`}
          key={active.id}
        >
          <p className="eyebrow">Tasting notes · {active.abv} ABV</p>
          <ul>
            {active.notes.map((note) => (
              <li key={note} className="flavors__note">
                {note}
              </li>
            ))}
          </ul>
          <p className="flavors__serve">{active.serve}</p>
        </div>
      </div>
    </section>
  );
}

function ProductCard({ product, onAdd }: { product: Product; onAdd: (product: Product) => void }) {
  const flavor = FLAVORS.find((f) => f.id === product.flavor);
  const card = useRef<HTMLElement>(null);
  const [added, setAdded] = useState(false);

  const onMove = (event: PointerEvent) => {
    const el = card.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    el.style.setProperty("--rx", `${-y * 10}deg`);
    el.style.setProperty("--ry", `${x * 12}deg`);
    el.style.setProperty("--gx", `${(x + 0.5) * 100}%`);
    el.style.setProperty("--gy", `${(y + 0.5) * 100}%`);
  };
  const onLeave = () => {
    card.current?.style.setProperty("--rx", "0deg");
    card.current?.style.setProperty("--ry", "0deg");
  };

  return (
    <article
      ref={card}
      className="product"
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      style={{ "--liquid": flavor?.liquid } as CSSProperties}
    >
      <div className="product__art">
        <Bottle
          liquid={flavor?.liquid}
          sub={product.name.split(" ").slice(-1)[0]}
          className="product__bottle"
        />
        {product.badge && <Burst label={product.badge} className="product__badge" />}
        <span className="product__glare" aria-hidden="true" />
      </div>
      <h3>{product.name}</h3>
      <p className="product__meta">
        {product.volume} · {flavor?.abv} ABV
      </p>
      <div className="product__row">
        <span className="product__price">€{product.price}</span>
        <button
          type="button"
          className={`ink-btn ink-btn--small${added ? " is-done" : ""}`}
          onClick={() => {
            onAdd(product);
            setAdded(true);
            window.setTimeout(() => setAdded(false), 1400);
          }}
        >
          <span>{added ? "Added ✓" : "Add to cart"}</span>
        </button>
      </div>
    </article>
  );
}

export function Collection({ onAdd }: { onAdd: (product: Product) => void }) {
  return (
    <section id="collection" className="collection" aria-labelledby="collection-title">
      <header className="section-head">
        <p className="eyebrow">Chapter IV</p>
        <h2 id="collection-title">The Mezzanotte Collection</h2>
      </header>
      <div className="collection__grid">
        {PRODUCTS.map((product) => (
          <ProductCard key={product.id} product={product} onAdd={onAdd} />
        ))}
      </div>
    </section>
  );
}
