import { useState } from "react";
import { CursorLabel } from "./components/Cursor";
import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import {
  Clients,
  Hero,
  Highlights,
  LetsTalk,
  News,
  ProjectStack,
  ReelModal,
  Showreel,
  Studio,
} from "./components/Sections";

export default function App() {
  const [reelOpen, setReelOpen] = useState(false);
  const play = () => setReelOpen(true);
  return (
    <>
      <Header />
      <main>
        <Hero onPlay={play} />
        <Highlights />
        <ProjectStack />
        <Studio />
        <Clients />
        <Showreel onPlay={play} />
        <News />
        <LetsTalk />
      </main>
      <Footer />
      <ReelModal open={reelOpen} onClose={() => setReelOpen(false)} />
      <CursorLabel />
    </>
  );
}
