import { useEffect, useRef, useState } from "react";
import type { useEar } from "../audio/useEar";
import { playMidi, playStrum, resumeAudio, type Player, type ToneEvent } from "../audio/engine";
import { getAudio } from "../audio/engine";
import { useWakeLock } from "../audio/wake";
import { ChordCard, Fretboard, StringLane, type NeckDot } from "../components/Fretboard";
import { minorRootPc, naturalMinorDots, naturalShiftRange, pentatonicDots, shiftRange } from "../model/boxes";
import { CAGED, CHORD_GROUPS, CHORD_QUALITIES, CHORD_ROOTS, chordById, chordFor, chordMidis, fingeringText, judgeChord, lessonById, maxPosition, pcNames, shapeAt, type ChordQualityId, type ChordShape, type LessonChord } from "../model/chords";
import { PROGRESSIONS, keyName, progressionById, progressionChords } from "../model/progressions";
import { buildBeatClicks, measureSixteenths, type ClickEvent } from "../model/rhythm";
import {
  NOTE_NAMES,
  SCALES,
  STRING_LABELS,
  lowestFret,
  midiAt,
  midiToName,
  pitchClass,
  positionsOf,
  randomInt,
  type ScaleId,
} from "../model/theory";
import type { FretState, MetroState } from "../storage";

type Ear = ReturnType<typeof useEar>;
type TechKind = "bend" | "hammer" | "pull" | "slide";
type TechQuestion = { kind: TechKind; string: number; from: number; to: number; since: number; done: boolean };
type NameQuestion = { midi: number; since: number; done: boolean };
type EarQuestion = { midi: number; since: number; revealed: boolean; done: boolean };

const DEFAULT_CUSTOM = ["C", "G", "Am", "F"];

const MODES: { id: FretState["mode"]; label: string; help: string }[] = [
  { id: "view", label: "查看", help: "用来看：亮出音阶，或点一个音，看它在整把琴上的位置。" },
  { id: "name", label: "找音", help: "屏幕给出一个音名，你把它弹出来；麦克风听到对的音就算过。" },
  { id: "ear", label: "听同音", help: "先听一个音，再用吉他弹出同一个音高，音名可以隐藏。" },
  { id: "chord", label: "和弦", help: "看指法，盖住后自己弹；麦克风对上组成音才算过。" },
  { id: "boxes", label: "五声", help: "小调五声的五个把位指型，左右滑动查看，低/高整体移动。" },
  { id: "changes", label: "换和弦", help: "选 2 或 4 个和弦，跟着节拍每小节换一个，逐个判分。" },
  { id: "tech", label: "手法", help: "推弦、击弦、勾弦、滑弦：按顺序弹出起点音和落点音。" },
];

const TECHS: { id: TechKind; label: string; copy: string }[] = [
  { id: "bend", label: "推弦", copy: "先弹出原音，再推到目标音高。" },
  { id: "hammer", label: "击弦", copy: "先弹低音，再用左手击出高音。" },
  { id: "pull", label: "勾弦", copy: "先弹高音，再勾到低音。" },
  { id: "slide", label: "滑弦", copy: "从起点滑到终点。" },
];

export function FretboardPage(props: {
  fret: FretState;
  onFret: (fret: FretState) => void;
  metro: MetroState;
  ear: Ear;
  player: Player;
  onStart: (label?: string) => void;
  onStop: () => void;
}) {
  const { fret, onFret, ear } = props;
  const [focus, setFocus] = useState<number | null>(null);
  const [viewFrom, setViewFrom] = useState(0);
  const [shapeOn, setShapeOn] = useState(false);
  const [shapeShift, setShapeShift] = useState(0);
  const [nameQ, setNameQ] = useState<NameQuestion | null>(null);
  const [earQ, setEarQ] = useState<EarQuestion | null>(null);
  const [chordRoot, setChordRoot] = useState(0);
  const [chordQuality, setChordQuality] = useState<ChordQualityId>("major");
  const [covered, setCovered] = useState(false);
  const [place, setPlace] = useState<"lesson" | "shape" | "progress" | "custom">("lesson");
  const [progRoot, setProgRoot] = useState(0);
  const [progId, setProgId] = useState("pop");
  const [progFocus, setProgFocus] = useState(0);
  const [progIndex, setProgIndex] = useState(0);
  const [progLast, setProgLast] = useState("");
  const [progPlaying, setProgPlaying] = useState(false);
  const [progLoop, setProgLoop] = useState(false);
  const [progRun, setProgRun] = useState(0);
  const [blind, setBlind] = useState(false);
  const [revealed, setRevealed] = useState(true);
  const [movable, setMovable] = useState<ChordShape["id"]>("E");
  const [position, setPosition] = useState(0);
  const [majorBoxes, setMajorBoxes] = useState(false);
  const [boxShift, setBoxShift] = useState(0);
  const [picked, setPicked] = useState<string[]>(["G", "D"]);
  const [running, setRunning] = useState(false);
  const [marks, setMarks] = useState<string[]>([]);
  const [measure, setMeasure] = useState(0);
  const [tech, setTech] = useState<TechKind>("bend");
  const [techQ, setTechQ] = useState<TechQuestion | null>(null);
  const quizzing = running || progPlaying
    || (fret.mode === "name" && nameQ != null)
    || (fret.mode === "ear" && earQ != null)
    || (fret.mode === "tech" && techQ != null);
  useWakeLock(quizzing);
  const seen = useRef(0);
  const matched = useRef(false);
  const measureRef = useRef(0);
  const binsRef = useRef(ear.bins);
  binsRef.current = ear.bins;

  const progression = progressionById(progId);
  const customIds = fret.custom ?? DEFAULT_CUSTOM;
  const baseProgChords = place === "custom"
    ? customIds.map((id) => chordById(id)).filter((chord): chord is LessonChord => Boolean(chord))
    : progressionChords(progRoot, progression);
  const progChords = place === "progress" && progLast
    ? baseProgChords.map((chord, index) => (index === baseProgChords.length - 1 ? lessonById(progLast) : chord))
    : baseProgChords;
  const progBarSec = Math.max(0.2, (60 / props.metro.bpm / 4) * measureSixteenths(props.metro.numerator, props.metro.denominator));
  const safeProgFocus = Math.min(Math.max(0, progFocus), Math.max(0, progChords.length - 1));
  const progActiveIndex = progChords.length ? Math.min(progChords.length - 1, progPlaying ? progIndex : safeProgFocus) : 0;
  const progActiveChord = progChords[progActiveIndex];
  const baseLastChord = baseProgChords[baseProgChords.length - 1];
  const customDraft = chordFor(chordRoot, chordQuality);
  const customLastId = customIds[customIds.length - 1] ?? "";

  useEffect(() => {
    const history = ear.history.current;
    if (history.length === seen.current) return;
    const fresh = history.slice(seen.current);
    seen.current = history.length;
    if (fret.mode === "name" && nameQ && !nameQ.done) {
      const hit = fresh.find((event) => event.time >= nameQ.since && event.midi === nameQ.midi);
      if (hit) {
        setNameQ({ ...nameQ, done: true });
        bump("name");
      }
    }
    if (fret.mode === "ear" && earQ && !earQ.done) {
      const hit = fresh.find((event) => event.time >= earQ.since && event.midi === earQ.midi);
      if (hit) {
        setEarQ({ ...earQ, done: true, revealed: true });
        bump("ear");
      }
    }
    if (fret.mode === "tech" && techQ && !techQ.done) {
      const from = midiAt(techQ.string, techQ.from);
      const to = midiAt(techQ.string, techQ.to);
      const relevant = ear.history.current.filter((event) => event.time >= techQ.since);
      const first = relevant.find((event) => event.midi === from);
      const second = relevant.find((event) => event.midi === to && first && event.time > first.time);
      if (second) {
        setTechQ({ ...techQ, done: true });
        bump(techQ.kind);
      }
    }
  }, [ear.live, fret.mode, nameQ, earQ, techQ]);

  useEffect(() => {
    if (!running) return;
    const built = buildBeatClicks(props.metro.bpm, props.metro.numerator, props.metro.denominator, props.metro.accents);
    props.player.start(built.events, built.measureSec, built.events, built.measureSec);
    props.onStart();
    measureRef.current = 0;
    matched.current = false;
    setMeasure(0);
    setMarks([]);
    let frame = 0;
    const tick = () => {
      const audio = getAudio();
      const next = Math.max(0, Math.floor((audio.currentTime - props.player.musicStart) / props.player.measureSec));
      const slot = picked[measureRef.current % picked.length];
      const expected = lessonById(slot).pcs;
      if (binsRef.current && judgeChord(binsRef.current, expected).ok) matched.current = true;
      if (next !== measureRef.current) {
        const judgement = judgeChord(binsRef.current ?? [], expected);
        const mark = matched.current || judgement.ok ? "对" : binsRef.current ? "再试" : "没听到";
        setMarks((list) => [...list, mark].slice(-16));
        matched.current = false;
        measureRef.current = next;
        setMeasure(next);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      props.player.stop();
    };
  }, [running, picked, props.metro, props.player]);

  function bump(kind: string) {
    onFret({ ...fret, correct: { ...fret.correct, [kind]: (fret.correct[kind] ?? 0) + 1 } });
  }

  useEffect(() => {
    if (!progPlaying) return;
    if (!progChords.length) {
      setProgPlaying(false);
      props.player.stop();
      props.onStop();
      return;
    }
    const totalSec = progBarSec * progChords.length;
    const tones: ToneEvent[] = [];
    progChords.forEach((chord, index) => {
      chordMidis(chord.frets).forEach((midi, stringIndex) => {
        const local = stringIndex * 0.028;
        tones.push({
          offset: index * progBarSec + local,
          midi,
          duration: Math.max(0.2, progBarSec * 0.94 - local),
          gain: 0.5,
        });
      });
    });
    const beat = buildBeatClicks(props.metro.bpm, props.metro.numerator, props.metro.denominator, props.metro.accents);
    const events: ClickEvent[] = [];
    progChords.forEach((_, index) => {
      for (const event of beat.events) events.push({ ...event, offset: event.offset + index * progBarSec });
    });
    props.player.start(events, totalSec, [], undefined, tones, !progLoop, () => {
      setProgPlaying(false);
      setRevealed(true);
      props.onStop();
    });
    props.onStart(place === "custom" ? "自选和弦" : "和弦进行");
    let frame = 0;
    const tick = () => {
      const head = props.player.playhead();
      if (head != null) setProgIndex(Math.min(progChords.length - 1, Math.floor(head / progBarSec)));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [progPlaying, progRun, progRoot, progId, progLast, progLoop, place, fret.custom, props.metro, props.player]);

  function chordSound(chord: { frets: (number | null)[] }) {
    void resumeAudio().then(() => playStrum(chordMidis(chord.frets)));
  }

  function stopProgress() {
    setProgPlaying(false);
    props.player.stop();
    props.onStop();
  }

  function startProgress() {
    setRevealed(!blind);
    setProgIndex(0);
    setProgPlaying(true);
    setProgRun((value) => value + 1);
  }

  function toggleBlind() {
    setBlind((value) => {
      const next = !value;
      setRevealed(!next);
      return next;
    });
  }

  function updateCustom(next: string[]) {
    onFret({ ...fret, custom: next });
    setRevealed(!blind);
  }

  function addCustom(id: string) {
    if (customIds.length >= 16) return;
    updateCustom([...customIds, id]);
    setProgFocus(customIds.length);
  }

  function replaceCustom(id: string) {
    if (!customIds.length) return;
    const next = customIds.slice();
    next[safeProgFocus] = id;
    updateCustom(next);
  }

  function removeCustom() {
    if (!customIds.length) return;
    const next = customIds.filter((_, index) => index !== safeProgFocus);
    updateCustom(next);
    setProgFocus(Math.max(0, Math.min(next.length - 1, safeProgFocus)));
  }

  function clearCustom() {
    if (!customIds.length) return;
    updateCustom([]);
    setProgFocus(0);
  }

  function changeCustomLast(id: string) {
    if (!customIds.length) return;
    const next = customIds.slice();
    next[next.length - 1] = id;
    updateCustom(next);
  }

  function focusChip(index: number, chord: LessonChord | undefined) {
    setProgFocus(index);
    if (chord?.rootPc != null) setChordRoot(chord.rootPc);
    if (chord?.quality) setChordQuality(chord.quality);
  }

  const heard = ear.live?.inTune ? positionsOf((midi) => pitchClass(midi) === pitchClass(ear.live!.midi)).map((dot) => ({ string: dot.string, fret: dot.fret })) : [];
  const dots = viewDots();
  const reveal = (fret.mode === "name" && Boolean(nameQ?.done)) || (fret.mode === "ear" && Boolean(earQ?.done));
  const shown = fret.mode === "name" || fret.mode === "ear" ? cluster(dots) : dots;
  const neck = fret.mode === "view" && !shapeOn
    ? { from: viewFrom, to: Math.min(24, viewFrom + 4) }
    : fret.mode === "view" || fret.mode === "boxes" || reveal
      ? fretSpan(shown)
      : null;

  function lookAt(pitch: number | null) {
    setFocus(pitch);
    if (pitch == null) return;
    setViewFrom((current) => snapWindow(pitch, current));
  }

  function viewDots(): NeckDot[] {
    if (fret.mode === "view") {
      if (shapeOn) {
        return naturalMinorDots(fret.root, shapeShift).map((dot) => ({ string: dot.string, fret: dot.fret, role: dot.root ? "root" as const : "ghost" as const }));
      }
      const inside = (fretNumber: number) => fretNumber >= viewFrom && fretNumber <= viewFrom + 4;
      if (focus != null) {
        return positionsOf((midi) => pitchClass(midi) === focus).filter((dot) => inside(dot.fret)).map((dot) => ({
          string: dot.string,
          fret: dot.fret,
          role: "target" as const,
        }));
      }
      const scale = SCALES.find((item) => item.id === fret.scale);
      if (!scale) return [];
      return positionsOf((midi) => scale.intervals.includes((pitchClass(midi) - fret.root + 12) % 12)).filter((dot) => inside(dot.fret)).map((dot) => ({
        string: dot.string,
        fret: dot.fret,
        role: pitchClass(dot.midi) === fret.root ? "root" as const : "scale" as const,
      }));
    }
    if (fret.mode === "name" && nameQ?.done) {
      return positionsOf((midi) => pitchClass(midi) === pitchClass(nameQ.midi)).map((dot) => ({ string: dot.string, fret: dot.fret, role: "target" as const }));
    }
    if (fret.mode === "ear" && earQ?.done) {
      return positionsOf((midi) => pitchClass(midi) === pitchClass(earQ.midi)).map((dot) => ({ string: dot.string, fret: dot.fret, role: "target" as const }));
    }
    if (fret.mode === "chord") {
      if (covered && place === "lesson") return [];
      const frets = place === "shape"
        ? shapeAt(CAGED.find((item) => item.id === movable) ?? CAGED[3], position).frets
        : place === "lesson"
          ? chordFor(chordRoot, chordQuality).frets
          : [];
      return frets.flatMap((fretNumber, string) => (fretNumber == null ? [] : [{ string, fret: fretNumber, role: "root" as const }]));
    }
    if (fret.mode === "boxes") {
      return pentatonicDots(fret.root, majorBoxes, boxShift).map((dot) => ({
        string: dot.string,
        fret: dot.fret,
        role: dot.root ? "root" as const : "scale" as const,
      }));
    }
    if (fret.mode === "tech" && techQ) {
      return [
        { string: techQ.string, fret: techQ.from, role: "target" },
        { string: techQ.string, fret: techQ.to, role: "ghost" },
      ];
    }
    return [];
  }

  const lesson = chordFor(chordRoot, chordQuality);
  const shape = CAGED.find((item) => item.id === movable) ?? CAGED[3];
  const moved = shapeAt(shape, position);
  const range = shiftRange(fret.root, majorBoxes);
  const minorRange = naturalShiftRange(fret.root);
  const boxBase = lowestFret(0, minorRootPc(fret.root, majorBoxes)) + boxShift;
  const shapeBase = lowestFret(0, fret.root) + shapeShift;
  const currentChange = running ? lessonById(picked[measure % picked.length]) : null;
  const liveJudgement = covered && ear.bins ? judgeChord(ear.bins, lesson.pcs) : null;
  const movableJudgement = ear.bins ? judgeChord(ear.bins, moved.pcs) : null;

  return (
    <section className="sheet fret-page">
      <div className="mode-strip" role="tablist" aria-label="指板练习">
        {MODES.map((mode) => (
          <button
            key={mode.id}
            role="tab"
            aria-selected={fret.mode === mode.id}
            className={fret.mode === mode.id ? "on" : ""}
            onClick={() => {
              setRunning(false);
              if (progPlaying) {
                setProgPlaying(false);
                props.player.stop();
                props.onStop();
              }
              onFret({ ...fret, mode: mode.id });
            }}
          >
            {mode.label}
          </button>
        ))}
      </div>
      <p className="mode-note">{MODES.find((mode) => mode.id === fret.mode)?.help}</p>

      {fret.mode === "view" && (
        <>
          <div className="fret-stage">
            <NeckMeta
              left={focus != null ? `${NOTE_NAMES[focus]} · 所有位置` : `${NOTE_NAMES[fret.root]} ${shapeOn ? "自然小调指型" : SCALES.find((item) => item.id === fret.scale)?.label ?? "音名"}`}
              right={shapeOn ? "上 / 下移动" : `${viewFrom === 0 ? "0" : viewFrom}–${Math.min(24, viewFrom + 4)} 品`}
            />
            {neck && (
              <Fretboard
                dots={dots}
                heard={heard}
                from={neck.from}
                to={neck.to}
                scrollTo={shapeOn ? shapeBase : viewFrom}
                onPick={!shapeOn ? (string, fretNumber) => {
                  const pitch = pitchClass(midiAt(string, fretNumber));
                  if (focus === pitch) lookAt(null);
                  else {
                    setFocus(pitch);
                    setViewFrom(Math.max(0, Math.min(20, fretNumber - 1)));
                  }
                } : undefined}
              />
            )}
            <NeckLegend target={focus != null} />
          </div>
          <div className="fret-dock">
            <div className="dock-row">
              <label className="field">
                <span>根音</span>
                <select aria-label="根音" value={fret.root} onChange={(event) => onFret({ ...fret, root: Number(event.target.value) })}>
                  {NOTE_NAMES.map((name, index) => <option key={name} value={index}>{name}</option>)}
                </select>
              </label>
              <label className="field">
                <span>音阶</span>
                <select aria-label="音阶" value={fret.scale ?? ""} onChange={(event) => onFret({ ...fret, scale: event.target.value ? event.target.value as ScaleId : null })}>
                  <option value="">不看</option>
                  {SCALES.map((scale) => <option key={scale.id} value={scale.id}>{scale.label}</option>)}
                </select>
              </label>
              <label className="field">
                <span>只看</span>
                <select aria-label="只看某个音" value={focus ?? ""} onChange={(event) => lookAt(event.target.value === "" ? null : Number(event.target.value))}>
                  <option value="">无</option>
                  {NOTE_NAMES.map((name, index) => <option key={name} value={index}>{name}</option>)}
                </select>
              </label>
            </div>
            <div className="dock-row">
              {shapeOn ? (
                <div className="stepper" aria-label="指型位置">
                  <button disabled={shapeShift <= minorRange.min} onClick={() => setShapeShift((value) => value - 1)}>下</button>
                  <button disabled={shapeShift >= minorRange.max} onClick={() => setShapeShift((value) => value + 1)}>上</button>
                </div>
              ) : (
                <div className="stepper" aria-label="把位">
                  <button disabled={viewFrom <= 0} onClick={() => setViewFrom((value) => Math.max(0, value - 1))}>低</button>
                  <button disabled={viewFrom >= 20} onClick={() => setViewFrom((value) => Math.min(20, value + 1))}>高</button>
                </div>
              )}
              <button className={shapeOn ? "toggle on" : "toggle"} onClick={() => setShapeOn((value) => !value)}>自然小调指型</button>
            </div>
          </div>
        </>
      )}

      {fret.mode === "boxes" && (
        <>
          <div className="fret-stage">
            <NeckMeta
              left={`${NOTE_NAMES[fret.root]} ${majorBoxes ? "大调" : "小调"}五声`}
              right={`${boxBase} 品起 · 左右滑动`}
            />
            {neck && <Fretboard dots={dots} heard={heard} from={neck.from} to={neck.to} scrollTo={boxBase} />}
            <NeckLegend />
          </div>
          <div className="fret-dock">
            <div className="dock-row">
              <label className="field">
                <span>根音</span>
                <select aria-label="根音" value={fret.root} onChange={(event) => { setBoxShift(0); onFret({ ...fret, root: Number(event.target.value) }); }}>
                  {NOTE_NAMES.map((name, index) => <option key={name} value={index}>{name}</option>)}
                </select>
              </label>
              <label className="field">
                <span>五声</span>
                <div className="seg" aria-label="五声">
                  <button className={!majorBoxes ? "on" : ""} onClick={() => { setMajorBoxes(false); setBoxShift(0); }}>小调</button>
                  <button className={majorBoxes ? "on" : ""} onClick={() => { setMajorBoxes(true); setBoxShift(0); }}>大调</button>
                </div>
              </label>
              <label className="field">
                <span>把位</span>
                <div className="stepper">
                  <button disabled={boxShift <= range.min} onClick={() => setBoxShift((value) => value - 1)}>低</button>
                  <button disabled={boxShift >= range.max} onClick={() => setBoxShift((value) => value + 1)}>高</button>
                </div>
              </label>
            </div>
          </div>
        </>
      )}

      {fret.mode === "name" && (
        <>
          <div className="fret-stage">
            <p className="ask-name">{nameQ ? midiToName(nameQ.midi) : "准备"}</p>
            <p className={nameQ?.done ? "ok" : "sub"} role="status">{nameQ?.done ? "对了。这一段里是这个音。" : `已通过 ${fret.correct.name ?? 0} 次`}</p>
            {reveal && neck && (
              <>
                <NeckMeta left={nameQ ? `${midiToName(nameQ.midi)} · 同一音高` : "同一音高"} right="这些位置都是它" />
                <Fretboard dots={shown} heard={heard} from={neck.from} to={neck.to} />
                <NeckLegend target />
              </>
            )}
          </div>
          <button className="play" onClick={() => { void resumeAudio(); setNameQ({ midi: randomGuitarMidi(), since: performance.now(), done: false }); }}>
            {nameQ ? "下一题" : "出题"}
          </button>
        </>
      )}

      {fret.mode === "ear" && (
        <>
          <div className="fret-stage">
            <p className="ask-name">{!earQ ? "准备" : earQ.revealed || earQ.done ? midiToName(earQ.midi) : "？"}</p>
            <p className={earQ?.done ? "ok" : "sub"} role="status">{earQ?.done ? "对了。这一段里是同一个音。" : `已通过 ${fret.correct.ear ?? 0} 次`}</p>
            {reveal && neck && (
              <>
                <NeckMeta left={earQ ? `${midiToName(earQ.midi)} · 同一音高` : "同一音高"} right="这些位置都是它" />
                <Fretboard dots={shown} heard={heard} from={neck.from} to={neck.to} />
                <NeckLegend target />
              </>
            )}
            <div className="text-row">
              <button disabled={!earQ} onClick={() => earQ && playMidi(earQ.midi)}>再听一次</button>
              <button disabled={!earQ} onClick={() => earQ && setEarQ({ ...earQ, revealed: true })}>看音名</button>
            </div>
          </div>
          <button
            className="play"
            onClick={() => {
              void resumeAudio().then(() => {
                const midi = randomLowMidi();
                setEarQ({ midi, since: performance.now() + 1100, revealed: false, done: false });
                playMidi(midi);
              });
            }}
          >
            {earQ ? "下一题" : "出题"}
          </button>
        </>
      )}

      {fret.mode === "chord" && (
        <>
          <div className="fret-stage">
            {place === "progress" || place === "custom" ? (
              !progActiveChord ? (
                <p className="hint">还没有和弦。在下面选根音和类型，点「加入」。</p>
              ) : blind && !revealed ? <p className="ask-name">？</p> : (
                <>
                  <ChordCard name={progActiveChord.name} frets={progActiveChord.frets} fingers={progActiveChord.fingers} barre={progActiveChord.barre} />
                  <ChordCaption chord={progActiveChord} />
                </>
              )
            ) : place === "lesson" ? (
              covered ? <p className="ask-name">盖住了</p> : (
                <>
                  <ChordCard name={lesson.name} frets={lesson.frets} fingers={lesson.fingers} barre={lesson.barre} />
                  <ChordCaption chord={lesson} />
                </>
              )
            ) : (
              <ChordCard name={moved.name} frets={moved.frets} />
            )}
            {place === "progress" && (
              <>
                <div className="prog-chips" role="list">
                  {progression.steps.map((step, index) => {
                    const chord = progChords[index];
                    const hidden = blind && !revealed;
                    return (
                      <button
                        key={`${step.degree}-${index}`}
                        className={index === progActiveIndex ? "prog-chip on" : "prog-chip"}
                        onClick={() => setProgFocus(index)}
                        aria-label={hidden ? `第 ${index + 1} 个和弦（盲听中）` : `${step.degree} ${chord.name}`}
                      >
                        <small>{step.degree}</small>
                        <strong>{hidden ? "？" : chord.name}</strong>
                      </button>
                    );
                  })}
                </div>
                <p className="chord-tones">
                  组成音 {blind && !revealed ? "？" : pcNames(progActiveChord.pcs)} · {progLoop ? "循环" : "放一遍停在末和弦"}
                </p>
              </>
            )}
            {place === "custom" && progChords.length > 0 && (
              <>
                <div className="prog-chips" role="list">
                  {progChords.map((chord, index) => {
                    const hidden = blind && !revealed;
                    return (
                      <button
                        key={`${customIds[index]}-${index}`}
                        className={index === progActiveIndex ? "prog-chip on" : "prog-chip"}
                        onClick={() => focusChip(index, chord)}
                        aria-label={hidden ? `第 ${index + 1} 个和弦（盲听中）` : `第 ${index + 1} 个 ${chord.name}`}
                      >
                        <small>{index + 1}</small>
                        <strong>{hidden ? "？" : chord.name}</strong>
                      </button>
                    );
                  })}
                </div>
                <p className="chord-tones">
                  组成音 {blind && !revealed ? "？" : pcNames(progActiveChord.pcs)} · {progLoop ? "循环" : "放一遍停在末和弦"}
                </p>
              </>
            )}
          </div>
          <div className="fret-dock">
            <div className="dock-row">
              <label className="field">
                <span>方式</span>
                <div className="seg" aria-label="和弦方式">
                  <button className={place === "lesson" ? "on" : ""} onClick={() => { if (progPlaying) stopProgress(); setPlace("lesson"); }}>常用</button>
                  <button className={place === "progress" ? "on" : ""} onClick={() => { if (progPlaying) stopProgress(); setPlace("progress"); setProgFocus(0); }}>进行</button>
                  <button className={place === "custom" ? "on" : ""} onClick={() => { if (progPlaying) stopProgress(); setPlace("custom"); setProgFocus(0); }}>自选</button>
                  <button className={place === "shape" ? "on" : ""} onClick={() => { if (progPlaying) stopProgress(); setPlace("shape"); }}>换把位</button>
                </div>
              </label>
              {place === "shape" && (
                <label className="field">
                  <span>把位型</span>
                  <select aria-label="把位型" value={movable} onChange={(event) => { setMovable(event.target.value as ChordShape["id"]); setPosition(0); }}>
                    {CAGED.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </select>
                </label>
              )}
            </div>
            {place === "progress" || place === "custom" ? (
              <>
                {place === "progress" ? (
                <div className="dock-row">
                  <label className="field">
                    <span>调性</span>
                    <select aria-label="调性" value={progRoot} onChange={(event) => { setProgRoot(Number(event.target.value)); setProgLast(""); setProgFocus(0); setRevealed(!blind); }}>
                      {CHORD_ROOTS.map((name, index) => <option key={name} value={index}>{name}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span>和弦进行</span>
                    <select aria-label="和弦进行" value={progId} onChange={(event) => { setProgId(event.target.value); setProgLast(""); setProgFocus(0); setRevealed(!blind); }}>
                      {PROGRESSIONS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </label>
                </div>
                ) : (
                  <>
                    <div className="dock-row">
                      <label className="field">
                        <span>根音</span>
                        <select aria-label="自选根音" value={chordRoot} onChange={(event) => setChordRoot(Number(event.target.value))}>
                          {CHORD_ROOTS.map((name, index) => <option key={name} value={index}>{name}</option>)}
                        </select>
                      </label>
                      <label className="field">
                        <span>类型</span>
                        <select aria-label="自选类型" value={chordQuality} onChange={(event) => setChordQuality(event.target.value as ChordQualityId)}>
                          {CHORD_QUALITIES.map((quality) => (
                            <option key={quality.id} value={quality.id}>{quality.label}{quality.suffix ? `（${quality.suffix}）` : ""}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="dock-row">
                      <button className="toggle" disabled={customIds.length >= 16} onClick={() => addCustom(customDraft.id)}>加入 {customDraft.name}</button>
                      <button className="toggle" disabled={!customIds.length} onClick={() => replaceCustom(customDraft.id)}>替换选中</button>
                      <button className="toggle" disabled={!customIds.length} onClick={removeCustom}>移除</button>
                      <button className="toggle" disabled={!customIds.length} onClick={clearCustom}>清空</button>
                    </div>
                  </>
                )}
                <div className="dock-row">
                  <label className="field">
                    <span>只换末和弦</span>
                    {place === "progress" ? (
                      <select aria-label="只换末和弦" value={progLast} onChange={(event) => { setProgLast(event.target.value); setRevealed(!blind); }}>
                        <option value="">按进行（{baseLastChord.name}）</option>
                        {CHORD_GROUPS.map((group) => (
                          <optgroup key={group.label} label={group.label}>
                            {group.chords.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                          </optgroup>
                        ))}
                      </select>
                    ) : (
                      <select aria-label="只换末和弦" value={customLastId} disabled={!customIds.length} onChange={(event) => changeCustomLast(event.target.value)}>
                        {CHORD_GROUPS.map((group) => (
                          <optgroup key={group.label} label={group.label}>
                            {group.chords.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                          </optgroup>
                        ))}
                      </select>
                    )}
                  </label>
                </div>
                <div className="dock-row">
                  <button className="toggle" disabled={!progActiveChord} onClick={() => progActiveChord && chordSound(progActiveChord)}>听一下</button>
                  <button className={blind ? "toggle on" : "toggle"} onClick={toggleBlind}>盲听</button>
                  {blind && !revealed && <button className="toggle" onClick={() => setRevealed(true)}>揭晓</button>}
                  <button className={progLoop ? "toggle on" : "toggle"} onClick={() => setProgLoop((value) => !value)}>循环</button>
                </div>
                <div className="dock-row">
                  <button className="play" disabled={!progChords.length} onClick={() => { if (progPlaying) stopProgress(); else startProgress(); }}>
                    {progPlaying ? "停止" : "播放"}
                  </button>
                  <button
                    className="toggle"
                    disabled={!progChords.length}
                    onClick={() => { setRevealed(!blind); setProgIndex(0); setProgPlaying(true); setProgRun((value) => value + 1); }}
                  >
                    原速重听
                  </button>
                </div>
                <p className="hint">
                  {place === "progress"
                    ? `${progression.hint} · ${keyName(progRoot)} 调`
                    : `自己组合 · ${progChords.length}/16 个和弦`} · {props.metro.bpm} BPM（在节拍页调）
                </p>
              </>
            ) : (
              <>
                {place === "lesson" && (
                  <div className="dock-row">
                    <label className="field">
                      <span>根音</span>
                      <select aria-label="和弦根音" value={chordRoot} onChange={(event) => { setChordRoot(Number(event.target.value)); setCovered(false); }}>
                        {CHORD_ROOTS.map((name, index) => <option key={name} value={index}>{name}</option>)}
                      </select>
                    </label>
                    <label className="field">
                      <span>类型</span>
                      <select aria-label="和弦类型" value={chordQuality} onChange={(event) => { setChordQuality(event.target.value as ChordQualityId); setCovered(false); }}>
                        {CHORD_QUALITIES.map((quality) => (
                          <option key={quality.id} value={quality.id}>{quality.label}{quality.suffix ? `（${quality.suffix}）` : ""}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}
                <div className="dock-row">
                  {place === "shape" && (
                    <div className="stepper" aria-label="把位高低">
                      <button disabled={position <= 0} onClick={() => setPosition((value) => value - 1)}>低一把</button>
                      <button disabled={position >= maxPosition(shape)} onClick={() => setPosition((value) => value + 1)}>高一把</button>
                    </div>
                  )}
                  <button className="toggle" onClick={() => chordSound(place === "lesson" ? lesson : moved)}>听一下</button>
                  {place === "lesson" && (
                    <button className={covered ? "toggle on" : "toggle"} onClick={() => setCovered((value) => !value)}>{covered ? "显示" : "盖住"}</button>
                  )}
                </div>
                {place === "lesson" && liveJudgement && <p className={liveJudgement.ok ? "ok" : "sub"} role="status">{liveJudgement.ok ? "和弦对了" : describeJudge(liveJudgement)}</p>}
                {place === "shape" && movableJudgement && <p className={movableJudgement.ok ? "ok" : "sub"} role="status">{movableJudgement.ok ? "这个把位弹对了" : describeJudge(movableJudgement)}</p>}
              </>
            )}
          </div>
        </>
      )}

      {fret.mode === "changes" && (
        <>
          <div className="fret-stage">
            <p className="ask-name">{currentChange ? currentChange.name : picked.map((id) => lessonById(id).name).join("  ") || "还没选"}</p>
            <p className="hint">{picked.length === 2 || picked.length === 4 ? "每小节换一个" : `选 2 个或 4 个才开始，现在 ${picked.length} 个`}</p>
            {marks.length > 0 && <p className="sub" role="status">{marks.slice(-6).join("  ")}</p>}
          </div>
          <div className="fret-dock">
            <div className="dock-row">
              {picked.map((id) => (
                <button key={id} className="toggle on" onClick={() => setPicked((list) => list.filter((item) => item !== id))}>{lessonById(id).name}</button>
              ))}
              {picked.length < 4 && (
                <select
                  aria-label="加入和弦"
                  value=""
                  onChange={(event) => {
                    const value = event.target.value;
                    if (!value) return;
                    setPicked((list) => list.includes(value) || list.length >= 4 ? list : [...list, value]);
                  }}
                >
                  <option value="">加入</option>
                  {CHORD_GROUPS.map((group) => {
                    const chords = group.chords.filter((chord) => !picked.includes(chord.id));
                    if (!chords.length) return null;
                    return (
                      <optgroup key={group.label} label={group.label}>
                        {chords.map((chord) => <option key={chord.id} value={chord.id}>{chord.name}</option>)}
                      </optgroup>
                    );
                  })}
                </select>
              )}
            </div>
            <button
              className="play"
              disabled={picked.length !== 2 && picked.length !== 4}
              onClick={() => {
                if (running) {
                  setRunning(false);
                  props.onStop();
                } else {
                  void resumeAudio().then(() => ear.start().then(() => setRunning(true)));
                }
              }}
            >
              {running ? "停止" : "开始"}
            </button>
          </div>
        </>
      )}

      {fret.mode === "tech" && (
        <>
          <div className="seg tech-seg" aria-label="手法">
            {TECHS.map((item) => (
              <button key={item.id} className={tech === item.id ? "on" : ""} onClick={() => { setTech(item.id); setTechQ(null); }}>{item.label}</button>
            ))}
          </div>
          <div className="fret-stage">
            {techQ && <StringLane label={`${STRING_LABELS[techQ.string]}弦`} from={techQ.from} to={techQ.to} done={techQ.done} />}
            <p className="hint">{TECHS.find((item) => item.id === tech)?.copy}</p>
            <p className={techQ?.done ? "ok" : "sub"} role="status">{techQ?.done ? "顺序和落点都对。" : `已通过 ${fret.correct[tech] ?? 0} 次`}</p>
          </div>
          <button className="play" onClick={() => { void resumeAudio(); setTechQ(makeTech(tech)); }}>
            {techQ ? "下一题" : "出题"}
          </button>
        </>
      )}

      {ear.status !== "on" && <MicLine ear={ear} />}
    </section>
  );
}

function ChordCaption(props: { chord: LessonChord }) {
  return (
    <div className="chord-caption">
      <strong>{props.chord.name}</strong>
      <span className="fingering-label">6→1</span>
      <span className="chord-fingering" aria-label={`六弦到一弦：${fingeringText(props.chord.frets)}`}>{fingeringText(props.chord.frets)}</span>
      <span className="chord-tones-inline">{pcNames(props.chord.pcs)}</span>
    </div>
  );
}

function NeckMeta(props: { left: string; right: string }) {
  return (
    <div className="neck-meta">
      <strong>{props.left}</strong>
      <span>{props.right}</span>
    </div>
  );
}

function NeckLegend(props: { target?: boolean }) {
  return (
    <div className="neck-legend">
      {props.target ? (
        <span><i className="swatch swatch-target" />目标音</span>
      ) : (
        <>
          <span><i className="swatch swatch-root" />根音</span>
          <span><i className="swatch swatch-scale" />音阶内</span>
        </>
      )}
      <span><i className="swatch swatch-heard" />你弹到的</span>
    </div>
  );
}

function MicLine(props: { ear: Ear }) {
  return (
    <div className="mic-line">
      <div className="text-row">
        <button onClick={() => void props.ear.start()}>打开麦克风</button>
        {props.ear.status === "denied" && <span className="bad">麦克风被拒绝</span>}
        {props.ear.status === "error" && <span className="bad">麦克风打不开</span>}
      </div>
      <p className="hint">麦克风只在这台设备上听你弹的音，不会上传。练之前先弹一下，确认顶部能看到音名。</p>
    </div>
  );
}

function cluster(dots: NeckDot[]): NeckDot[] {
  if (!dots.length) return dots;
  const from = Math.min(...dots.map((dot) => dot.fret));
  return dots.filter((dot) => dot.fret <= from + 4);
}

function snapWindow(pitch: number, current: number): number {
  const frets = positionsOf((midi) => pitchClass(midi) === pitch).map((dot) => dot.fret).sort((a, b) => a - b);
  if (!frets.length) return current;
  if (frets.some((fret) => fret >= current && fret <= current + 4)) return current;
  const next = frets.find((fret) => fret >= current) ?? frets[0];
  return Math.max(0, Math.min(20, next));
}

function fretSpan(dots: NeckDot[]): { from: number; to: number } | null {
  if (!dots.length) return null;
  const frets = dots.map((dot) => dot.fret);
  const from = Math.min(...frets);
  const to = Math.max(...frets);
  return { from: Math.max(0, from), to: Math.min(24, Math.max(to, from + 3)) };
}

function describeJudge(result: { missing: number[]; extra: number[]; heard: number[] }) {
  const parts = [`听到 ${pcNames(result.heard) || "很少"}`];
  if (result.missing.length) parts.push(`还缺 ${pcNames(result.missing)}`);
  if (result.extra.length) parts.push(`多了 ${pcNames(result.extra)}`);
  return parts.join("，");
}

function randomGuitarMidi(): number {
  return midiAt(randomInt(0, 5), randomInt(0, 12));
}

function randomLowMidi(): number {
  return midiAt(randomInt(0, 5), randomInt(0, 12));
}

function makeTech(kind: TechKind): TechQuestion {
  const string = randomInt(0, 5);
  const since = performance.now();
  if (kind === "bend") {
    const semis = Math.random() < 0.5 ? 1 : 2;
    const from = randomInt(0, 24 - semis);
    return { kind, string, from, to: from + semis, since, done: false };
  }
  const span = kind === "slide" ? 2 : randomInt(2, 3);
  if (kind === "pull") {
    const to = randomInt(0, 24 - span);
    return { kind, string, from: to + span, to, since, done: false };
  }
  const from = randomInt(0, 24 - span);
  return { kind, string, from, to: from + span, since, done: false };
}
