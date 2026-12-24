import { lowestFret, midiAt, pitchClass } from "./theory";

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

export type ChordQualityId =
  | "major"
  | "minor"
  | "7"
  | "maj7"
  | "m7"
  | "sus2"
  | "sus4"
  | "add9"
  | "6"
  | "m6"
  | "9"
  | "7sus4"
  | "m7b5"
  | "dim"
  | "dim7"
  | "aug"
  | "5";

export type ChordQuality = { id: ChordQualityId; suffix: string; label: string; intervals: number[] };

export const CHORD_QUALITIES: ChordQuality[] = [
  { id: "major", suffix: "", label: "大三和弦", intervals: [0, 4, 7] },
  { id: "minor", suffix: "m", label: "小三和弦", intervals: [0, 3, 7] },
  { id: "7", suffix: "7", label: "属七和弦", intervals: [0, 4, 7, 10] },
  { id: "maj7", suffix: "maj7", label: "大七和弦", intervals: [0, 4, 7, 11] },
  { id: "m7", suffix: "m7", label: "小七和弦", intervals: [0, 3, 7, 10] },
  { id: "sus2", suffix: "sus2", label: "挂二和弦", intervals: [0, 2, 7] },
  { id: "sus4", suffix: "sus4", label: "挂四和弦", intervals: [0, 5, 7] },
  { id: "add9", suffix: "add9", label: "加九和弦", intervals: [0, 2, 4, 7] },
  { id: "6", suffix: "6", label: "大六和弦", intervals: [0, 4, 7, 9] },
  { id: "m6", suffix: "m6", label: "小六和弦", intervals: [0, 3, 7, 9] },
  { id: "9", suffix: "9", label: "九和弦", intervals: [0, 2, 4, 7, 10] },
  { id: "7sus4", suffix: "7sus4", label: "属七挂四", intervals: [0, 5, 7, 10] },
  { id: "m7b5", suffix: "m7b5", label: "小七降五", intervals: [0, 3, 6, 10] },
  { id: "dim", suffix: "dim", label: "减三和弦", intervals: [0, 3, 6] },
  { id: "dim7", suffix: "dim7", label: "减七和弦", intervals: [0, 3, 6, 9] },
  { id: "aug", suffix: "aug", label: "增三和弦", intervals: [0, 4, 8] },
  { id: "5", suffix: "5", label: "强力和弦", intervals: [0, 7] },
];

/** Root names use the spellings guitar players expect (Bb, Eb, Ab). Index = pitch class. */
export const CHORD_ROOTS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"] as const;

export type LessonChord = {
  id: string;
  name: string;
  shape: ChordShape["id"] | "fixed";
  position: number;
  frets: FretValue[];
  pcs: number[];
  fingers?: FingerValue[];
  barre?: Barre;
  rootPc?: number;
  quality?: ChordQualityId;
};

type ShapeTemplate = {
  frets: FretValue[];
  fingers?: FingerValue[];
  /** Relative to the root fret. */
  barre?: { offset: number; from: number; to: number };
};

type QualityTemplates = {
  E?: ShapeTemplate;
  A?: ShapeTemplate;
  D?: ShapeTemplate;
};

const TEMPLATES: Record<ChordQualityId, QualityTemplates> = {
  major: {
    E: { frets: [0, 2, 2, 1, 0, 0], fingers: [1, 3, 4, 2, 1, 1], barre: { offset: 0, from: 0, to: 5 } },
    A: { frets: [null, 0, 2, 2, 2, 0], fingers: [null, 1, 2, 3, 4, 1], barre: { offset: 0, from: 1, to: 5 } },
    D: { frets: [null, null, 0, 2, 3, 2], fingers: [null, null, 1, 2, 4, 3] },
  },
  minor: {
    E: { frets: [0, 2, 2, 0, 0, 0], fingers: [1, 3, 4, 1, 1, 1], barre: { offset: 0, from: 0, to: 5 } },
    A: { frets: [null, 0, 2, 2, 1, 0], fingers: [null, 1, 3, 4, 2, 1], barre: { offset: 0, from: 1, to: 5 } },
    D: { frets: [null, null, 0, 2, 3, 1], fingers: [null, null, 1, 3, 4, 2] },
  },
  "7": {
    E: { frets: [0, 2, 0, 1, 0, 0], fingers: [1, 3, 1, 2, 1, 1], barre: { offset: 0, from: 0, to: 5 } },
    A: { frets: [null, 0, 2, 0, 2, 0], fingers: [null, 1, 3, 1, 4, 1], barre: { offset: 0, from: 1, to: 5 } },
    D: { frets: [null, null, 0, 2, 1, 2], fingers: [null, null, 1, 3, 2, 4] },
  },
  maj7: {
    E: { frets: [0, 2, 1, 1, 0, 0], fingers: [1, 4, 2, 3, 1, 1], barre: { offset: 0, from: 0, to: 5 } },
    A: { frets: [null, 0, 2, 1, 2, 0], fingers: [null, 1, 4, 2, 3, 1], barre: { offset: 0, from: 1, to: 5 } },
    D: { frets: [null, null, 0, 2, 2, 2], fingers: [null, null, 1, 2, 2, 2], barre: { offset: 2, from: 3, to: 5 } },
  },
  m7: {
    E: { frets: [0, 2, 0, 0, 0, 0], fingers: [1, 3, 1, 1, 1, 1], barre: { offset: 0, from: 0, to: 5 } },
    A: { frets: [null, 0, 2, 0, 1, 0], fingers: [null, 1, 3, 1, 2, 1], barre: { offset: 0, from: 1, to: 5 } },
    D: { frets: [null, null, 0, 2, 1, 1], fingers: [null, null, 1, 3, 2, 2], barre: { offset: 1, from: 4, to: 5 } },
  },
  sus2: {
    E: { frets: [0, 2, 4, 4, 0, 0], fingers: [1, 2, 4, 3, 1, 1], barre: { offset: 0, from: 0, to: 5 } },
    A: { frets: [null, 0, 2, 2, 0, 0], fingers: [null, 1, 3, 4, 1, 1], barre: { offset: 0, from: 1, to: 5 } },
    D: { frets: [null, null, 0, 2, 3, 0], fingers: [null, null, 1, 3, 4, 1], barre: { offset: 0, from: 2, to: 5 } },
  },
  sus4: {
    E: { frets: [0, 2, 2, 2, 0, 0], fingers: [1, 2, 3, 4, 1, 1], barre: { offset: 0, from: 0, to: 5 } },
    A: { frets: [null, 0, 2, 2, 3, 0], fingers: [null, 1, 2, 3, 4, 1], barre: { offset: 0, from: 1, to: 5 } },
    D: { frets: [null, null, 0, 2, 3, 3], fingers: [null, null, 1, 2, 4, 3] },
  },
  add9: {
    E: { frets: [0, 2, 4, 1, 0, 0], fingers: [1, 2, 4, 3, 1, 1], barre: { offset: 0, from: 0, to: 5 } },
    A: { frets: [null, 0, 2, 4, 2, 0], fingers: [null, 1, 2, 4, 3, 1], barre: { offset: 0, from: 1, to: 5 } },
  },
  "6": {
    E: { frets: [0, 2, 2, 1, 2, 0], fingers: [1, 3, 4, 2, 4, 1], barre: { offset: 0, from: 0, to: 5 } },
    A: { frets: [null, 0, 2, 2, 2, 2], fingers: [null, 1, 2, 3, 4, 4] },
    D: { frets: [null, null, 0, 2, 0, 2], fingers: [null, null, 1, 2, 1, 3] },
  },
  m6: {
    E: { frets: [0, 2, 2, 0, 2, 0], fingers: [1, 3, 4, 1, 3, 1], barre: { offset: 0, from: 0, to: 5 } },
    A: { frets: [null, 0, 2, 2, 1, 2], fingers: [null, 1, 3, 4, 2, 4] },
    D: { frets: [null, null, 0, 2, 0, 1], fingers: [null, null, 1, 2, 1, 3] },
  },
  "9": {
    E: { frets: [0, 2, 0, 1, 0, 2], fingers: [1, 3, 1, 2, 1, 4], barre: { offset: 0, from: 0, to: 5 } },
    A: { frets: [null, 0, 2, 4, 2, 3], fingers: [null, 1, 2, 4, 3, 4] },
  },
  "7sus4": {
    E: { frets: [0, 2, 0, 2, 0, 0], fingers: [1, 3, 1, 4, 1, 1], barre: { offset: 0, from: 0, to: 5 } },
    A: { frets: [null, 0, 2, 0, 3, 0], fingers: [null, 1, 3, 1, 4, 1], barre: { offset: 0, from: 1, to: 5 } },
    D: { frets: [null, null, 0, 2, 1, 3], fingers: [null, null, 1, 3, 2, 4] },
  },
  m7b5: {
    E: { frets: [0, 1, 2, 0, 3, 0], fingers: [1, 2, 3, 1, 4, 1], barre: { offset: 0, from: 0, to: 5 } },
    A: { frets: [null, 0, 1, 0, 1, null], fingers: [null, 1, 2, 1, 3, null] },
    D: { frets: [null, null, 0, 1, 1, 1], fingers: [null, null, 1, 2, 3, 4] },
  },
  dim: {
    E: { frets: [0, 1, 2, 0, null, null], fingers: [1, 2, 3, 1, null, null] },
    A: { frets: [null, 0, 1, 2, 1, null], fingers: [null, 1, 2, 4, 3, null] },
    D: { frets: [null, null, 0, 1, 3, 1], fingers: [null, null, 1, 2, 4, 3] },
  },
  dim7: {
    E: { frets: [0, 1, 2, 0, 2, 0], fingers: [1, 2, 3, 1, 4, 1], barre: { offset: 0, from: 0, to: 5 } },
    A: { frets: [null, 0, 1, 2, 1, 2], fingers: [null, 1, 2, 4, 3, 4] },
    D: { frets: [null, null, 0, 1, 0, 1], fingers: [null, null, 1, 2, 1, 3] },
  },
  aug: {
    E: { frets: [0, 3, 2, 1, 1, 0], fingers: [1, 4, 3, 2, 2, 1], barre: { offset: 0, from: 0, to: 5 } },
    A: { frets: [null, 0, 3, 2, 2, 1], fingers: [null, 1, 4, 2, 3, 2] },
    D: { frets: [null, null, 0, 3, 3, 2], fingers: [null, null, 1, 4, 3, 2] },
  },
  "5": {
    E: { frets: [0, 2, 2, null, null, null], fingers: [1, 3, 4, null, null, null] },
    A: { frets: [null, 0, 2, 2, null, null], fingers: [null, 1, 3, 4, null, null] },
    D: { frets: [null, null, 0, 2, null, null], fingers: [null, null, 1, 3, null, null] },
  },
};

type OpenShape = { frets: FretValue[]; fingers?: FingerValue[]; barre?: Barre };

/** Common open-position shapes, keyed by chord name. */
const OPEN: Record<string, OpenShape> = {
  C: { frets: [null, 3, 2, 0, 1, 0], fingers: [null, 3, 2, 0, 1, 0] },
  C7: { frets: [null, 3, 2, 3, 1, 0], fingers: [null, 3, 2, 4, 1, 0] },
  Cmaj7: { frets: [null, 3, 2, 0, 0, 0], fingers: [null, 3, 2, 0, 0, 0] },
  Cadd9: { frets: [null, 3, 2, 0, 3, 0], fingers: [null, 3, 2, 0, 4, 0] },
  Cm: { frets: [null, 3, 5, 5, 4, 3], fingers: [null, 1, 3, 4, 2, 1], barre: { fret: 3, from: 1, to: 5 } },
  Cm7: { frets: [null, 3, 5, 3, 4, 3], fingers: [null, 1, 3, 1, 2, 1], barre: { fret: 3, from: 1, to: 5 } },
  C5: { frets: [null, 3, 5, 5, null, null], fingers: [null, 1, 3, 4, null, null] },
  D: { frets: [null, null, 0, 2, 3, 2], fingers: [null, null, 0, 1, 3, 2] },
  D7: { frets: [null, null, 0, 2, 1, 2], fingers: [null, null, 0, 2, 1, 3] },
  Dmaj7: { frets: [null, null, 0, 2, 2, 2], fingers: [null, null, 0, 1, 1, 1], barre: { fret: 2, from: 3, to: 5 } },
  Dm: { frets: [null, null, 0, 2, 3, 1], fingers: [null, null, 0, 2, 3, 1] },
  Dm7: { frets: [null, null, 0, 2, 1, 1], fingers: [null, null, 0, 2, 1, 1] },
  Dsus2: { frets: [null, null, 0, 2, 3, 0], fingers: [null, null, 0, 1, 2, 0] },
  Dsus4: { frets: [null, null, 0, 2, 3, 3], fingers: [null, null, 0, 1, 2, 3] },
  D5: { frets: [null, null, 0, 2, null, null], fingers: [null, null, 0, 1, null, null] },
  D6: { frets: [null, null, 0, 2, 0, 2], fingers: [null, null, 0, 1, 0, 2] },
  E: { frets: [0, 2, 2, 1, 0, 0], fingers: [0, 2, 3, 1, 0, 0] },
  E7: { frets: [0, 2, 0, 1, 0, 0], fingers: [0, 2, 0, 1, 0, 0] },
  Em: { frets: [0, 2, 2, 0, 0, 0], fingers: [0, 2, 3, 0, 0, 0] },
  Em7: { frets: [0, 2, 0, 0, 0, 0], fingers: [0, 2, 0, 0, 0, 0] },
  Emaj7: { frets: [0, 2, 1, 1, 0, 0], fingers: [0, 3, 1, 2, 0, 0] },
  Esus4: { frets: [0, 2, 2, 2, 0, 0], fingers: [0, 1, 2, 3, 0, 0] },
  E5: { frets: [0, 2, 2, null, null, null], fingers: [0, 1, 2, null, null, null] },
  Em6: { frets: [0, 2, 2, 0, 2, 0], fingers: [0, 2, 3, 0, 4, 0] },
  F: { frets: [1, 3, 3, 2, 1, 1], fingers: [1, 3, 4, 2, 1, 1], barre: { fret: 1, from: 0, to: 5 } },
  Fmaj7: { frets: [null, null, 3, 2, 1, 0], fingers: [null, null, 3, 2, 1, 0] },
  Fm: { frets: [1, 3, 3, 1, 1, 1], fingers: [1, 3, 4, 1, 1, 1], barre: { fret: 1, from: 0, to: 5 } },
  F7: { frets: [1, 3, 1, 2, 1, 1], fingers: [1, 3, 1, 2, 1, 1], barre: { fret: 1, from: 0, to: 5 } },
  F5: { frets: [1, 3, 3, null, null, null], fingers: [1, 3, 4, null, null, null] },
  G: { frets: [3, 2, 0, 0, 0, 3], fingers: [2, 1, 0, 0, 0, 3] },
  G7: { frets: [3, 2, 0, 0, 0, 1], fingers: [3, 2, 0, 0, 0, 1] },
  Gmaj7: { frets: [3, 2, 0, 0, 0, 2], fingers: [3, 2, 0, 0, 0, 1] },
  Gm: { frets: [3, 5, 5, 3, 3, 3], fingers: [1, 3, 4, 1, 1, 1], barre: { fret: 3, from: 0, to: 5 } },
  G6: { frets: [3, 2, 0, 0, 0, 0], fingers: [3, 2, 0, 0, 0, 0] },
  G5: { frets: [3, 5, 5, null, null, null], fingers: [1, 3, 4, null, null, null] },
  A: { frets: [null, 0, 2, 2, 2, 0], fingers: [null, 0, 1, 2, 3, 0] },
  A7: { frets: [null, 0, 2, 0, 2, 0], fingers: [null, 0, 2, 0, 3, 0] },
  Amaj7: { frets: [null, 0, 2, 1, 2, 0], fingers: [null, 0, 2, 1, 3, 0] },
  Am: { frets: [null, 0, 2, 2, 1, 0], fingers: [null, 0, 2, 3, 1, 0] },
  Am7: { frets: [null, 0, 2, 0, 1, 0], fingers: [null, 0, 2, 0, 1, 0] },
  Asus2: { frets: [null, 0, 2, 2, 0, 0], fingers: [null, 0, 1, 2, 0, 0] },
  Asus4: { frets: [null, 0, 2, 2, 3, 0], fingers: [null, 0, 1, 2, 3, 0] },
  A6: { frets: [null, 0, 2, 2, 2, 2], fingers: [null, 0, 1, 2, 3, 4] },
  Am6: { frets: [null, 0, 2, 2, 1, 2], fingers: [null, 0, 2, 3, 1, 4] },
  A5: { frets: [null, 0, 2, 2, null, null], fingers: [null, 0, 1, 2, null, null] },
  Am7b5: { frets: [null, 0, 1, 0, 1, null], fingers: [null, 0, 1, 0, 2, null] },
  B: { frets: [null, 2, 4, 4, 4, 2], fingers: [null, 1, 2, 3, 4, 1], barre: { fret: 2, from: 1, to: 5 } },
  B7: { frets: [null, 2, 1, 2, 0, 2], fingers: [null, 2, 1, 3, 0, 4] },
  Bm: { frets: [null, 2, 4, 4, 3, 2], fingers: [null, 1, 3, 4, 2, 1], barre: { fret: 2, from: 1, to: 5 } },
  Bm7: { frets: [null, 2, 4, 2, 3, 2], fingers: [null, 1, 3, 1, 2, 1], barre: { fret: 2, from: 1, to: 5 } },
  Bmaj7: { frets: [null, 2, 4, 3, 4, 2], fingers: [null, 1, 3, 2, 4, 1], barre: { fret: 2, from: 1, to: 5 } },
  B5: { frets: [null, 2, 4, 4, null, null], fingers: [null, 1, 3, 4, null, null] },
};

function qualityById(id: ChordQualityId): ChordQuality {
  const quality = CHORD_QUALITIES.find((item) => item.id === id);
  if (!quality) throw new Error(id);
  return quality;
}

function templateShape(rootPc: number, quality: ChordQualityId) {
  const templates = TEMPLATES[quality];
  const candidates: { stringIndex: number; tpl: ShapeTemplate }[] = [];
  if (templates.E) candidates.push({ stringIndex: 0, tpl: templates.E });
  if (templates.A) candidates.push({ stringIndex: 1, tpl: templates.A });
  if (templates.D) candidates.push({ stringIndex: 2, tpl: templates.D });

  let best: { maxFret: number; frets: FretValue[]; fingers?: FingerValue[]; barre?: Barre; rootFret: number; tpl: ShapeTemplate } | null = null;
  for (const { stringIndex, tpl } of candidates) {
    const rootFret = lowestFret(stringIndex, rootPc);
    const frets = tpl.frets.map((fret) => (fret == null ? null : fret + rootFret));
    const maxFret = Math.max(0, ...frets.filter((fret): fret is number => fret != null));
    if (!best || maxFret < best.maxFret) best = { maxFret, frets, fingers: tpl.fingers, barre: undefined, rootFret, tpl };
  }
  if (!best) throw new Error(`no shape for ${quality}`);
  const { rootFret, tpl } = best;
  let fingers = best.fingers?.slice();
  let barre: Barre | undefined;
  if (rootFret > 0 && tpl.barre) {
    barre = { fret: rootFret + tpl.barre.offset, from: tpl.barre.from, to: tpl.barre.to };
  } else if (rootFret === 0 && fingers) {
    fingers = fingers.map((finger, index) => (best!.frets[index] === 0 ? 0 : finger));
    if (tpl.barre) {
      // Open-position rendering: an index finger on the root fret is just the open string.
      barre = undefined;
    }
  }
  return { frets: best.frets, fingers, barre };
}

function buildChord(rootPc: number, quality: ChordQuality): LessonChord {
  const name = `${CHORD_ROOTS[rootPc]}${quality.suffix}`;
  const open = OPEN[name];
  let frets: FretValue[];
  let fingers: FingerValue[] | undefined;
  let barre: Barre | undefined;
  if (open) {
    frets = open.frets.slice();
    fingers = open.fingers?.slice();
    barre = open.barre;
  } else {
    const shape = templateShape(rootPc, quality.id);
    frets = shape.frets;
    fingers = shape.fingers;
    barre = shape.barre;
  }
  const pcs = quality.intervals.map((interval) => (rootPc + interval) % 12);
  return {
    id: name,
    name,
    shape: "fixed",
    position: 0,
    frets,
    pcs,
    fingers,
    barre,
    rootPc,
    quality: quality.id,
  };
}

export const CHORD_LIBRARY: LessonChord[] = CHORD_ROOTS.flatMap((_, rootPc) =>
  CHORD_QUALITIES.map((quality) => buildChord(rootPc, quality)),
);

const BY_ID = new Map(CHORD_LIBRARY.map((chord) => [chord.id, chord]));

export type ChordGroup = { label: string; chords: LessonChord[] };

/** All chords grouped by quality, in root order — for pickers. */
export const CHORD_GROUPS: ChordGroup[] = CHORD_QUALITIES.map((quality) => ({
  label: quality.label,
  chords: CHORD_ROOTS.map((_, rootPc) => BY_ID.get(`${CHORD_ROOTS[rootPc]}${quality.suffix}`)!),
}));

export function chordById(id: string): LessonChord | null {
  return BY_ID.get(id) ?? null;
}

export function isChordName(value: unknown): value is string {
  return typeof value === "string" && BY_ID.has(value);
}

export function chordFor(rootPc: number, quality: ChordQualityId): LessonChord {
  const chord = BY_ID.get(`${CHORD_ROOTS[((rootPc % 12) + 12) % 12]}${qualityById(quality).suffix}`);
  if (!chord) throw new Error(`${rootPc} ${quality}`);
  return chord;
}

/** Six strings, low E (6th) to high e (1st). "×" is muted, "0" open. */
export function fingeringText(frets: FretValue[]): string {
  return frets.map((fret) => (fret == null ? "×" : String(fret))).join(" ");
}

export function chordMidis(frets: FretValue[]): number[] {
  return frets.flatMap((fret, string) => (fret == null ? [] : [midiAt(string, fret)]));
}

export function shapeById(id: ChordShape["id"]): ChordShape {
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

export const LESSON_CHORDS = CHORD_LIBRARY;

export function lessonById(id: string): LessonChord {
  const chord = BY_ID.get(id);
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
