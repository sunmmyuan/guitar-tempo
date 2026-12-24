import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Player, ToneEvent } from "../audio/engine";
import { playStrum, resumeAudio } from "../audio/engine";
import { useWakeLock } from "../audio/wake";
import { RhythmMark } from "../components/RhythmMark";
import { Toast } from "../components/Toast";
import {
  RHYTHMS,
  buildBeatClicks,
  buildCustomClicks,
  formatQuarters,
  measureSixteenths,
  rhythmById,
  usedSixteenths,
  type Accent,
  type ClickEvent,
  type RhythmId,
} from "../model/rhythm";
import { CHORD_GROUPS, chordById, chordMidis } from "../model/chords";
import { blankLine, type ScoreLine } from "../model/score";
import { renderRhythmLine } from "../score/render";

type Position = { line: number; measure: number };

function cloneLines(lines: ScoreLine[]): ScoreLine[] {
  return lines.map((line) => ({
    measures: line.measures.map((measure) => ({
      ...(measure.chord ? { chord: measure.chord } : {}),
      cells: measure.cells.map((cell) => ({
        rhythm: cell.rhythm,
        notes: cell.notes.map((note) => ({ ...note, techs: [...note.techs] })),
      })),
    })),
  }));
}

function isEmpty(lines: ScoreLine[]) {
  return lines.every((line) => line.measures.every((measure) => measure.cells.length === 0));
}

function firstOpen(lines: ScoreLine[], total: number): Position {
  for (let line = 0; line < lines.length; line += 1) {
    for (let measure = 0; measure < lines[line].measures.length; measure += 1) {
      const used = usedSixteenths(lines[line].measures[measure].cells.map((cell) => cell.rhythm));
      if (used < total) return { line, measure };
    }
  }
  if (!lines.length) return { line: 0, measure: 0 };
  const line = lines.length - 1;
  return { line, measure: Math.max(0, lines[line].measures.length - 1) };
}

function trimEmpty(lines: ScoreLine[]): ScoreLine[] {
  const trimmed = [...lines];
  while (trimmed.length > 1 && trimmed[trimmed.length - 1].measures.every((measure) => measure.cells.length === 0)) {
    trimmed.pop();
  }
  return trimmed;
}

function buildSheetTones(lines: ScoreLine[], bpm: number, numerator: number, denominator: number): ToneEvent[] {
  const sixteenth = 60 / bpm / 4;
  const bar = measureSixteenths(numerator, denominator) * sixteenth;
  const tones: ToneEvent[] = [];
  let offset = 0;
  for (const line of lines) {
    line.measures.forEach((measure, index) => {
      const chord = measure.chord ? chordById(measure.chord) : null;
      if (chord) {
        chordMidis(chord.frets).forEach((midi, stringIndex) => {
          const local = stringIndex * 0.028;
          tones.push({
            offset: offset + index * bar + local,
            midi,
            duration: Math.max(0.2, bar * 0.94 - local),
            gain: 0.5,
          });
        });
      }
    });
    offset += bar * Math.max(1, line.measures.length);
  }
  return tones;
}

function buildSheetClicks(lines: ScoreLine[], bpm: number, numerator: number, denominator: number, accents: Accent[]) {
  const sixteenth = 60 / bpm / 4;
  const bar = measureSixteenths(numerator, denominator) * sixteenth;
  const events: ClickEvent[] = [];
  let offset = 0;
  for (const line of lines) {
    line.measures.forEach((measure, index) => {
      const built = buildCustomClicks(measure.cells.map((cell) => cell.rhythm), bpm, numerator, denominator, accents);
      for (const event of built.events) events.push({ ...event, offset: event.offset + offset + index * bar });
    });
    offset += bar * Math.max(1, line.measures.length);
  }
  return { events, measureSec: Math.max(0.05, offset) };
}

function RhythmLineArt(props: { line: ScoreLine; numerator: number; denominator: number; current: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    try {
      renderRhythmLine(element, props.line, props.numerator, props.denominator);
    } catch {
      element.innerHTML = "";
    }
  }, [props.line, props.numerator, props.denominator]);
  return (
    <div className="rhythm-scroll">
      <div className={props.current ? "rhythm-svg is-current" : "rhythm-svg"} ref={ref} />
    </div>
  );
}

export function RhythmPage(props: {
  lines: ScoreLine[];
  onChange: (lines: ScoreLine[]) => void;
  meter: { numerator: number; denominator: number; bpm: number; accents: Accent[] };
  player: Player;
  playing: boolean;
  onStart: () => void;
  onStop: () => void;
}) {
  const { lines, meter, playing } = props;
  const [cursor, setCursor] = useState<Position>(() => firstOpen(lines, measureSixteenths(meter.numerator, meter.denominator)));
  const [undo, setUndo] = useState<{ lines: ScoreLine[]; cursor: Position } | null>(null);
  const [loop, setLoop] = useState(false);
  useWakeLock(playing);

  useEffect(() => {
    if (!lines.length) return;
    const line = Math.min(cursor.line, lines.length - 1);
    const measure = Math.min(cursor.measure, lines[line].measures.length - 1);
    if (line !== cursor.line || measure !== cursor.measure) setCursor({ line, measure });
  }, [lines, cursor]);

  const total = measureSixteenths(meter.numerator, meter.denominator);
  const current = lines[cursor.line]?.measures[cursor.measure];
  const used = current ? usedSixteenths(current.cells.map((cell) => cell.rhythm)) : 0;
  const left = total - used;
  const hasCells = lines.some((line) => line.measures.some((measure) => measure.cells.length > 0));
  const hasContent = lines.some((line) => line.measures.some((measure) => measure.cells.length > 0 || Boolean(measure.chord)));
  const measureChord = current?.chord ? chordById(current.chord) : null;

  function setChord(value: string) {
    const next = cloneLines(lines);
    while (next.length <= cursor.line) next.push(blankLine());
    const index = Math.min(cursor.measure, next[cursor.line].measures.length - 1);
    const measure = next[cursor.line].measures[index];
    if (value) measure.chord = value;
    else delete measure.chord;
    props.onChange(next);
  }

  function nextPosition(source: ScoreLine[], position: Position): Position {
    if (position.measure + 1 < source[position.line].measures.length) {
      return { line: position.line, measure: position.measure + 1 };
    }
    return { line: position.line + 1, measure: 0 };
  }

  function insert(id: RhythmId) {
    const rhythm = rhythmById(id);
    if (used + rhythm.sixteenths > total) return;
    const next = cloneLines(lines);
    while (next.length <= cursor.line) next.push(blankLine());
    next[cursor.line].measures[cursor.measure].cells.push({ rhythm: id, notes: [] });
    let position: Position = cursor;
    if (used + rhythm.sixteenths >= total) position = nextPosition(next, cursor);
    while (next.length <= position.line) next.push(blankLine());
    props.onChange(next);
    setCursor(position);
  }

  function advance(direction: 1 | -1) {
    if (direction === 1) {
      const next = nextPosition(lines, cursor);
      if (next.line >= lines.length) props.onChange([...cloneLines(lines), blankLine()]);
      setCursor(next);
      return;
    }
    if (cursor.measure > 0) {
      setCursor({ line: cursor.line, measure: cursor.measure - 1 });
    } else if (cursor.line > 0) {
      setCursor({ line: cursor.line - 1, measure: lines[cursor.line - 1].measures.length - 1 });
    }
  }

  function backspace() {
    const next = cloneLines(lines);
    let position = cursor;
    const cells = next[position.line]?.measures[position.measure]?.cells;
    if (!cells) return;
    if (cells.length) {
      cells.pop();
    } else if (position.measure > 0) {
      position = { line: position.line, measure: position.measure - 1 };
      next[position.line].measures[position.measure].cells.pop();
    } else if (position.line > 0) {
      position = { line: position.line - 1, measure: next[position.line - 1].measures.length - 1 };
      next[position.line].measures[position.measure].cells.pop();
    } else {
      return;
    }
    props.onChange(next);
    setCursor(position);
  }

  function clear() {
    if (isEmpty(lines)) return;
    stop();
    setUndo({ lines: cloneLines(lines), cursor });
    props.onChange([blankLine()]);
    setCursor({ line: 0, measure: 0 });
  }

  function start(withLoop = loop) {
    const trimmed = trimEmpty(lines);
    const built = buildSheetClicks(trimmed, meter.bpm, meter.numerator, meter.denominator, meter.accents);
    const tones = buildSheetTones(trimmed, meter.bpm, meter.numerator, meter.denominator);
    if (!built.events.length && !tones.length) return;
    const count = buildBeatClicks(meter.bpm, meter.numerator, meter.denominator, meter.accents);
    props.player.start(built.events, built.measureSec, count.events, count.measureSec, tones, !withLoop, props.onStop);
    props.onStart();
  }

  function stop() {
    props.player.stop();
    props.onStop();
  }

  return (
    <section className="sheet rhythm-page">
      <div className="rhythm-head" aria-live="polite">
        <span>{meter.numerator}/{meter.denominator} · {meter.bpm} BPM</span>
        <span>第 {cursor.line + 1} 行 · 第 {cursor.measure + 1} 小节 · 还剩 {formatQuarters(Math.max(0, left))}</span>
      </div>

      <div className="rhythm-sheet">
        {lines.map((line, index) => (
          <article className="rhythm-line" key={index}>
            <span className="rhythm-line-no">{index + 1}</span>
            <RhythmLineArt line={line} numerator={meter.numerator} denominator={meter.denominator} current={index === cursor.line} />
          </article>
        ))}
      </div>

      {current && (
        <div className="chord-row rhythm-chord-row">
          <label className="field">
            <span>当前小节和弦</span>
            <select aria-label="当前小节和弦" value={current.chord ?? ""} onChange={(event) => setChord(event.target.value)}>
              <option value="">无</option>
              {CHORD_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.chords.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          {measureChord && (
            <button
              className="toggle chord-listen"
              onClick={() => { void resumeAudio().then(() => playStrum(chordMidis(measureChord.frets))); }}
            >
              听和弦
            </button>
          )}
        </div>
      )}

      <div className="text-row">
        <button onClick={() => advance(-1)}>上一节</button>
        <button onClick={() => advance(1)}>下一节</button>
        <button onClick={backspace}>退格</button>
        <button className="danger" disabled={!hasCells} onClick={clear}>清空</button>
      </div>

      <div className="tempo-actions">
        <button className="play" disabled={!hasContent} onClick={() => { if (playing) stop(); else void resumeAudio().then(() => start()); }}>
          {playing ? "停止" : "播放"}
        </button>
      </div>
      <div className="transport-options">
        <button
          className={loop ? "toggle on" : "toggle"}
          onClick={() => {
            const next = !loop;
            setLoop(next);
            if (playing) start(next);
          }}
        >
          循环
        </button>
        <span className="hint">默认放一遍；打开循环会反复播放。</span>
      </div>

      <div className="card palette-card">
        <p className="card-label">节奏型</p>
        <div className="rhythm-palette" aria-label="节奏型">
          {RHYTHMS.map((rhythm) => (
            <button
              key={rhythm.id}
              disabled={used + rhythm.sixteenths > total}
              onClick={() => insert(rhythm.id)}
            >
              <RhythmMark id={rhythm.id} />
              <span>{rhythm.label}</span>
            </button>
          ))}
        </div>
      </div>

      <p className="hint">点节奏型依次输入；一小节填满会自动跳到下一节，一行两小节。速度在节拍页调整。</p>

      {undo && (
        <Toast
          message="已清空节奏"
          onUndo={() => {
            props.onChange(undo.lines);
            setCursor(undo.cursor);
            setUndo(null);
          }}
          onClose={() => setUndo(null)}
        />
      )}
    </section>
  );
}
