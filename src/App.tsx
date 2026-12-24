import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createPlayer, setOutput, type Player } from "./audio/engine";
import { useEar } from "./audio/useEar";
import { useWakeLock } from "./audio/wake";
import { Shell, type TabId } from "./components/Shell";
import { FretboardPage } from "./pages/FretboardPage";
import { MetronomePage } from "./pages/MetronomePage";
import { RhythmPage } from "./pages/RhythmPage";
import { TunerPage } from "./pages/TunerPage";
import { fitCells, resizeAccents } from "./model/rhythm";
import { fitScoreCells } from "./model/score";
import { downloadRhythm, downloadScore } from "./score/export";
import { loadState, saveState, type SavedState } from "./storage";

const ScorePage = lazy(() => import("./pages/ScorePage").then((module) => ({ default: module.ScorePage })));
const ImportPage = lazy(() => import("./pages/ImportPage").then((module) => ({ default: module.ImportPage })));

type Playback = { source: "metro" | "score" | "rhythm" | "changes"; label: string };

export function App() {
  const [state, setState] = useState<SavedState>(() => loadState());
  const [tab, setTab] = useState<TabId>("metro");
  const [saveOpen, setSaveOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [playback, setPlayback] = useState<Playback | null>(null);
  const player = useRef<Player | null>(null);
  if (!player.current) player.current = createPlayer();
  const ear = useEar(tab === "fret" || tab === "tune");
  useWakeLock(Boolean(playback));

  useEffect(() => {
    saveState(state);
  }, [state]);

  useEffect(() => {
    setOutput(state.metro.volume, state.metro.muted);
  }, [state.metro.volume, state.metro.muted]);

  useEffect(() => {
    setSaveOpen(false);
    if (tab === "import") stopPlayback();
  }, [tab]);

  useEffect(() => {
    if (playback?.source === "changes" && tab !== "fret") stopPlayback();
  }, [tab, playback]);

  function startPlayback(source: Playback["source"], label: string) {
    setPlayback({ source, label });
  }

  function stopPlayback() {
    player.current?.stop();
    setPlayback(null);
  }

  async function saveScore(kind: "png" | "pdf") {
    setSaveOpen(false);
    setSaving(true);
    try {
      await downloadScore(state.score.lines, state.score.numerator, state.score.denominator, kind);
    } finally {
      setSaving(false);
    }
  }

  async function saveRhythm(kind: "png" | "pdf") {
    setSaveOpen(false);
    setSaving(true);
    try {
      const lines = state.rhythm.lines.filter((line) => line.measures.some((measure) => measure.cells.length > 0 || Boolean(measure.chord)));
      await downloadRhythm(lines.length ? lines : state.rhythm.lines, state.metro.numerator, state.metro.denominator, kind);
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
          measures: line.measures.map((measure) => ({ ...measure, cells: fitScoreCells(measure.cells, numerator, denominator) })),
        })),
      },
      rhythm: {
        lines: current.rhythm.lines.map((line) => ({
          measures: line.measures.map((measure) => ({ ...measure, cells: fitScoreCells(measure.cells, numerator, denominator) })),
        })),
      },
    }));
  }

  function setBpm(bpm: number) {
    setState((current) => ({ ...current, metro: { ...current.metro, bpm } }));
  }

  const mini = playback && !(
    (playback.source === "metro" && tab === "metro")
    || (playback.source === "score" && tab === "score")
    || (playback.source === "rhythm" && tab === "rhythm")
    || (playback.source === "changes" && tab === "fret")
  )
    ? { label: playback.label, onStop: stopPlayback }
    : undefined;

  return (
    <Shell
      tab={tab}
      onTab={setTab}
      status={ear.status}
      live={ear.live}
      playback={mini}
      back={tab === "rhythm" ? () => setTab("metro") : tab === "import" ? () => setTab("score") : undefined}
      save={tab === "score" ? {
        open: saveOpen,
        busy: saving,
        onToggle: () => setSaveOpen((value) => !value),
        onPick: (kind) => void saveScore(kind),
      } : tab === "rhythm" ? {
        open: saveOpen,
        busy: saving,
        onToggle: () => setSaveOpen((value) => !value),
        onPick: (kind) => void saveRhythm(kind),
      } : undefined}
    >
      {tab === "tune" && <TunerPage ear={ear} />}
      {tab === "metro" && (
        <MetronomePage
          metro={state.metro}
          onChange={(metro) => setState((current) => ({ ...current, metro }))}
          onMeter={setMeter}
          onBpm={setBpm}
          player={player.current}
          playing={playback?.source === "metro"}
          onStart={() => startPlayback("metro", "节拍器")}
          onStop={stopPlayback}
          onOpenRhythm={() => setTab("rhythm")}
        />
      )}
      {tab === "rhythm" && (
        <RhythmPage
          lines={state.rhythm.lines}
          onChange={(lines) => setState((current) => ({ ...current, rhythm: { lines } }))}
          meter={state.metro}
          player={player.current}
          playing={playback?.source === "rhythm"}
          onStart={() => startPlayback("rhythm", "写节奏")}
          onStop={stopPlayback}
        />
      )}
      {tab === "score" && (
        <Suspense fallback={<p className="hint">正在铺开谱纸…</p>}>
          <ScorePage
            score={state.score}
            onChange={(score) => setState((current) => ({ ...current, score }))}
            metro={state.metro}
            onMeter={setMeter}
            onBpm={setBpm}
            player={player.current!}
            playing={playback?.source === "score"}
            onStart={() => startPlayback("score", "乐谱")}
            onStop={stopPlayback}
            onOpenImport={() => setTab("import")}
          />
        </Suspense>
      )}
      {tab === "import" && (
        <Suspense fallback={<p className="hint">正在准备谱面查看器…</p>}>
          <ImportPage />
        </Suspense>
      )}
      {tab === "fret" && (
        <FretboardPage
          fret={state.fret}
          onFret={(fret) => setState((current) => ({ ...current, fret }))}
          metro={state.metro}
          ear={ear}
          player={player.current}
          onStart={(label) => startPlayback("changes", label ?? "换和弦练习")}
          onStop={stopPlayback}
        />
      )}
    </Shell>
  );
}
