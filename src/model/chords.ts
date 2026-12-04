import { midiAt, pitchClass } from "./theory";

export type FretValue = number | null;

export type ShapeDot = {
  string: number;
  fret: number;
  root?: boolean;
};

export type ChordShape = {
  id: "C" | "A" | "G" | "E" | "D";
  label: string;
  rootString: number;
  rootDelta: number;
  /** Null mutes the string. Numbers are fret offsets from the position. */
  frets: FretValue[];
};

export const CAGED: ChordShape[] = [
  { id: "C", label: "C 型", rootString: 1, rootDelta: 3, frets: [null, 3, 2, 0, 1, 0] },
  { id: "A", label: "A 型", rootString: 1, rootDelta: 0, frets: [null, 0, 2, 2, 2, 0] },
  { id: "G", label: "G 型", rootString: 0, rootDelta: 3, frets: [3, 2, 0, 0, 0, 3] },
  { id: "E", label: "E 型", rootString: 0, rootDelta: 0, frets: [0, 2, 2, 1, 0, 0] },
  { id: "D", label: "D 型", rootString: 2, rootDelta: 0, frets: [null, null, 0, 2, 3, 2] },
];

export type FingerValue = number | null;

export type Barre = { fret: number; from: number; to: number };

export type LessonChord = {
  id: string;
  name: string;
  shape: ChordShape["id"] | "fixed";
  position: number;
  frets: FretValue[];
  pcs: number[];
  fingers?: FingerValue[];
  barre?: Barre;
};

const FINGERS: Record<string, FingerValue[]> = {
  C: [null, 3, 2, 0, 1, 0],
  A: [null, 0, 1, 2, 3, 0],
  G: [2, 1, 0, 0, 0, 3],
  E: [0, 2, 3, 1, 0, 0],
  D: [null, null, 0, 1, 3, 2],
  Am: [null, 0, 2, 3, 1, 0],
  Em: [0, 2, 3, 0, 0, 0],
  Dm: [null, null, 0, 2, 3, 1],
  F: [1, 3, 4, 2, 1, 1],
};

const MINORS: { id: string; name: string; frets: FretValue[]; pcs: number[] }[] = [
  { id: "Am", name: "Am", frets: [null, 0, 2, 2, 1, 0], pcs: [9, 0, 4] },
  { id: "Em", name: "Em", frets: [0, 2, 2, 0, 0, 0], pcs: [4, 7, 11] },
  { id: "Dm", name: "Dm", frets: [null, null, 0, 2, 3, 1], pcs: [2, 5, 9] },
];

function shapeById(id: ChordShape["id"]): ChordShape {
  const shape = CAGED.find((item) => item.id === id);
  if (!shape) throw new Error(id);
  return shape;
}

export function shapeAt(shape: ChordShape, position: number): { frets: FretValue[]; pcs: number[]; rootPc: number; name: string } {
  const frets = shape.frets.map((fret) => (fret == null ? null : position + fret));
  const sounded = frets.flatMap((fret, stringIndex) => (fret == null ? [] : [pitchClass(midiAt(stringIndex, fret))]));
  const rootPc = pitchClass(midiAt(shape.rootString, position + shape.rootDelta));
  const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  return { frets, pcs: [...new Set(sounded)], rootPc, name: names[rootPc] };
}

export function maxPosition(shape: ChordShape): number {
  const highest = Math.max(...shape.frets.filter((fret): fret is number => fret != null));
  return Math.max(0, 24 - highest);
}

export const LESSON_CHORDS: LessonChord[] = [
  ...(["C", "A", "G", "E", "D"] as const).map((id) => {
    const shape = shapeById(id);
    const placed = shapeAt(shape, 0);
    return { id, name: placed.name, shape: id, position: 0, frets: placed.frets, pcs: placed.pcs, fingers: FINGERS[id] };
  }),
  ...MINORS.map((chord) => ({ ...chord, shape: "fixed" as const, position: 0, fingers: FINGERS[chord.id] })),
  (() => {
    const placed = shapeAt(shapeById("E"), 1);
    return {
      id: "F",
      name: "F",
      shape: "E" as const,
      position: 1,
      frets: placed.frets,
      pcs: placed.pcs,
      fingers: FINGERS.F,
      barre: { fret: 1, from: 0, to: 5 },
    };
  })(),
];

export function lessonById(id: string): LessonChord {
  const chord = LESSON_CHORDS.find((item) => item.id === id);
  if (!chord) throw new Error(id);
  return chord;
}

export type ChordJudgement = {
  ok: boolean;
  missing: number[];
  extra: number[];
  heard: number[];
};

export function judgeChord(bins: number[], expected: number[]): ChordJudgement {
  const max = Math.max(...bins, 0);
  if (max < 1e-4) return { ok: false, missing: expected, extra: [], heard: [] };
  const heard = bins
    .map((value, index) => ({ index, value }))
    .filter((item) => item.value > max * 0.34)
    .map((item) => item.index);
  const missing = expected.filter((pc) => bins[pc] < max * 0.28);
  const extra = heard.filter((pc) => !expected.includes(pc) && bins[pc] > max * 0.62);
  return { ok: missing.length === 0 && extra.length === 0, missing, extra, heard };
}

export function pcNames(pcs: number[]): string {
  const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  return pcs.map((pc) => names[pc]).join(" ");
}
