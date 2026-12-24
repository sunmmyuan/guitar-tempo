import { useState } from "react";
import type { useEar } from "../audio/useEar";
import { playMidi, resumeAudio } from "../audio/engine";
import { NOTE_NAMES, STRING_LABELS, STRING_MIDI, midiToName, pitchClass } from "../model/theory";

type Ear = ReturnType<typeof useEar>;

function nearestOpen(midi: number): number {
  const pc = pitchClass(midi);
  const scored = STRING_MIDI.map((open, index) => ({
    index,
    distance: Math.abs(open - midi),
    samePitch: pitchClass(open) === pc,
  }));
  const matching = scored.filter((item) => item.samePitch);
  const pool = matching.length ? matching : scored;
  pool.sort((a, b) => a.distance - b.distance);
  return pool[0].index;
}

export function TunerPage(props: { ear: Ear }) {
  const { ear } = props;
  const [pressed, setPressed] = useState<number | null>(null);
  const live = ear.live;
  const nearest = live ? nearestOpen(live.midi) : null;
  const target = nearest == null ? null : STRING_MIDI[nearest];
  const deviation = live && target != null ? (live.midi - target) * 100 + live.cents : null;
  const inTune = deviation != null && Math.abs(deviation) <= 5;
  const letter = live ? NOTE_NAMES[pitchClass(live.midi)] : "–";
  const octave = live ? Math.floor(live.midi / 12) - 1 : "";

  const status = (() => {
    if (ear.status === "denied") return "麦克风被拒绝";
    if (ear.status === "error") return "麦克风打不开";
    if (ear.status !== "on") return "麦克风未开";
    if (deviation == null) return "在听…";
    if (Math.abs(deviation) > 300) return "现在不是空弦，只弹一根空弦";
    if (inTune) return "准了";
    if (Math.abs(deviation) > 50) return "差得比较多，慢慢拧";
    return deviation < 0 ? `偏低 ${Math.abs(Math.round(deviation))} 音分` : `偏高 ${Math.round(deviation)} 音分`;
  })();

  function hear(index: number) {
    setPressed(index);
    void resumeAudio().then(() => playMidi(STRING_MIDI[index], 0, 1.3));
    window.setTimeout(() => setPressed(null), 500);
  }

  const needle = deviation == null ? 50 : Math.min(100, Math.max(0, 50 + deviation));

  return (
    <section className="sheet tune-page">
      <div className="tune-hero">
        <p className="tune-kicker">标准调弦 · 空弦</p>
        <div className={`tune-note${inTune ? " ok" : ""}${live ? "" : " idle"}`} aria-live="polite">
          <span className="letter">{letter}</span>
          {octave !== "" && <span className="octave">{octave}</span>}
        </div>
        <p className={`tune-status${inTune ? " ok" : ""}`}>{status}</p>
        <p className="tune-target">
          {nearest != null && target != null ? `正在调 ${STRING_LABELS[nearest]} 弦 · 目标 ${midiToName(target)}` : "拨一根空弦，我从声音认弦"}
        </p>
      </div>

      <div className={`tuner${inTune ? " ok" : ""}`} aria-hidden="true">
        <div className="gauge">
          <div className="gauge-track">
            <span className="gauge-zone" />
            <span className="gauge-needle" style={{ left: `${needle}%` }} />
          </div>
          <div className="gauge-labels">
            <span>−50</span>
            <span>偏低</span>
            <span>准</span>
            <span>偏高</span>
            <span>+50</span>
          </div>
        </div>
      </div>

      <div className="tune-strings" role="group" aria-label="六根空弦标准音">
        {STRING_MIDI.map((midi, index) => (
          <button
            key={midi}
            className={`tune-string${nearest === index ? " on" : ""}${pressed === index ? " is-pressed" : ""}`}
            onClick={() => hear(index)}
            aria-label={`${STRING_LABELS[index]} 弦，标准音 ${midiToName(midi)}`}
          >
            <span className="s-label">{STRING_LABELS[index]}</span>
            <span className="s-note">{midiToName(midi)}</span>
          </button>
        ))}
      </div>

      <div className="tune-actions">
        {ear.status !== "on" ? (
          <button className="primary" onClick={() => void ear.start()}>打开麦克风开始调音</button>
        ) : (
          <button className="toggle" disabled={nearest == null} onClick={() => nearest != null && hear(nearest)}>
            听这根弦的标准音
          </button>
        )}
      </div>

      <p className="hint">
        拨一根空弦，让它的音名对上下面高亮的那根弦，再拧到指针回到中间。
        <br />
        点弦名可以听标准音，跟着调也行。
      </p>
      {ear.status === "denied" && <p className="bad">麦克风被拒绝。请在浏览器设置里允许本站使用麦克风。</p>}
      {ear.status === "error" && <p className="bad">麦克风打不开。确认没有别的应用占用它。</p>}
    </section>
  );
}
