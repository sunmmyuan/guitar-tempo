import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createPlayer, setOutput, type Player } from "./audio/engine";
import { useEar } from "./audio/useEar";
import { Shell, type TabId } from "./components/Shell";
import { FretboardPage } from "./pages/FretboardPage";
import { MetronomePage } from "./pages/MetronomePage";
import { TunerPage } from "./pages/TunerPage";
import { fitCells, resizeAccents } from "./model/rhythm";
import { fitScoreCells } from "./model/score";
import { downloadScore } from "./score/export";
import { loadState, saveState, type SavedState } from "./storage";

const ScorePage = lazy(() => import("./pages/ScorePage").then((module) => ({ default: module.ScorePage })));

export function App() {
  const [state, setState] = useState<SavedState>(() => loadState());
  const [tab, setTab] = useState<TabId>("metro");
  const [saveOpen, setSaveOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const player = useRef<Player | null>(null);
  if (!player.current) player.current = createPlayer();
  const ear = useEar(tab === "fret" || tab === "tune");

  useEffect(() => {
    saveState(state);
  }, [state]);

  useEffect(() => {
    setOutput(state.metro.volume, state.metro.muted);
  }, [state.metro.volume, state.metro.muted]);

  useEffect(() => {
    player.current?.stop();
    setSaveOpen(false);
  }, [tab]);

  async function saveScore(kind: "png" | "pdf") {
    setSaveOpen(false);
    setSaving(true);
    try {
      await downloadScore(state.score.lines, state.score.numerator, state.score.denominator, kind);
    } finally {
      setSaving(false);
    }
  }

  function setMeter(numerator: number, denominator: number) {
    setState((current) => ({
      ...current,
      metro: {
        ...current.metro,
        numerator,
        denominator,
        accents: resizeAccents(current.metro.accents, numerator),
        cells: fitCells(current.metro.cells, numerator, denominator),
      },
      score: {
        ...current.score,
        numerator,
        denominator,
        lines: current.score.lines.map((line) => ({
          measures: line.measures.map((measure) => ({ cells: fitScoreCells(measure.cells, numerator, denominator) })),
        })),
      },
    }));
  }

  function setBpm(bpm: number) {
    setState((current) => ({ ...current, metro: { ...current.metro, bpm } }));
  }

  return (
    <Shell
      tab={tab}
      onTab={setTab}
      status={ear.status}
      live={ear.live}
      save={tab === "score" ? {
        open: saveOpen,
        busy: saving,
        onToggle: () => setSaveOpen((value) => !value),
        onPick: (kind) => void saveScore(kind),
      } : undefined}
    >
      {tab === "tune" && <TunerPage ear={ear} />}
      {tab === "metro" && <MetronomePage metro={state.metro} onChange={(metro) => setState((current) => ({ ...current, metro }))} onMeter={setMeter} onBpm={setBpm} player={player.current} />}
      {tab === "score" && (
        <Suspense fallback={<p className="hint">正在铺开谱纸…</p>}>
          <ScorePage score={state.score} onChange={(score) => setState((current) => ({ ...current, score }))} metro={state.metro} onMeter={setMeter} onBpm={setBpm} player={player.current!} />
        </Suspense>
      )}
      {tab === "fret" && (
        <FretboardPage
          fret={state.fret}
          onFret={(fret) => setState((current) => ({ ...current, fret }))}
          metro={state.metro}
          ear={ear}
          player={player.current}
        />
      )}
    </Shell>
  );
}
