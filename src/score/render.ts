import {
  Accidental,
  Annotation,
  Beam,
  Bend,
  ChordSymbol,
  Curve,
  Formatter,
  Renderer,
  Stave,
  StaveNote,
  Stem,
  TabNote,
  TabSlide,
  TabStave,
  TabTie,
  Tuplet,
  Vibrato,
  Voice,
} from "vexflow";
import { measureSixteenths, restTokens, rhythmById, type Onset } from "../model/rhythm";
import type { NoteTech, ScoreLine, ScoreMeasure, ScoreNote } from "../model/score";
import { accidentalOf, midiAt, midiToVexKey } from "../model/theory";

export const SCORE_INK = "#2b2118";
export const SCORE_PAPER = "#f7f1e8";
const STAVE_Y = 18;
const TAB_Y = 108;
const LINE_HEIGHT = 196;

function inkStyle(ink: string) {
  return { fillStyle: ink, strokeStyle: ink };
}

function attachChord(target: StaveNote, chord: string | undefined, ink: string) {
  if (!chord) return;
  const symbol = new ChordSymbol();
  symbol.addText(chord);
  symbol.setFont("sans-serif", 12, "bold");
  symbol.setStyle(inkStyle(ink));
  target.addModifier(symbol, 0);
}

type Drawn = {
  stave: StaveNote;
  tab: TabNote;
  rest: boolean;
  tuplet: boolean;
  techs: NoteTech[];
  cell: number;
  note: number;
  /** Start position inside the measure, in sixteenth notes. */
  start: number;
  /** Written length in sixteenth notes. */
  span: number;
};

function pair(note: ScoreNote | null, onset: Onset, ink: string): Drawn {
  const rest = onset.rest || note == null;
  const mute = Boolean(note?.mute);
  const pitched = Boolean(note && note.fret != null && !mute);
  const midi = pitched && note ? midiAt(note.string, note.fret as number) : null;
  const duration = onset.vex;
  const stave = new StaveNote({
    keys: [midi == null ? "b/4" : midiToVexKey(midi)],
    duration,
    type: rest ? "r" : mute ? "x" : undefined,
  });
  if (midi != null && accidentalOf(midi)) stave.addModifier(new Accidental("#"), 0);
  stave.setStemDirection(Stem.UP);
  stave.setStyle(inkStyle(ink));
  const tab = new TabNote(
    {
      positions: [{
        str: note ? 6 - note.string : 3,
        fret: mute ? "x" : note?.fret == null ? "–" : String(note.fret),
      }],
      duration,
      type: rest ? "r" : undefined,
    },
    false,
  );
  tab.setStyle(inkStyle(ink));
  const techs = note?.techs ?? [];
  if (!rest) paintTechs(tab, techs, ink);
  return {
    stave,
    tab,
    rest,
    tuplet: Boolean(onset.tuplet) && !rest,
    techs,
    cell: -1,
    note: -1,
    start: 0,
    span: onset.span,
  };
}

function paintTechs(tab: TabNote, techs: NoteTech[], ink: string) {
  let line = 0;
  const label = (text: string) => {
    const mark = new Annotation(text)
      .setJustification(Annotation.HorizontalJustify.CENTER)
      .setVerticalJustification(Annotation.VerticalJustify.TOP)
      .setTextLine(line);
    mark.setFont("sans-serif", 11, "bold");
    mark.setStyle(inkStyle(ink));
    tab.addModifier(mark, 0);
    line += 1;
  };
  if (techs.includes("hammer")) label("H");
  if (techs.includes("pull")) label("P");
  if (techs.includes("palm")) label("PM");
  if (techs.includes("harmonic")) label("<>");
  if (techs.includes("tap")) label("T");
  if (techs.includes("bend") || techs.includes("bendHalf") || techs.includes("release")) {
    const up = !techs.includes("release");
    const text = techs.includes("bendHalf") ? "1/2" : up ? "1" : "";
    const bend = new Bend(text, false, [{ type: up ? Bend.UP : Bend.DOWN, text }]);
    bend.render_options.line_style = ink;
    bend.setTextLine(line);
    tab.addModifier(bend, 0);
    line += 1;
  }
  if (techs.includes("vibrato")) {
    const vibrato = new Vibrato().setVibratoWidth(18);
    vibrato.setTextLine(line);
    tab.addModifier(vibrato, 0);
  }
}

function notesFor(measure: ScoreMeasure, numerator: number, denominator: number, ink: string) {
  const drawn: Drawn[] = [];
  let cursor = 0;
  measure.cells.forEach((cell, cellIndex) => {
    const rhythm = rhythmById(cell.rhythm);
    let noteIndex = 0;
    for (const onset of rhythm.onsets) {
      const note = onset.rest ? -1 : noteIndex;
      const source = onset.rest ? null : (cell.notes[noteIndex++] ?? null);
      const built = pair(source, onset, ink);
      built.cell = cellIndex;
      built.note = note;
      built.start = cursor + onset.pos * rhythm.sixteenths;
      drawn.push(built);
    }
    cursor += rhythm.sixteenths;
  });
  let restStart = cursor;
  for (const token of restTokens(Math.max(0, measureSixteenths(numerator, denominator) - cursor))) {
    const built = pair(null, { pos: 0, span: 4, rest: true, vex: token }, ink);
    built.start = restStart;
    restStart += 4;
    drawn.push(built);
  }
  return drawn;
}

function groupsOf(drawn: Drawn[]): Drawn[][] {
  const groups = new Map<number, Drawn[]>();
  for (const item of drawn) {
    if (item.cell < 0) continue;
    const group = groups.get(item.cell) ?? [];
    group.push(item);
    groups.set(item.cell, group);
  }
  return [...groups.values()];
}

function tupletsFor(drawn: Drawn[]): Tuplet[] {
  const tuplets: Tuplet[] = [];
  for (const group of groupsOf(drawn)) {
    const notes = group.filter((item) => item.tuplet).map((item) => item.stave);
    if (notes.length >= 3) tuplets.push(new Tuplet(notes));
  }
  return tuplets;
}

/** Beam groups follow the meter: one quarter in simple 4/4, a dotted beat in 6/8. */
function beamGroupSize(numerator: number, denominator: number): number {
  if (denominator === 2) return 8;
  if (denominator === 4) return 4;
  if (denominator === 8) return numerator % 3 === 0 ? 6 : 4;
  if (denominator === 16) return numerator % 3 === 0 ? 3 : 2;
  return 4;
}

type Beamable = {
  stave: StaveNote;
  start: number;
  span: number;
  rest: boolean;
  tuplet: boolean;
};

function beamRuns<T extends Beamable>(items: T[], numerator: number, denominator: number): StaveNote[][] {
  const size = beamGroupSize(numerator, denominator);
  const runs: StaveNote[][] = [];
  let current: StaveNote[] = [];
  let group = -1;
  let tuplet = false;
  let end = -1;
  const flush = () => {
    if (current.length >= 2) runs.push(current);
    current = [];
  };
  for (const item of items) {
    if (item.rest || item.span >= 4) {
      flush();
      group = -1;
      end = item.start + item.span;
      continue;
    }
    const index = Math.floor((item.start + 1e-6) / size);
    if (current.length && (index !== group || item.tuplet !== tuplet || item.start > end + 1e-6)) flush();
    if (!current.length) {
      group = index;
      tuplet = item.tuplet;
    }
    current.push(item.stave);
    end = item.start + item.span;
  }
  flush();
  return runs;
}

function beamsFor(drawn: Drawn[], ink: string, numerator: number, denominator: number): Beam[] {
  return beamRuns(drawn, numerator, denominator).map((run) => {
    const beam = new Beam(run);
    beam.setStyle(inkStyle(ink));
    return beam;
  });
}

function drawLinks(context: ReturnType<Renderer["getContext"]>, drawn: Drawn[], ink: string) {
  for (let index = 0; index < drawn.length; index += 1) {
    const techs = drawn[index].techs;
    const slide = techs.includes("slide");
    const legato = techs.includes("slur") || techs.includes("hammer") || techs.includes("pull");
    if (!slide && !legato) continue;
    let next = index + 1;
    while (next < drawn.length && drawn[next].rest) next += 1;
    if (next >= drawn.length) continue;
    const notes = {
      first_note: drawn[index].tab,
      last_note: drawn[next].tab,
      first_indices: [0],
      last_indices: [0],
    };
    if (slide) {
      const mark = new TabSlide(notes);
      mark.setStyle(inkStyle(ink));
      mark.setContext(context).draw();
    }
    if (legato) {
      const tie = new TabTie(notes);
      tie.setStyle(inkStyle(ink));
      tie.setContext(context).draw();
      const curve = new Curve(drawn[index].stave, drawn[next].stave, {
        thickness: 2,
        position: Curve.Position.NEAR_HEAD,
        position_end: Curve.Position.NEAR_HEAD,
        invert: true,
        y_shift: -8,
      });
      curve.setStyle(inkStyle(ink));
      curve.setContext(context).draw();
    }
  }
}

function tagHits(drawn: Drawn[], measure: number) {
  for (const item of drawn) {
    if (item.note < 0) continue;
    for (const note of [item.stave, item.tab]) {
      const el = note.getSVGElement();
      if (!el) continue;
      el.dataset.measure = String(measure);
      el.dataset.cell = String(item.cell);
      el.dataset.note = String(item.note);
      el.classList.add("score-hit");
    }
  }
}

function drawMeasure(
  context: ReturnType<Renderer["getContext"]>,
  measure: ScoreMeasure,
  measureIndex: number,
  x: number,
  width: number,
  numerator: number,
  denominator: number,
  lead: boolean,
  ink: string,
) {
  const drawn = notesFor(measure, numerator, denominator, ink);
  if (drawn.length) attachChord(drawn[0].stave, measure.chord, ink);
  const tuplets = tupletsFor(drawn);
  const stave = new Stave(x, STAVE_Y, width, { spacing_between_lines_px: 8, space_above_staff_ln: 2, space_below_staff_ln: 1 });
  const tab = new TabStave(x, TAB_Y, width, { spacing_between_lines_px: 8, space_above_staff_ln: 2, space_below_staff_ln: 1 });
  if (lead) {
    stave.addClef("treble").addTimeSignature(`${numerator}/${denominator}`);
    tab.addClef("tab");
  }
  stave.setStyle(inkStyle(ink));
  tab.setStyle(inkStyle(ink));
  stave.setContext(context).draw();
  tab.setContext(context).draw();
  const voice = new Voice({ num_beats: numerator, beat_value: denominator }).setMode(Voice.Mode.SOFT);
  const tabVoice = new Voice({ num_beats: numerator, beat_value: denominator }).setMode(Voice.Mode.SOFT);
  voice.addTickables(drawn.map((item) => item.stave));
  tabVoice.addTickables(drawn.map((item) => item.tab));
  new Formatter().joinVoices([voice, tabVoice]).format([voice, tabVoice], width - (lead ? 78 : 18));
  const beams = beamsFor(drawn, ink, numerator, denominator);
  voice.draw(context, stave);
  tabVoice.draw(context, tab);
  tagHits(drawn, measureIndex);
  for (const beam of beams) beam.setContext(context).draw();
  for (const tuplet of tuplets) tuplet.setContext(context).draw();
  drawLinks(context, drawn, ink);
}

type RhythmDrawn = {
  stave: StaveNote;
  rest: boolean;
  span: number;
  tuplet: boolean;
  cell: number;
  start: number;
};

function rhythmPair(onset: Onset, ink: string): RhythmDrawn {
  const stave = new StaveNote({
    keys: ["b/4"],
    duration: onset.vex,
    type: onset.rest ? "r" : undefined,
  });
  stave.setStemDirection(Stem.UP);
  stave.setStyle(inkStyle(ink));
  return { stave, rest: onset.rest, span: onset.span, tuplet: Boolean(onset.tuplet) && !onset.rest, cell: -1, start: 0 };
}

function rhythmNotesFor(measure: ScoreMeasure, numerator: number, denominator: number, ink: string): RhythmDrawn[] {
  const drawn: RhythmDrawn[] = [];
  let cursor = 0;
  measure.cells.forEach((cell, cellIndex) => {
    const rhythm = rhythmById(cell.rhythm);
    for (const onset of rhythm.onsets) {
      const item = rhythmPair(onset, ink);
      item.cell = cellIndex;
      item.start = cursor + onset.pos * rhythm.sixteenths;
      drawn.push(item);
    }
    cursor += rhythm.sixteenths;
  });
  let restStart = cursor;
  for (const token of restTokens(Math.max(0, measureSixteenths(numerator, denominator) - cursor))) {
    const item = rhythmPair({ pos: 0, span: 4, rest: true, vex: token }, ink);
    item.start = restStart;
    restStart += 4;
    drawn.push(item);
  }
  return drawn;
}

function rhythmGroups(drawn: RhythmDrawn[]): Map<number, RhythmDrawn[]> {
  const groups = new Map<number, RhythmDrawn[]>();
  for (const item of drawn) {
    if (item.cell < 0) continue;
    const group = groups.get(item.cell) ?? [];
    group.push(item);
    groups.set(item.cell, group);
  }
  return groups;
}

function drawRhythmMeasure(
  context: ReturnType<Renderer["getContext"]>,
  measure: ScoreMeasure,
  x: number,
  width: number,
  numerator: number,
  denominator: number,
  lead: boolean,
  ink: string,
) {
  const drawn = rhythmNotesFor(measure, numerator, denominator, ink);
  if (drawn.length) attachChord(drawn[0].stave, measure.chord, ink);
  const stave = new Stave(x, 20, width, { space_above_staff_ln: 2, space_below_staff_ln: 1 });
  if (lead) stave.addClef("percussion").addTimeSignature(`${numerator}/${denominator}`);
  stave.setStyle(inkStyle(ink));
  stave.setContext(context).draw();
  const voice = new Voice({ num_beats: numerator, beat_value: denominator }).setMode(Voice.Mode.SOFT);
  voice.addTickables(drawn.map((item) => item.stave));
  new Formatter().joinVoices([voice]).format([voice], width - (lead ? 78 : 18));

  // Build beams before drawing the voice so VexFlow suppresses each note's own flag.
  const beams = beamRuns(drawn, numerator, denominator).map((run) => {
    const beam = new Beam(run);
    beam.setStyle(inkStyle(ink));
    return beam;
  });

  voice.draw(context, stave);
  for (const beam of beams) beam.setContext(context).draw();
  const groups = rhythmGroups(drawn);
  for (const group of groups.values()) {
    const notes = group.filter((item) => item.tuplet).map((item) => item.stave);
    if (notes.length >= 3) {
      const tuplet = new Tuplet(notes);
      tuplet.setStyle(inkStyle(ink));
      tuplet.setContext(context).draw();
    }
  }
}

export function renderRhythmLine(
  element: HTMLDivElement,
  line: ScoreLine,
  numerator: number,
  denominator: number,
  ink = SCORE_INK,
  paper = SCORE_PAPER,
) {
  const widths = line.measures.map((measure, index) => {
    const count = Math.max(1, measure.cells.reduce((sum, cell) => sum + rhythmById(cell.rhythm).onsets.length, 0));
    return Math.max(index === 0 ? 196 : 150, count * 28 + (index === 0 ? 80 : 24));
  });
  const width = widths.reduce((sum, item) => sum + item, 0) + 16;
  element.innerHTML = "";
  const renderer = new Renderer(element, Renderer.Backends.SVG);
  renderer.resize(width, 100);
  const context = renderer.getContext();
  context.setBackgroundFillStyle(paper);
  context.setFillStyle(ink);
  context.setStrokeStyle(ink);
  let x = 6;
  line.measures.forEach((measure, index) => {
    drawRhythmMeasure(context, measure, x, widths[index], numerator, denominator, index === 0, ink);
    x += widths[index];
  });
}

export function renderLine(
  element: HTMLDivElement,
  line: ScoreLine,
  numerator: number,
  denominator: number,
  ink = SCORE_INK,
  paper = SCORE_PAPER,
) {
  const widths = line.measures.map((measure, index) => {
    const count = Math.max(1, measure.cells.reduce((sum, cell) => sum + rhythmById(cell.rhythm).onsets.length, 0));
    return Math.max(index === 0 ? 196 : 132, count * 28 + (index === 0 ? 64 : 14));
  });
  const width = widths.reduce((sum, item) => sum + item, 0) + 16;
  element.innerHTML = "";
  const renderer = new Renderer(element, Renderer.Backends.SVG);
  renderer.resize(width, LINE_HEIGHT);
  const context = renderer.getContext();
  context.setBackgroundFillStyle(paper);
  context.setFillStyle(ink);
  context.setStrokeStyle(ink);
  let x = 6;
  line.measures.forEach((measure, index) => {
    drawMeasure(context, measure, index, x, widths[index], numerator, denominator, index === 0, ink);
    x += widths[index];
  });
}
