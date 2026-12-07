import { useCallback, useState } from "react";
import { DrawGate } from "./components/DrawGate";
import { Dock, JoinSheet, MenuSheet, Ruler, XpPill } from "./components/Hud";
import { BelievedScene, GardenScene, PromiseScene } from "./components/Scenes";
import { useJourney } from "./hooks/useJourney";

type Stage = "gate" | "flash" | "journey";

export default function App() {
  const [stage, setStage] = useState<Stage>("gate");
  const [xp, setXp] = useState(0);
  const [connected, setConnected] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [flashKey, setFlashKey] = useState(0);
  const { progress, seek } = useJourney(stage === "journey" && !joinOpen && !menuOpen);

  const reward = useCallback((amount: number) => setXp((value) => value + amount), []);
  const enter = useCallback(() => {
    setStage("flash");
    window.setTimeout(() => setStage("journey"), 700);
  }, []);
  const connect = useCallback(() => {
    setConnected(true);
    setFlashKey((k) => k + 1);
    reward(100);
  }, [reward]);

  const atHold = progress > 0.88 && !connected;

  return (
    <main className={`app app--${stage}`}>
      {stage !== "journey" && <DrawGate onComplete={enter} onReward={reward} />}

      {stage !== "gate" && (
        <div className="stage" aria-live="off">
          <BelievedScene progress={progress} />
          <PromiseScene progress={progress} />
          <GardenScene progress={progress} connected={connected} onConnected={connect} />
        </div>
      )}

      {stage === "flash" && <div className="flash flash--white" />}
      {flashKey > 0 && <div key={flashKey} className="flash flash--white" />}

      <header className="hud-top">
        <button
          type="button"
          className="glass-btn glass-btn--sm"
          onClick={() => {
            setConnected(false);
            seek(0);
          }}
          aria-label="Back to the beginning"
          disabled={stage !== "journey"}
        >
          <span className={`chevron${progress > 0.02 ? " is-up" : ""}`} aria-hidden="true" />
        </button>
        {stage === "journey" ? <Ruler progress={progress} onSeek={seek} /> : <span />}
        <XpPill xp={xp} />
      </header>

      {stage === "journey" && !connected && (
        <div className={`scroll-cue${atHold ? " is-hold" : ""}`} aria-hidden="true">
          {atHold ? (
            <>
              <span className="scroll-cue__ring" />
              HOLD
            </>
          ) : (
            <>
              <span className="scroll-cue__mouse" />
              SCROLL
            </>
          )}
        </div>
      )}

      {stage === "journey" && (
        <Dock
          showToast={progress > 0.04 || connected}
          onJoin={() => setJoinOpen(true)}
          onMenu={() => setMenuOpen(true)}
          onOrb={() => seek(1)}
        />
      )}
      <JoinSheet open={joinOpen} onClose={() => setJoinOpen(false)} onJoined={() => reward(50)} />
      <MenuSheet
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onJoin={() => setJoinOpen(true)}
      />
    </main>
  );
}
