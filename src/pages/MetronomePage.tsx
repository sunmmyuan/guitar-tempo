import { useEffect, useState } from "react";
import type { Player } from "../audio/engine";
import { resumeAudio } from "../audio/engine";
import {
  RHYTHMS,
  buildCustomClicks,
  canAppend,
  cellIndexAt,
  fillBar,
  formatQuarters,
  measureSixteenths,
  rhythmById,
  usedSixteenths,
  type Accent,
  type RhythmId,
} from "../model/rhythm";
import { useTapTempo } from "../audio/useTap";
import { useWakeLock } from "../audio/wake";
import { RhythmMark } from "../components/RhythmMark";
import { RhythmMenu } from "../components/RhythmMenu";
import { Toast } from "../components/Toast";
import type { MetroState } from "../storage";

const NEXT: Record<Accent, Accent> = { accent: "normal", normal: "mute", mute: "accent" };
const DOT: Record<Accent, string> = { accent: "dot dot-accent", normal: "dot dot-normal", mute: "dot dot-mute" };
const NAME: Record<Accent, string> = { accent: "重音", normal: "普通", mute: "静音" };

export function MetronomePage(props: {
  metro: MetroState;
  onChange: (metro: MetroState) => void;
  onMeter: (numerator: number, denominator: number) => void;
  onBpm: (bpm: number) => void;
  player: Player;
  playing: boolean;
  onStart: () => void;
  onStop: () => void;
  onOpenRhythm: () => void;
}) {
  const { metro, onChange, player, playing } = props;
  const [draft, setDraft] = useState(String(metro.bpm));
  const [chosen, setChosen] = useState<RhythmId>("quarter");
  const [selected, setSelected] = useState<number | null>(null);
  const [undo, setUndo] = useState<{ cells: RhythmId[]; text: string } | null>(null);
  const [, frame] = useState(0);
  useWakeLock(playing);
  const tap = useTapTempo((bpm) => {
    setDraft(String(bpm));
    props.onBpm(bpm);
    if (playing) start(bpm);
  });

  useEffect(() => setDraft(String(metro.bpm)), [metro.bpm]);
  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const loop = () => {
      frame((value) => value + 1);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [playing]);

  useEffect(() => {
    if (!playing || !metro.ramp) return;
    let raf = 0;
    let wraps = 0;
    let previous = player.playhead() ?? 0;
    const tick = () => {
      const head = player.playhead();
      if (head != null) {
        if (previous - head > player.measureSec * 0.5) {
          wraps += 1;
          if (wraps >= 4) {
            wraps = 0;
            if (metro.bpm < 300) {
              const next = Math.min(300, metro.bpm + 5);
              setDraft(String(next));
              props.onBpm(next);
              start(next);
              return;
            }
          }
        }
        previous = head;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, metro.ramp, metro.bpm, player]);

  const total = measureSixteenths(metro.numerator, metro.denominator);
  const left = total - usedSixteenths(metro.cells);
  const head = playing ? player.playhead() : null;
  const sixteenths = head == null ? -1 : head / (60 / metro.bpm / 4);
  const activeCell = sixteenths < 0 ? -1 : cellIndexAt(metro.cells, sixteenths);
  const activeBeat = sixteenths < 0 ? -1 : Math.min(metro.numerator - 1, Math.floor(sixteenths / (16 / metro.denominator)));
  let cursor = 0;
  const placed = metro.cells.map((id) => {
    const rhythm = rhythmById(id);
    const start = cursor;
    cursor += rhythm.sixteenths;
    let lit: number | undefined;
    const local = sixteenths - start;
    if (sixteenths >= 0 && local >= -0.02 && local < rhythm.sixteenths - 1e-6) {
      let sounding = 0;
      let found = -1;
      for (const onset of rhythm.onsets) {
        if (onset.rest) continue;
        if (onset.pos * rhythm.sixteenths <= local + 0.08) found = sounding;
        sounding += 1;
      }
      if (found >= 0) lit = found;
    }
    return { id, lit };
  });

  function readBpm(value: string): number {
    const number = Math.round(Number(value));
    if (!Number.isFinite(number)) return metro.bpm;
    return Math.min(300, Math.max(30, number));
  }

  function commitBpm(value: string): number {
    const bpm = readBpm(value);
    setDraft(String(bpm));
    props.onBpm(bpm);
    if (playing) start(bpm);
    return bpm;
  }

  function start(bpm = metro.bpm) {
    const built = buildCustomClicks(metro.cells, bpm, metro.numerator, metro.denominator, metro.accents);
    player.start(built.events, built.measureSec);
    props.onStart();
  }

  function stop() {
    player.stop();
    props.onStop();
  }

  function setMeter(numerator: number, denominator: number) {
    props.onMeter(numerator, denominator);
    setSelected(null);
    stop();
  }

  return (
    <section className="sheet metro-page">
      <div className="tempo-hero">
        <div className="bpm-row">
          <button className="round-btn" onClick={() => commitBpm(String(metro.bpm - 1))} aria-label="慢 1">−</button>
          <label className="bpm-display">
            <input
              inputMode="numeric"
              aria-label="BPM"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={() => commitBpm(draft)}
              onKeyDown={(event) => {
                if (event.key === "Enter") commitBpm(draft);
              }}
            />
            <span>BPM</span>
          </label>
          <button className="round-btn" onClick={() => commitBpm(String(metro.bpm + 1))} aria-label="快 1">+</button>
        </div>
        <div className="dots" aria-label="重音">
          {metro.accents.map((accent, index) => (
            <button
              key={index}
              className={`${DOT[accent]}${index === activeBeat ? " is-now" : ""}`}
              aria-label={`第 ${index + 1} 拍 ${NAME[accent]}`}
              onClick={() => {
                const accents = metro.accents.slice();
                accents[index] = NEXT[accent];
                onChange({ ...metro, accents });
              }}
            />
          ))}
        </div>
        <div className="transport-row">
          <button
            className="play"
            disabled={!metro.cells.length}
            onClick={() => {
              if (playing) {
                stop();
                return;
              }
              const bpm = commitBpm(draft);
              void resumeAudio().then(() => start(bpm));
            }}
          >
            {playing ? "停止" : "播放"}
          </button>
          <button className="tap" onClick={tap} aria-label="点按测速">
            <strong>TAP</strong>
            <small>测速</small>
          </button>
        </div>
      </div>

      <div className="card rhythm-card">
        <div className="card-head">
          <h2>这一小节</h2>
          <button className="ghost-link" onClick={props.onOpenRhythm}>写节奏 →</button>
        </div>
        {metro.cells.length > 0 ? (
          <div className="bar" aria-label="这一小节">
            {placed.map((item, index) => (
              <button
                key={`${item.id}-${index}`}
                className={`piece${index === selected ? " on" : ""}${index === activeCell ? " is-now" : ""}`}
                style={{ flexGrow: rhythmById(item.id).sixteenths }}
                aria-label={rhythmById(item.id).label}
                onClick={() => setSelected(index)}
              >
                <RhythmMark id={item.id} lit={item.lit} />
                <small>{rhythmById(item.id).label}</small>
              </button>
            ))}
            {left > 0 && <div className="bar-gap" style={{ flexGrow: left }} aria-label={`还剩 ${formatQuarters(left)} 个四分音符`} />}
          </div>
        ) : (
          <p className="bar-empty">从下面的节奏型里挑一个，放进这一小节。</p>
        )}
        <div className="pair">
          <div className="field">
            <span>拍号</span>
            <div className="meter">
              <label className="select">
                <select aria-label="分子" value={metro.numerator} onChange={(event) => setMeter(Number(event.target.value), metro.denominator)}>
                  {Array.from({ length: 11 }, (_, index) => index + 2).map((value) => (
                    <option key={value} value={value}>{value}</option>
                  ))}
                </select>
              </label>
              <span>/</span>
              <label className="select">
                <select aria-label="分母" value={metro.denominator} onChange={(event) => setMeter(metro.numerator, Number(event.target.value))}>
                  {[2, 4, 8, 16].map((value) => (
                    <option key={value} value={value}>{value}</option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          <div className="field">
            <span>节奏型</span>
            <RhythmMenu
              value={chosen}
              items={RHYTHMS.map((cell) => ({
                id: cell.id,
                disabled: !canAppend(metro.cells, cell.id, metro.numerator, metro.denominator) && !fillBar(cell.id, metro.numerator, metro.denominator),
              }))}
              onPick={(id) => {
                setChosen(id);
                if (!canAppend(metro.cells, id, metro.numerator, metro.denominator)) return;
                onChange({ ...metro, cells: [...metro.cells, id] });
                stop();
              }}
            />
          </div>
        </div>
        <div className="card-tools">
          <button
            disabled={!fillBar(chosen, metro.numerator, metro.denominator)}
            onClick={() => {
              const filled = fillBar(chosen, metro.numerator, metro.denominator);
              if (filled) {
                setUndo({ cells: metro.cells, text: "已铺满" });
                onChange({ ...metro, cells: filled });
              }
              setSelected(null);
              stop();
            }}
          >
            铺满
          </button>
          <button
            disabled={selected == null}
            onClick={() => {
              if (selected == null) return;
              setUndo({ cells: metro.cells, text: "已删除这一段" });
              onChange({ ...metro, cells: metro.cells.filter((_, index) => index !== selected) });
              setSelected(null);
              stop();
            }}
          >
            删除
          </button>
          <button onClick={() => { setUndo({ cells: metro.cells, text: "已清空这一小节" }); onChange({ ...metro, cells: [] }); setSelected(null); stop(); }}>清空</button>
          <span className="remain">余 {formatQuarters(left)}</span>
        </div>
      </div>

      <div className="card settings-card">
        <button
          className={`ramp${metro.ramp ? " on" : ""}`}
          disabled={metro.bpm >= 300}
          onClick={() => onChange({ ...metro, ramp: !metro.ramp })}
        >
          <span>{metro.ramp ? "渐进提速中" : "渐进提速"}</span>
          <small>每 4 小节 +5</small>
        </button>
        <div className="volume">
          <button
            className={metro.muted ? "toggle on" : "toggle"}
            onClick={() => onChange({ ...metro, muted: !metro.muted })}
          >
            {metro.muted ? "已静音" : "有声音"}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(metro.volume * 100)}
            aria-label="节拍音量"
            onChange={(event) => onChange({ ...metro, volume: Number(event.target.value) / 100, muted: false })}
          />
          <span className="vol-num">{Math.round(metro.volume * 100)}</span>
        </div>
      </div>
      {undo && (
        <Toast
          message={undo.text}
          onUndo={() => {
            onChange({ ...metro, cells: undo.cells });
            setUndo(null);
          }}
          onClose={() => setUndo(null)}
        />
      )}
    </section>
  );
}
