import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import type { Player, ToneEvent } from "../audio/engine";
import { playStrum, resumeAudio } from "../audio/engine";
import { useTapTempo } from "../audio/useTap";
import { useWakeLock } from "../audio/wake";
import { RhythmMark } from "../components/RhythmMark";
import { RhythmMenu } from "../components/RhythmMenu";
import { Toast } from "../components/Toast";
import { Wheel } from "../components/Wheel";
import {
  RHYTHMS,
  buildBeatClicks,
  buildCustomClicks,
  canAppend,
  formatQuarters,
  measureSixteenths,
  rhythmById,
  usedSixteenths,
  type Accent,
  type ClickEvent,
  type RhythmId,
} from "../model/rhythm";
import { blankLine, blankNote, emptyNotes, MEASURES_PER_LINE, NOTE_TECHS, withTech, withoutTech, type NoteTech, type TechGroup, type ScoreCell, type ScoreLine, type ScoreNote, type ScoreState } from "../model/score";
import { PRESETS, type Preset } from "../model/presets";
import { CHORD_GROUPS, chordById, chordMidis, fingeringText, type LessonChord } from "../model/chords";
import { STRING_LABELS, midiAt } from "../model/theory";
import { renderLine } from "../score/render";
import type { MetroState } from "../storage";

type Focus = { line: number; measure: number; cell: number; note: number };
type Spot = { line: number; measure: number };
type Now = { line: number; measure: number; cell: number; note: number };

function LineArt(props: {
  score: ScoreState;
  line: number;
  focusKey: string;
  nowKey: string;
  onPick: (focus: Focus) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const line = props.score.lines[props.line];
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !line) return;
    try {
      renderLine(element, line, props.score.numerator, props.score.denominator);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [line, props.score.numerator, props.score.denominator, props.line]);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.querySelectorAll(".is-on, .is-now").forEach((node) => node.classList.remove("is-on", "is-now"));
    mark(element, props.focusKey, "is-on");
    mark(element, props.nowKey, "is-now");
  }, [line, props.score.numerator, props.score.denominator, props.focusKey, props.nowKey]);

  function pick(event: MouseEvent<HTMLDivElement>) {
    const hit = (event.target as Element).closest("[data-note]");
    if (!hit) return;
    props.onPick({
      line: props.line,
      measure: Number(hit.getAttribute("data-measure")),
      cell: Number(hit.getAttribute("data-cell")),
      note: Number(hit.getAttribute("data-note")),
    });
  }

  return (
    <>
      <div className="score-scroll" onClick={pick}>
        <div className="score-svg" ref={ref} />
      </div>
      {failed && <p className="bad">这行谱暂时没画出来。</p>}
    </>
  );
}

function mark(element: HTMLElement, key: string, name: string) {
  if (!key) return;
  const [measure, cell, note] = key.split(":");
  element
    .querySelectorAll(`[data-measure="${measure}"][data-cell="${cell}"][data-note="${note}"]`)
    .forEach((node) => node.classList.add(name));
}

export function ScorePage(props: {
  score: ScoreState;
  onChange: (score: ScoreState) => void;
  metro: MetroState;
  onBpm: (bpm: number) => void;
  onMeter: (numerator: number, denominator: number) => void;
  player: Player;
  playing: boolean;
  onStart: () => void;
  onStop: () => void;
  onOpenImport: () => void;
}) {
  const { score, onChange, metro, player, playing } = props;
  const [draft, setDraft] = useState(String(metro.bpm));
  const [edit, setEdit] = useState<Spot>({ line: 0, measure: 0 });
  const [focus, setFocus] = useState<Focus | null>(null);
  const [undo, setUndo] = useState<{ score: ScoreState; text: string } | null>(null);
  const [showPresets, setShowPresets] = useState(true);
  const [rhythm, setRhythm] = useState<RhythmId>("quarter");
  const [clickTrack, setClickTrack] = useState(false);
  const [loop, setLoop] = useState(false);
  const [, frame] = useState(0);
  useWakeLock(playing);
  const tap = useTapTempo((bpm) => {
    setDraft(String(bpm));
    props.onBpm(bpm);
    if (playing) start(bpm);
  });

  useEffect(() => {
    if (score.lines.every((item) => item.measures.length >= MEASURES_PER_LINE)) return;
    onChange({
      ...score,
      lines: score.lines.map((item) => ({
        measures: Array.from({ length: MEASURES_PER_LINE }, (_, index) => item.measures[index] ?? { cells: [] }),
      })),
    });
  }, [score, onChange]);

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

  function update(recipe: (current: ScoreState) => ScoreState) {
    onChange(recipe(score));
  }

  function stop() {
    player.stop();
    props.onStop();
  }

  function clearScore() {
    if (score.lines.every((item) => item.measures.every((measure) => measure.cells.length === 0))) return;
    stop();
    setUndo({ score, text: "已清空乐谱" });
    onChange({ numerator: score.numerator, denominator: score.denominator, lines: [blankLine()] });
    setEdit({ line: 0, measure: 0 });
    setFocus(null);
  }

  function loadPreset(preset: Preset) {
    stop();
    setUndo({ score, text: `已载入「${preset.name}」` });
    props.onMeter(4, 4);
    onChange(preset.make());
    setEdit({ line: 0, measure: 0 });
    setFocus(null);
    setRhythm("quarter");
    setShowPresets(false);
  }

  function setMeasureChord(value: string) {
    stop();
    setUndo({ score, text: value ? `已设和弦 ${value}` : "已清除和弦" });
    update((current) => ({
      ...current,
      lines: current.lines.map((item, lineIndex) => lineIndex === edit.line ? {
        measures: item.measures.map((entry, measureIndex) => {
          if (measureIndex !== edit.measure) return entry;
          const next = { ...entry };
          if (value) next.chord = value;
          else delete next.chord;
          return next;
        }),
      } : item),
    }));
  }

  function listenChord(chord: LessonChord) {
    void resumeAudio().then(() => playStrum(chordMidis(chord.frets)));
  }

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

  function start(bpm = metro.bpm, withClicks = clickTrack, withLoop = loop) {
    const built = buildScoreClicks(score, bpm, metro.accents);
    const tones = buildScoreTones(score, bpm);
    if (!built.events.length && !tones.length) return;
    const count = buildBeatClicks(bpm, score.numerator, score.denominator, metro.accents);
    player.start(withClicks ? built.events : [], built.measureSec, count.events, count.measureSec, tones, !withLoop, props.onStop);
    props.onStart();
  }

  function choose(next: Focus) {
    setEdit({ line: next.line, measure: next.measure });
    setFocus(next);
  }

  const line = score.lines[edit.line];
  const measure = line?.measures[edit.measure];
  const ids = measure ? measure.cells.map((cell) => cell.rhythm) : [];
  const focused = focus ? score.lines[focus.line]?.measures[focus.measure]?.cells[focus.cell] : undefined;
  const sounding = focused ? rhythmById(focused.rhythm).onsets.filter((onset) => !onset.rest).length : 0;
  const notes = focused ? pad(focused, sounding) : [];
  const playable = score.lines.some((item) => item.measures.some((measure) => measure.cells.length > 0 || Boolean(measure.chord)));
  const blank = score.lines.every((item) => item.measures.every((measure) => measure.cells.length === 0 && !measure.chord));
  const measureChord = measure?.chord ? chordById(measure.chord) : null;
  const now = playing ? playheadSpot(score.lines, player.playhead(), metro.bpm, score.numerator, score.denominator) : null;

  return (
    <section className="sheet score-page">
      <div className="score-hero">
      {score.lines.map((_, lineIndex) => (
        <article className="line" key={lineIndex}>
          <div className="line-head">
            <span>{score.lines.length > 1 && lineIndex === edit.line ? `${lineIndex + 1} · 正在改` : lineIndex + 1}</span>
            <div className="line-tools">
              <button
                onClick={() => {
                  stop();
                  setUndo({ score, text: "已复制这一行" });
                  update((current) => {
                    const lines = [...current.lines];
                    lines.splice(lineIndex + 1, 0, cloneLine(current.lines[lineIndex]));
                    return { ...current, lines };
                  });
                }}
              >
                复制
              </button>
              <button
                disabled={score.lines.length === 1}
                onClick={() => {
                  stop();
                  setUndo({ score, text: "已删除这一行" });
                  update((current) => ({ ...current, lines: current.lines.filter((_, index) => index !== lineIndex) }));
                  setEdit({ line: 0, measure: 0 });
                  setFocus(null);
                }}
              >
                删行
              </button>
            </div>
          </div>
          <LineArt
            score={score}
            line={lineIndex}
            focusKey={focus?.line === lineIndex ? `${focus.measure}:${focus.cell}:${focus.note}` : ""}
            nowKey={playing && now && now.line === lineIndex ? `${now.measure}:${now.cell}:${now.note}` : ""}
            onPick={choose}
          />
        </article>
      ))}
      </div>
      {blank && <p className="hint">先用一段示例跟着练，或者点谱面选位置，自己从下面挑节奏型开始写。</p>}
      {showPresets && (
        <div className="preset-block">
          <p className="preset-kicker">示例谱</p>
          <div className="preset-row">
            {PRESETS.map((preset) => (
              <button key={preset.id} className="preset-chip" onClick={() => loadPreset(preset)}>
                <strong>{preset.name}</strong>
                <small>{preset.hint}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="text-row">
        <button onClick={props.onOpenImport}>导入</button>
        <button onClick={() => setShowPresets((value) => !value)}>{showPresets ? "收起示例" : "示例"}</button>
        <button onClick={() => update((current) => ({ ...current, lines: [...current.lines, blankLine()] }))}>加一行</button>
        <button className="danger" disabled={blank} onClick={clearScore} aria-label="清空整份乐谱">清空</button>
      </div>
      {line && (
        <div className="card editor">
          <p className="card-label">写这一小节</p>
          <div className="text-row">
            {line.measures.map((item, measureIndex) => {
              const room = measureSixteenths(score.numerator, score.denominator) - usedSixteenths(item.cells.map((cell) => cell.rhythm));
              return (
                <button key={measureIndex} className={edit.measure === measureIndex ? "on" : ""} onClick={() => { setEdit({ line: edit.line, measure: measureIndex }); setFocus(null); }}>
                  {measureIndex + 1}{item.chord ? ` · ${item.chord}` : ""}{edit.measure === measureIndex ? ` · 余 ${formatQuarters(room)}` : ""}
                </button>
              );
            })}
            <button
              disabled={!focus}
              onClick={() => {
                if (!focus) return;
                stop();
                setUndo({ score, text: "已删除这个音" });
                update((current) => ({
                  ...current,
                  lines: current.lines.map((item, lineIndex) => lineIndex === focus.line ? {
                    measures: item.measures.map((entry, measureIndex) => measureIndex === focus.measure ? {
                      cells: entry.cells.filter((_, cellIndex) => cellIndex !== focus.cell),
                    } : entry),
                  } : item),
                }));
                setFocus(null);
              }}
            >
              删除
            </button>
            <button
              disabled={!measure || edit.measure >= line.measures.length - 1}
              onClick={() => {
                if (!measure) return;
                stop();
                setUndo({ score, text: "已复制到下一小节" });
                update((current) => ({
                  ...current,
                  lines: current.lines.map((item, li) => li === edit.line ? {
                    measures: item.measures.map((entry, mi) => mi === edit.measure + 1 ? {
                      ...(item.measures[edit.measure].chord ? { chord: item.measures[edit.measure].chord } : {}),
                      cells: cloneCells(item.measures[edit.measure].cells),
                    } : entry),
                  } : item),
                }));
                setFocus(null);
              }}
            >
              复制小节
            </button>
          </div>
          {measure && (
            <div className="chord-row">
              <label className="field">
                <span>小节和弦</span>
                <select aria-label="小节和弦" value={measure.chord ?? ""} onChange={(event) => setMeasureChord(event.target.value)}>
                  <option value="">无</option>
                  {CHORD_GROUPS.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {group.chords.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </optgroup>
                  ))}
                </select>
              </label>
              {measureChord && (
                <>
                  <span className="chord-fingering" aria-label={`六弦到一弦：${fingeringText(measureChord.frets)}`}>
                    <strong>{measureChord.name}</strong>
                    <span className="fingering-label">6→1</span>
                    <span>{fingeringText(measureChord.frets)}</span>
                  </span>
                  <button className="toggle chord-listen" onClick={() => listenChord(measureChord)}>听一下</button>
                </>
              )}
            </div>
          )}
          <RhythmMenu
            value={rhythm}
            items={RHYTHMS.map((cell) => ({
              id: cell.id,
              disabled: !canAppend(ids, cell.id, score.numerator, score.denominator),
            }))}
            onPick={(id) => {
              setRhythm(id);
              if (!canAppend(ids, id, score.numerator, score.denominator)) return;
              stop();
              const next: ScoreCell = { rhythm: id, notes: emptyNotes(id) };
              update((current) => ({
                ...current,
                lines: current.lines.map((item, lineIndex) => lineIndex === edit.line ? {
                  measures: item.measures.map((entry, measureIndex) => measureIndex === edit.measure ? { cells: [...entry.cells, next] } : entry),
                } : item),
              }));
              setFocus({ line: edit.line, measure: edit.measure, cell: ids.length, note: 0 });
            }}
          />
          {focused && sounding > 0 && focus && (
            <div className="dock">
              {sounding > 1 && (
                <div className="pick" aria-label={rhythmById(focused.rhythm).label}>
                  <RhythmMark id={focused.rhythm} lit={focus.note} onSelect={(note) => setFocus({ ...focus, note })} />
                </div>
              )}
              <div className="tech-on">
                {(notes[focus.note]?.techs ?? []).map((id) => {
                  const tech = NOTE_TECHS.find((item) => item.id === id);
                  if (!tech) return null;
                  return (
                    <button key={id} className="chip on" onClick={() => writeNote(score, focus, { techs: withoutTech(notes[focus.note]?.techs ?? [], id) }, onChange)}>
                      {tech.mark} {tech.label}
                    </button>
                  );
                })}
              </div>
              <label className="field">
                <span>技巧</span>
                <select
                  aria-label="技巧"
                  value=""
                  onChange={(event) => {
                    const id = event.target.value as NoteTech;
                    if (!id) return;
                    writeNote(score, focus, { techs: withTech(notes[focus.note]?.techs ?? [], id) }, onChange);
                  }}
                >
                  <option value="">加到这个音</option>
                  {(["link", "bend", "note"] as TechGroup[]).map((group) => (
                    <optgroup key={group} label={group === "link" ? "接到下一个音" : group === "bend" ? "推弦" : "这个音"}>
                      {NOTE_TECHS.filter((tech) => tech.group === group && !notes[focus.note]?.techs?.includes(tech.id)).map((tech) => (
                        <option key={tech.id} value={tech.id}>{tech.mark} {tech.label}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>弦</span>
                <select aria-label="弦" value={notes[focus.note]?.string ?? 4} onChange={(event) => writeNote(score, focus, { string: Number(event.target.value) }, onChange)}>
                  {STRING_LABELS.map((label, string) => <option key={label} value={string}>{label}弦</option>)}
                </select>
              </label>
              <Wheel
                label="品"
                named
                itemHeight={44}
                value={fretValue(notes[focus.note])}
                items={[
                  { value: "open", content: "空" },
                  ...Array.from({ length: 25 }, (_, fret) => ({ value: String(fret), content: fret })),
                  { value: "mute", content: "闷" },
                ]}
                onChange={(value) => applyFret(score, focus, value, onChange)}
              />
            </div>
          )}
        </div>
      )}
      <div className="card below">
        <p className="card-label">速度与拍号</p>
        <div className="below-row">
          <span className="below-label">拍号</span>
          <div className="meter">
          <label className="select">
            <select aria-label="分子" value={score.numerator} onChange={(event) => { stop(); props.onMeter(Number(event.target.value), score.denominator); }}>
              {Array.from({ length: 11 }, (_, index) => index + 2).map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <span>/</span>
          <label className="select">
            <select aria-label="分母" value={score.denominator} onChange={(event) => { stop(); props.onMeter(score.numerator, Number(event.target.value)); }}>
              {[2, 4, 8, 16].map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          </div>
        </div>
        <div className="tempo">
          <div className="bpm">
            <button className="step" onClick={() => commitBpm(String(metro.bpm - 1))} aria-label="慢 1">−</button>
            <input
              inputMode="numeric"
              aria-label="BPM"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={() => commitBpm(draft)}
              onKeyDown={(event) => { if (event.key === "Enter") commitBpm(draft); }}
            />
            <button className="step" onClick={() => commitBpm(String(metro.bpm + 1))} aria-label="快 1">+</button>
          </div>
          <div className="tempo-actions">
            <button
              className="play"
              disabled={!playable}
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
            <button
              className="tap replay-btn"
              disabled={!playable}
              aria-label="从头原速重听"
              onClick={() => {
                const bpm = commitBpm(draft);
                void resumeAudio().then(() => start(bpm));
              }}
            >
              <strong>↻</strong>
              <small>重听</small>
            </button>
          </div>
          <div className="transport-options">
            <button
              className={clickTrack ? "toggle on" : "toggle"}
              onClick={() => {
                const next = !clickTrack;
                setClickTrack(next);
                if (playing) start(metro.bpm, next, loop);
              }}
            >
              节拍声
            </button>
            <button
              className={loop ? "toggle on" : "toggle"}
              onClick={() => {
                const next = !loop;
                setLoop(next);
                if (playing) start(metro.bpm, clickTrack, next);
              }}
            >
              循环
            </button>
            <span className="hint">默认放一遍；打开循环会反复播放。</span>
          </div>
        </div>
      </div>
      {undo && (
        <Toast
          message={undo.text}
          onUndo={() => {
            stop();
            onChange(undo.score);
            setUndo(null);
          }}
          onClose={() => setUndo(null)}
        />
      )}
    </section>
  );
}

function cloneCells(cells: ScoreCell[]): ScoreCell[] {
  return cells.map((cell) => ({
    rhythm: cell.rhythm,
    notes: cell.notes.map((note) => ({ ...note, techs: [...note.techs] })),
  }));
}

function cloneLine(line: ScoreLine): ScoreLine {
  return {
    measures: line.measures.map((measure) => ({
      ...(measure.chord ? { chord: measure.chord } : {}),
      cells: cloneCells(measure.cells),
    })),
  };
}

function playheadSpot(lines: ScoreLine[], head: number | null, bpm: number, numerator: number, denominator: number): Now | null {
  if (head == null) return null;
  const sixteenth = 60 / bpm / 4;
  const bar = measureSixteenths(numerator, denominator) * sixteenth;
  if (bar <= 0) return null;
  let offset = 0;
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    const span = bar * Math.max(1, line.measures.length);
    if (head < offset + span - 1e-6) {
      const local = head - offset;
      const measure = Math.min(line.measures.length - 1, Math.floor(local / bar + 1e-6));
      const ids = line.measures[measure].cells.map((cell) => cell.rhythm);
      const spot = placeInMeasure(ids, (local - measure * bar) / sixteenth);
      return spot ? { line: lineIndex, measure, ...spot } : null;
    }
    offset += span;
  }
  return null;
}

function buildScoreClicks(score: ScoreState, bpm: number, accents: Accent[]) {
  const sixteenth = 60 / bpm / 4;
  const bar = measureSixteenths(score.numerator, score.denominator) * sixteenth;
  const events: ClickEvent[] = [];
  let offset = 0;
  for (const line of score.lines) {
    const built = buildLineClicks(line, bpm, score.numerator, score.denominator, accents);
    for (const event of built.events) events.push({ ...event, offset: event.offset + offset });
    offset += bar * Math.max(1, line.measures.length);
  }
  return { events, measureSec: Math.max(0.05, offset) };
}

function buildScoreTones(score: ScoreState, bpm: number): ToneEvent[] {
  const sixteenth = 60 / bpm / 4;
  const bar = measureSixteenths(score.numerator, score.denominator) * sixteenth;
  const tones: ToneEvent[] = [];
  let lineOffset = 0;
  for (const line of score.lines) {
    line.measures.forEach((measure, measureIndex) => {
      const measureStart = lineOffset + measureIndex * bar;
      const chord = measure.chord ? chordById(measure.chord) : null;
      if (chord) {
        const midis = chordMidis(chord.frets);
        midis.forEach((midi, index) => {
          const offset = measureStart + index * 0.028;
          tones.push({
            offset,
            midi,
            duration: Math.max(0.2, bar * 0.94 - index * 0.028),
            gain: 0.5,
          });
        });
      }
      let cursor = 0;
      for (const cell of measure.cells) {
        const rhythm = rhythmById(cell.rhythm);
        let noteIndex = 0;
        for (const onset of rhythm.onsets) {
          if (onset.rest) continue;
          const note = cell.notes[noteIndex] ?? null;
          noteIndex += 1;
          if (!note || note.mute || note.fret == null) continue;
          const at = cursor + onset.pos * rhythm.sixteenths;
          tones.push({
            offset: lineOffset + measureIndex * bar + at * sixteenth,
            midi: midiAt(note.string, note.fret),
            duration: onset.span * sixteenth,
          });
        }
        cursor += rhythm.sixteenths;
      }
    });
    lineOffset += bar * Math.max(1, line.measures.length);
  }
  return tones;
}

function buildLineClicks(line: ScoreLine, bpm: number, numerator: number, denominator: number, accents: Accent[]) {
  const sixteenth = 60 / bpm / 4;
  const bar = measureSixteenths(numerator, denominator) * sixteenth;
  const events: ClickEvent[] = [];
  line.measures.forEach((measure, measureIndex) => {
    const built = buildCustomClicks(measure.cells.map((cell) => cell.rhythm), bpm, numerator, denominator, accents);
    for (const event of built.events) events.push({ ...event, offset: event.offset + measureIndex * bar });
  });
  return { events, measureSec: bar * Math.max(1, line.measures.length) };
}

function placeInMeasure(ids: RhythmId[], sixteenths: number): { cell: number; note: number } | null {
  let cursor = 0;
  for (let index = 0; index < ids.length; index += 1) {
    const rhythm = rhythmById(ids[index]);
    if (sixteenths < cursor + rhythm.sixteenths - 1e-6) {
      const local = sixteenths - cursor;
      let sounding = 0;
      let found = -1;
      for (const onset of rhythm.onsets) {
        if (onset.rest) continue;
        if (onset.pos * rhythm.sixteenths <= local + 0.08) found = sounding;
        sounding += 1;
      }
      return found < 0 ? null : { cell: index, note: found };
    }
    cursor += rhythm.sixteenths;
  }
  return null;
}

function pad(cell: ScoreCell, count: number) {
  const notes = cell.notes.map((note) => ({ ...blankNote(), ...note, techs: note.techs ?? [] }));
  while (notes.length < count) notes.push(blankNote());
  return notes;
}

function fretValue(note: ScoreNote | undefined): string {
  if (note?.mute) return "mute";
  if (note?.fret == null) return "open";
  return String(note.fret);
}

function applyFret(
  score: ScoreState,
  focus: Focus,
  value: string,
  onChange: (score: ScoreState) => void,
) {
  if (value === "open") writeNote(score, focus, { mute: false, fret: null, techs: [] }, onChange);
  else if (value === "mute") writeNote(score, focus, { mute: true, fret: null }, onChange);
  else writeNote(score, focus, { fret: Number(value), mute: false }, onChange);
}

function writeNote(
  score: ScoreState,
  focus: Focus,
  patch: { string?: number; fret?: number | null; mute?: boolean; techs?: NoteTech[] },
  onChange: (score: ScoreState) => void,
) {
  onChange({
    ...score,
    lines: score.lines.map((line, lineIndex) => lineIndex === focus.line ? {
      measures: line.measures.map((measure, measureIndex) => measureIndex === focus.measure ? {
        cells: measure.cells.map((cell, cellIndex) => {
          if (cellIndex !== focus.cell) return cell;
          const count = rhythmById(cell.rhythm).onsets.filter((onset) => !onset.rest).length;
          const notes = pad(cell, count);
          notes[focus.note] = { ...notes[focus.note], ...patch };
          return { ...cell, notes };
        }),
      } : measure),
    } : line),
  });
}
