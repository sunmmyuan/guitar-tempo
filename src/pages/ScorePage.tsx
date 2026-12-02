import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import type { Player } from "../audio/engine";
import { resumeAudio } from "../audio/engine";
import { useWakeLock } from "../audio/wake";
import { RhythmMark } from "../components/RhythmMark";
import { RhythmMenu } from "../components/RhythmMenu";
import { Wheel } from "../components/Wheel";
import {
  RHYTHMS,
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
import { STRING_LABELS } from "../model/theory";
import { renderLine } from "../score/render";
import type { MetroState } from "../storage";

type Focus = { line: number; measure: number; cell: number; note: number };
type Spot = { line: number; measure: number };
type Now = { measure: number; cell: number; note: number };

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
}) {
  const { score, onChange, metro, player } = props;
  const [draft, setDraft] = useState(String(metro.bpm));
  const [edit, setEdit] = useState<Spot>({ line: 0, measure: 0 });
  const [focus, setFocus] = useState<Focus | null>(null);
  const [rhythm, setRhythm] = useState<RhythmId>("quarter");
  const [playing, setPlaying] = useState(false);
  const [, frame] = useState(0);
  useWakeLock(playing);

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
  useEffect(() => () => player.stop(), [player]);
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
    setPlaying(false);
  }

  function commitBpm(value: string) {
    const number = Math.round(Number(value));
    if (!Number.isFinite(number)) {
      setDraft(String(metro.bpm));
      return;
    }
    const bpm = Math.min(300, Math.max(30, number));
    setDraft(String(bpm));
    props.onBpm(bpm);
    if (playing) start(bpm);
  }

  function start(bpm = metro.bpm) {
    const line = score.lines[edit.line];
    if (!line) return;
    const built = buildLineClicks(line, bpm, score.numerator, score.denominator, metro.accents);
    if (!built.events.length) return;
    player.start(built.events, built.measureSec);
    setPlaying(true);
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
  const playable = score.lines[edit.line]?.measures.some((item) => item.cells.length) ?? false;
  const now = playing ? playheadSpot(score.lines[edit.line], player.playhead(), metro.bpm, score.numerator, score.denominator) : null;

  return (
    <section className="sheet score-page">
      <div className="score-hero">
      {score.lines.map((_, lineIndex) => (
        <article className="line" key={lineIndex}>
          <div className="line-head">
            <span>{score.lines.length > 1 && lineIndex === edit.line ? `${lineIndex + 1} · 正在改` : lineIndex + 1}</span>
            <button
              disabled={score.lines.length === 1}
              onClick={() => {
                stop();
                update((current) => ({ ...current, lines: current.lines.filter((_, index) => index !== lineIndex) }));
                setEdit({ line: 0, measure: 0 });
                setFocus(null);
              }}
            >
              删行
            </button>
          </div>
          <LineArt
            score={score}
            line={lineIndex}
            focusKey={focus?.line === lineIndex ? `${focus.measure}:${focus.cell}:${focus.note}` : ""}
            nowKey={playing && lineIndex === edit.line && now ? `${now.measure}:${now.cell}:${now.note}` : ""}
            onPick={choose}
          />
        </article>
      ))}
      </div>
      <div className="text-row">
        <button onClick={() => update((current) => ({ ...current, lines: [...current.lines, blankLine()] }))}>加一行</button>
      </div>
      {line && (
        <div className="editor">
          <div className="text-row">
            {line.measures.map((item, measureIndex) => {
              const room = measureSixteenths(score.numerator, score.denominator) - usedSixteenths(item.cells.map((cell) => cell.rhythm));
              return (
                <button key={measureIndex} className={edit.measure === measureIndex ? "on" : ""} onClick={() => { setEdit({ line: edit.line, measure: measureIndex }); setFocus(null); }}>
                  {measureIndex + 1}{edit.measure === measureIndex ? ` · 余 ${formatQuarters(room)}` : ""}
                </button>
              );
            })}
            <button
              disabled={!focus}
              onClick={() => {
                if (!focus) return;
                stop();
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
          </div>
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
      <div className="below">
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
          <button className="play" disabled={!playable} onClick={() => { if (playing) stop(); else void resumeAudio().then(() => start()); }}>
            {playing ? "停止" : "播放"}
          </button>
        </div>
      </div>
    </section>
  );
}

function playheadSpot(line: ScoreLine | undefined, head: number | null, bpm: number, numerator: number, denominator: number): Now | null {
  if (!line || head == null) return null;
  const sixteenth = 60 / bpm / 4;
  const bar = measureSixteenths(numerator, denominator) * sixteenth;
  if (bar <= 0) return null;
  const measure = Math.min(line.measures.length - 1, Math.floor(head / bar + 1e-6));
  const ids = line.measures[measure].cells.map((cell) => cell.rhythm);
  const spot = placeInMeasure(ids, (head - measure * bar) / sixteenth);
  return spot ? { measure, ...spot } : null;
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
