import { useLayoutEffect, useRef, type MouseEvent } from "react";
import { Beam, Formatter, Renderer, Stave, StaveNote, Stem, Tuplet, Voice } from "vexflow";
import { rhythmById, type RhythmId } from "../model/rhythm";

const LIT = "#fff6e4";

export function drawRhythm(element: HTMLDivElement, id: RhythmId, lit?: number, color = "#f4efe6") {
  element.innerHTML = "";
  const rhythm = rhythmById(id);
  const soundingOf: number[] = [];
  let sounding = 0;
  const notes = rhythm.onsets.map((onset) => {
    const index = onset.rest ? -1 : sounding;
    if (!onset.rest) sounding += 1;
    soundingOf.push(index);
    const ink = index === lit ? LIT : color;
    const note = new StaveNote({
      keys: ["b/4"],
      duration: onset.vex,
      type: onset.rest ? "r" : undefined,
      stem_direction: Stem.UP,
    });
    note.setStyle({ fillStyle: ink, strokeStyle: ink });
    return note;
  });
  const beams: Beam[] = [];
  let run: StaveNote[] = [];
  const flush = () => {
    if (run.length >= 2) beams.push(new Beam(run));
    run = [];
  };
  rhythm.onsets.forEach((onset, index) => {
    if (!onset.rest && onset.span < 4) run.push(notes[index]);
    else flush();
  });
  flush();
  const tupletNotes = notes.filter((_, index) => rhythm.onsets[index].tuplet);
  const tuplet = tupletNotes.length >= 3 ? new Tuplet(tupletNotes) : undefined;
  const width = Math.max(72, 12 + notes.length * 26);
  const renderer = new Renderer(element, Renderer.Backends.SVG);
  renderer.resize(width, 76);
  const context = renderer.getContext();
  context.setFillStyle(color);
  context.setStrokeStyle(color);
  const stave = new Stave(0, 12, width, {
    space_above_staff_ln: 2,
    space_below_staff_ln: 0,
    left_bar: false,
    right_bar: false,
  });
  stave.setStyle({ fillStyle: color, strokeStyle: color });
  stave.setContext(context).draw();
  const voice = new Voice({ num_beats: 4, beat_value: 4 }).setMode(Voice.Mode.SOFT);
  voice.addTickables(notes);
  new Formatter().joinVoices([voice]).format([voice], width - 10);
  for (const beam of beams) beam.setStyle({ fillStyle: color, strokeStyle: color });
  tuplet?.setStyle({ fillStyle: color, strokeStyle: color });
  voice.draw(context, stave);
  for (const beam of beams) beam.setContext(context).draw();
  tuplet?.setContext(context).draw();
  notes.forEach((note, index) => {
    if (soundingOf[index] < 0) return;
    const drawn = note.getSVGElement();
    if (drawn) drawn.dataset.note = String(soundingOf[index]);
  });
}

export function RhythmMark(props: { id: RhythmId; lit?: number; onSelect?: (index: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const selectRef = useRef(props.onSelect);
  selectRef.current = props.onSelect;

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const color = getComputedStyle(element).color || "#f4efe6";
    drawRhythm(element, props.id, props.lit, color);
  }, [props.id, props.lit]);

  function select(event: MouseEvent<HTMLDivElement>) {
    const choose = selectRef.current;
    if (!choose) return;
    const hits = [...event.currentTarget.querySelectorAll<SVGElement>("[data-note]")];
    if (!hits.length) return;
    let best = hits[0];
    let bestDist = Number.POSITIVE_INFINITY;
    for (const hit of hits) {
      const box = hit.getBoundingClientRect();
      const dist = Math.abs(event.clientX - (box.left + box.width / 2));
      if (dist < bestDist) {
        best = hit;
        bestDist = dist;
      }
    }
    choose(Number(best.dataset.note));
  }

  return (
    <div
      className="rhythm-mark"
      ref={ref}
      role={props.onSelect ? "group" : "img"}
      onClick={props.onSelect ? select : undefined}
    />
  );
}
