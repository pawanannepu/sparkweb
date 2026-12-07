import { useCallback, useState } from "react";
import { ComicDefs } from "./components/art";
import { Cursor } from "./components/Cursor";
import { Accomplice, Footer, Vortex } from "./components/Finale";
import { Header } from "./components/Header";
import { Intro } from "./components/Intro";
import { Pour } from "./components/Pour";
import { Collection, Flavors } from "./components/Shop";
import { MidnightClock, Opening, StoryPanels } from "./components/Story";
import type { Product } from "./content";

export default function App() {
  const [entered, setEntered] = useState(false);
  const [cart, setCart] = useState<Product[]>([]);
  const enter = useCallback(() => setEntered(true), []);

  return (
    <div className={`site${entered ? " is-entered" : ""}`}>
      <ComicDefs />
      <Cursor />
      {!entered && <Intro onEnter={enter} />}
      <Header cartCount={cart.length} bump={cart.length} />
      <main>
        <Opening ready={entered} />
        <StoryPanels />
        <MidnightClock />
        <Flavors />
        <Pour />
        <Collection onAdd={(product) => setCart((items) => [...items, product])} />
        <Accomplice />
        <Vortex />
      </main>
      <Footer />
      <div className="grain" aria-hidden="true" />
    </div>
  );
}
